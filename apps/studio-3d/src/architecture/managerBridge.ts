import { dealMemoryEnvelopeSchema, managerEventSchema, managerQuerySchema, type DealMemoryEnvelope, type ManagerEvent, type ManagerQuery } from './managerContract';
import { parseFroyekDesignV3, type FroyekDesignV3 } from '../design/froyekDesignV3';
import { parseHouseSceneV1, type HouseSceneV1 } from './contract';
import { normalizeProjectData } from '../lib/persistence';
import type { ProjectData } from '../types';

const MAX_REQUESTS = 200;
const QUERY_TIMEOUT_MS = 20_000;
const DESIGN_TIMEOUT_MS = 90_000;
const MANAGER_ORIGIN_RE = /^(?:https:\/\/(?:froyek\.com|(?:app|estimator|3d)\.froyek\.com|(?:froyek|monefyi|estimator|intero|3d-intero)(?:-(?:git|preview|studio)(?:-[a-z0-9-]+)?)?\.vercel\.app)|http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)$/i;

export type HandoffSession = {
  session: string;
  renderNonce?: string;
  dealId: string;
  orgId: string;
  envelope: DealMemoryEnvelope;
  design?: HandoffDesign;
};

export type HandoffDesign =
  | { kind: 'house_scene'; value: HouseSceneV1 }
  | { kind: 'froyek_design_v3'; value: FroyekDesignV3 }
  | { kind: 'project'; value: ProjectData };

export type ManagerHandleResult = {
  accepted: boolean;
  reason?: 'ignored' | 'untrusted_origin' | 'wrong_source' | 'nonce_mismatch' | 'deal_mismatch' | 'invalid_payload' | 'duplicate' | 'read_only' | 'conflict';
  type?: string;
};

export type ManagerBridgeDeps = {
  nonce: string;
  dealId: string;
  readOnly?: boolean;
  source?: unknown;
  currentOrigin?: string | null;
  getRevision: () => number;
  getDealMemory?: () => DealMemoryEnvelope | null;
  onQuery?: (query: ManagerQuery) => unknown | Promise<unknown>;
  onPriceDesign?: (design: FroyekDesignV3, query: ManagerQuery) => PriceDesignResult | void | Promise<PriceDesignResult | void>;
  onEvent?: (event: ManagerEvent) => void;
  onDesign?: (design: FroyekDesignV3, query: ManagerQuery) => unknown | Promise<unknown>;
  postMessage?: (message: ManagerEvent, targetOrigin: string) => void;
  now?: () => number;
};

export type PriceDesignResult = {
  totalRp: number;
  unpricedTags: string[];
};

export function parseManagerEvent(input: unknown): ManagerEvent | null {
  const parsed = managerEventSchema.safeParse(input);
  return parsed.success ? parsed.data : null;
}

export function isStrictManagerOrigin(origin: string): boolean {
  if (!origin || origin === 'null') return false;
  try {
    const parsed = new URL(origin);
    return parsed.origin === origin && MANAGER_ORIGIN_RE.test(origin);
  } catch {
    return false;
  }
}

function errorEvent(query: ManagerQuery, code: string, message: string): ManagerEvent {
  return {
    type: 'FROYEK_3D_MANAGER_EVENT',
    nonce: query.nonce,
    requestId: query.requestId,
    dealId: query.dealId,
    event: { kind: 'error', code, message },
  };
}

function timeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('MANAGER_TIMEOUT')), ms)),
  ]);
}

export function createManagerBridge(deps: ManagerBridgeDeps) {
  const seen = new Set<string>();
  const order: string[] = [];
  const remember = (requestId: string): boolean => {
    if (seen.has(requestId)) return false;
    seen.add(requestId);
    order.push(requestId);
    if (order.length > MAX_REQUESTS) seen.delete(order.shift()!);
    return true;
  };

  const emit = (event: ManagerEvent, origin: string) => {
    deps.onEvent?.(event);
    if (deps.postMessage) deps.postMessage(event, origin);
  };

  const handleManagerMessage = async (event: { origin: string; source?: unknown; data: unknown }): Promise<ManagerHandleResult> => {
    if (!isStrictManagerOrigin(event.origin)) return { accepted: false, reason: 'untrusted_origin' };
    if (deps.source !== undefined && event.source !== deps.source) return { accepted: false, reason: 'wrong_source' };
    const raw = event.data as Record<string, unknown> | null;
    if (!raw || raw.type !== 'FROYEK_3D_MANAGER_QUERY') return { accepted: false, reason: 'ignored' };
    if (raw.nonce !== deps.nonce) return { accepted: false, reason: 'nonce_mismatch' };
    if (raw.dealId !== deps.dealId) return { accepted: false, reason: 'deal_mismatch' };
    const parsed = managerQuerySchema.safeParse(raw);
    if (!parsed.success) return { accepted: false, reason: 'invalid_payload' };
    const query = parsed.data;
    if (!remember(query.requestId)) return { accepted: false, reason: 'duplicate', type: query.type };

    if (query.query.kind === 'apply_design' && deps.readOnly) {
      emit(errorEvent(query, 'READ_ONLY', 'Studio sedang dalam mode lihat-saja.'), event.origin);
      return { accepted: false, reason: 'read_only', type: query.type };
    }
    if (query.query.kind === 'apply_design' && query.query.baseRevision !== deps.getRevision()) {
      emit(errorEvent(query, 'REVISION_CONFLICT', 'Revisi desain sudah berubah. Muat konteks terbaru sebelum menerapkan.'), event.origin);
      return { accepted: false, reason: 'conflict', type: query.type };
    }

    try {
      if (query.query.kind === 'get_context') {
        const memory = deps.getDealMemory?.();
        if (memory) emit({ ...queryBase(query), event: { kind: 'context', dealMemory: memory } }, event.origin);
      } else if (query.query.kind === 'apply_design' || query.query.kind === 'price_design') {
        const result = parseFroyekDesignV3(query.query.design);
        if (!result.success) throw new Error(`INVALID_DESIGN: ${result.errors.join(' · ')}`);
        if (query.query.kind === 'apply_design') {
          await timeout(Promise.resolve(deps.onDesign?.(result.design, query)), DESIGN_TIMEOUT_MS);
        } else if (query.query.kind === 'price_design') {
          const priceResult = await timeout(Promise.resolve(deps.onPriceDesign?.(result.design, query)), QUERY_TIMEOUT_MS);
          if (priceResult) {
            emit({ ...queryBase(query), event: { kind: 'price_result', ...priceResult } }, event.origin);
          }
        } else {
          await timeout(Promise.resolve(deps.onQuery?.(query)), QUERY_TIMEOUT_MS);
        }
        if (query.query.kind === 'apply_design') emit({ ...queryBase(query), event: { kind: 'design_applied', revision: deps.getRevision() } }, event.origin);
        else if (query.query.kind === 'price_design') {
          // Pricing is emitted only when the typed host callback supplies a result.
        } else emit({ ...queryBase(query), event: { kind: 'design_preview', design: result.design, message: 'Desain tervalidasi.' } }, event.origin);
      } else {
        const result = await timeout(Promise.resolve(deps.onQuery?.(query)), DESIGN_TIMEOUT_MS);
        if (result !== undefined) emit({ ...queryBase(query), event: { kind: 'design_preview', design: result, message: 'Permintaan selesai.' } }, event.origin);
      }
      return { accepted: true, type: query.type };
    } catch (error) {
      const message = error instanceof Error && error.message === 'MANAGER_TIMEOUT' ? 'Permintaan Manager melewati batas waktu.' : 'Permintaan Manager gagal diproses.';
      emit(errorEvent(query, error instanceof Error && error.message.startsWith('INVALID_DESIGN') ? 'INVALID_DESIGN' : 'MANAGER_ERROR', message), event.origin);
      return { accepted: false, reason: 'invalid_payload', type: query.type };
    }
  };

  return { handleManagerMessage };
}

function queryBase(query: ManagerQuery): Pick<ManagerEvent, 'type' | 'nonce' | 'requestId' | 'dealId'> {
  return { type: 'FROYEK_3D_MANAGER_EVENT', nonce: query.nonce, requestId: query.requestId, dealId: query.dealId };
}

let handoffPromise: Promise<HandoffSession | null> | null = null;
let activeHandoffSession: HandoffSession | null = null;

export function getActiveHandoffSession(): HandoffSession | null {
  return activeHandoffSession;
}

function parseHandoffDesign(raw: unknown): HandoffDesign | undefined {
  const house = parseHouseSceneV1(raw);
  if (house) return { kind: 'house_scene', value: house };
  const v3 = parseFroyekDesignV3(raw);
  if (v3.success) return { kind: 'froyek_design_v3', value: v3.design };
  const project = normalizeProjectData(raw);
  return project ? { kind: 'project', value: project } : undefined;
}

function handoffEndpoint(): string | null {
  const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '');
  if (supabaseUrl) return `${supabaseUrl}/functions/v1/studio-handoff`;
  const fallback = String(import.meta.env.VITE_STUDIO_HANDOFF_FALLBACK ?? '').trim();
  return fallback ? (fallback === 'true' ? '/api/studio-handoff' : fallback) : null;
}

export function consumeHandoffFromHash(): Promise<HandoffSession | null> {
  if (handoffPromise) return handoffPromise;
  handoffPromise = consumeHandoffOnce();
  return handoffPromise;
}

async function consumeHandoffOnce(): Promise<HandoffSession | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
  const hash = window.location.hash.replace(/^#/, '');
  const match = /^(?:handoff|studio-handoff)=([^&]+)$/.exec(hash);
  if (!match) return null;
  const renderNonce = new URLSearchParams(window.location.search).get('nonce')?.trim() || undefined;
  const cleanLocation = new URL(window.location.href);
  cleanLocation.searchParams.delete('nonce');
  cleanLocation.hash = '';
  const cleanUrl = `${cleanLocation.pathname}${cleanLocation.search}`;
  window.history.replaceState(null, '', cleanUrl);
  let code: string;
  try { code = decodeURIComponent(match[1]); } catch { return null; }
  const endpoint = handoffEndpoint();
  if (!endpoint) return null;
  const body = JSON.stringify({ action: 'exchange', code, targetOrigin: window.location.origin });
  try {
    let response = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    if (!response.ok && endpoint !== '/api/studio-handoff' && String(import.meta.env.VITE_STUDIO_HANDOFF_FALLBACK ?? '').trim()) {
      response = await fetch('/api/studio-handoff', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    }
    if (!response.ok) return null;
    const value = await response.json() as Record<string, unknown>;
    if (typeof value.session !== 'string' || typeof value.dealId !== 'string' || typeof value.orgId !== 'string') return null;
    const envelope = dealMemoryEnvelopeSchema.safeParse(value.envelope);
    if (!envelope.success || envelope.data.dealId !== value.dealId || envelope.data.orgId !== value.orgId || envelope.data.revision !== value.revision) return null;
    const design = value.design === null || value.design === undefined ? undefined : parseHandoffDesign(value.design);
    if (value.design !== null && value.design !== undefined && !design) return null;
    activeHandoffSession = { session: value.session, renderNonce, dealId: value.dealId, orgId: value.orgId, envelope: envelope.data, design };
    return activeHandoffSession;
  } catch {
    return null;
  }
}
