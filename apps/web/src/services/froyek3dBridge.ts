import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import { SEED_CATALOG } from '@rab-module/data/catalog';
import { DEFAULT_SETTINGS, createBuildingModel } from '@rab-module/data/config';
import { defaultFacade, defaultSpec } from '@rab-module/data/spec';
import type { Project, RabResult } from '@rab-module/data/types';
import { computeRab } from '@rab-module/engine/rab';
import { buildAutoRooms } from '@rab-module/geometry/layout';
import {
  applyHouseSceneToProject,
  froyekBridgeMessageSchema,
  houseSceneFilename,
  houseSceneV1Schema,
  projectToHouseScene,
  omitEngineeringGraphs,
  rabResultToSnapshot,
  type FroyekBridgeMessage,
  type HouseSceneV1,
  type RabSnapshot,
} from '@rab-module/integration/houseSceneContract';
import type { EstimationFormDraft, EstimationItem, EstimationItemDraft } from '../types/estimator';
import { managerEventSchema, managerQuerySchema, type DealMemoryEnvelope, type ManagerEvent, type ManagerQuery } from './manager/managerContract';
import { saveDealWithHandoffSession, type StudioHandoffSessionBinding } from './manager/dealMemoryService';

export const MAX_ARCH_HASH_CHARS = 7500;
export const MAX_BRIDGE_PAYLOAD_BYTES = 256 * 1024;

export type Froyek3dTarget = 'froyek' | 'intero' | 'local';
export type StudioDomainMode = Froyek3dTarget;
export type FroyekTransportMode = 'inline_hash' | 'postmessage_init';
export type FroyekSyncStatus = 'idle' | 'waiting_ready' | 'connected' | 'saved' | 'error';

export interface WindowLike {
  open: (url?: string | URL, target?: string, features?: string) => Window | null;
  addEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void;
  removeEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void;
}

function readEnv(override?: Record<string, string | undefined>): Record<string, string | undefined> {
  if (override) return override;
  return ((import.meta as unknown as { env?: Record<string, string | undefined> }).env) ?? {};
}

/**
 * Resolusi URL dasar Studio 3D:
 * - `'froyek'` (default): `VITE_FROYEK_3D_URL` -> fallback `'https://3d.froyek.com'`
 * - `'intero'`: `VITE_INTERO_3D_DOMAIN` -> fallback `'https://3d.intero.id'`
 * - `'local'`: `'http://localhost:5173'`
 */
export function resolveFroyek3dBaseUrl(
  target: Froyek3dTarget = 'froyek',
  envOverride?: Record<string, string | undefined>,
): string {
  const env = readEnv(envOverride);
  let raw: string;
  if (target === 'local') {
    raw = 'http://localhost:5173';
  } else if (target === 'intero') {
    raw = env.VITE_INTERO_3D_DOMAIN?.trim() || 'https://3d.intero.id';
  } else {
    raw = env.VITE_FROYEK_3D_URL?.trim() || 'https://3d.froyek.com';
  }
  return raw.replace(/\/+$/, '');
}

/** Alias kompatibilitas dengan launcher lama (default diarahkan ke `froyek`). */
export function resolveStudioDomain(mode: StudioDomainMode = 'froyek'): string {
  return resolveFroyek3dBaseUrl(mode);
}

/**
 * Memvalidasi `MessageEvent.origin` secara ketat:
 * hanya mengizinkan `https://froyek.com`, `https://*.froyek.com`, dan preview Vercel
 * dengan prefix proyek resmi,
 * `http(s)://localhost(:port)`, dan `http(s)://127.0.0.1(:port)`.
 * Menolak origin asing (`evil.com`) maupun subdomain palsu (`froyek.com.evil.com`, `evilfroyek.com`).
 */
const TRUSTED_VERCEL_PREVIEW_RE = /^(?:froyek|monefyi|estimator|intero|3d-intero)\.vercel\.app$/i;

export function isTrustedFroyekOrigin(origin: string): boolean {
  if (!origin || typeof origin !== 'string' || origin === 'null') return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  // MessageEvent.origin yang valid tidak pernah memiliki path/query/hash
  if (parsed.origin !== origin) return false;

  const host = parsed.hostname.toLowerCase();
  const protocol = parsed.protocol;

  if (host === 'localhost' || host === '127.0.0.1') {
    return protocol === 'http:' || protocol === 'https:';
  }

  if (protocol !== 'https:') return false;

  if (host === 'froyek.com' || /^(?:app|estimator|3d)\.froyek\.com$/i.test(host)) {
    return true;
  }

  if (TRUSTED_VERCEL_PREVIEW_RE.test(host) || /^(?:froyek|monefyi|estimator|intero|3d-intero)(?:-(?:git|preview|studio)(?:-[a-z0-9-]+)?)?\.vercel\.app$/i.test(host)) {
    return true;
  }

  return false;
}

/** Menghasilkan nonce sesi acak opak (bukan JWT/token autentikasi). */
export function generateBridgeNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `f3d-${crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 12);
  return `f3d-${Date.now().toString(36)}-${rand}`;
}

export function encodeHouseSceneToArchParam(scene: HouseSceneV1): string {
  return compressToEncodedURIComponent(JSON.stringify(scene));
}

function prepareHouseSceneForHash(scene: HouseSceneV1, maxChars: number): HouseSceneV1 {
  const fits = (value: HouseSceneV1) => `#arch=${encodeHouseSceneToArchParam(value)}`.length <= maxChars;
  if (fits(scene)) return scene;
  const structuralOnly = omitEngineeringGraphs(scene, { mep: true });
  if (fits(structuralOnly)) return structuralOnly;
  const mepOnly = omitEngineeringGraphs(scene, { structural: true });
  if (fits(mepOnly)) return mepOnly;
  return omitEngineeringGraphs(scene, { structural: true, mep: true });
}

export function prepareHouseSceneForTransport(scene: HouseSceneV1, maxBytes = MAX_BRIDGE_PAYLOAD_BYTES): HouseSceneV1 {
  const compact = <T>(value: T): T => {
    if (typeof value === 'number' && Number.isFinite(value)) return (Math.round(value * 10000) / 10000) as T;
    if (Array.isArray(value)) return value.map(compact) as T;
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, compact(child)])) as T;
  };
  scene = compact(scene);
  const byteLength = (value: HouseSceneV1) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
  if (byteLength(scene) <= maxBytes) return scene;
  const structuralOnly = omitEngineeringGraphs(scene, { mep: true });
  if (byteLength(structuralOnly) <= maxBytes) return structuralOnly;
  const mepOnly = omitEngineeringGraphs(scene, { structural: true });
  if (byteLength(mepOnly) <= maxBytes) return mepOnly;
  return omitEngineeringGraphs(scene, { structural: true, mep: true });
}

export function decodeHouseSceneFromArchHash(hashOrEncoded: string): HouseSceneV1 | null {
  try {
    const trimmed = hashOrEncoded.trim();
    const encoded = trimmed.startsWith('#arch=')
      ? trimmed.slice('#arch='.length)
      : trimmed.startsWith('arch=')
        ? trimmed.slice('arch='.length)
        : trimmed;
    if (!encoded) return null;
    const rawJson = decompressFromEncodedURIComponent(encoded);
    if (!rawJson) return null;
    const parsed = houseSceneV1Schema.safeParse(JSON.parse(rawJson));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const encodeHouseSceneHash = encodeHouseSceneToArchParam;
export const decodeHouseSceneHash = decodeHouseSceneFromArchHash;

function assertSafeLaunchUrl(url: string): void {
  const parsed = new URL(url);
  const checkPart = `${parsed.pathname}${parsed.search}`.toLowerCase();
  if (
    checkPart.includes('access_token') ||
    checkPart.includes('refresh_token') ||
    checkPart.includes('supabase') ||
    checkPart.includes('bearer') ||
    checkPart.includes('jwt') ||
    /eyj[a-z0-9_-]{10,}\./i.test(`${parsed.pathname}${parsed.search}`)
  ) {
    throw new Error('Keamanan jembatan: dilarang menyertakan token JWT/Supabase di URL.');
  }
}

export interface FroyekStudioLaunchPlan {
  url: string;
  baseUrl: string;
  nonce: string;
  transportMode: FroyekTransportMode;
  archHashLength: number;
  inlineHashIncluded: boolean;
}

/**
 * Smart hybrid transport:
 * - Serialize `HouseSceneV1` memakai `lz-string`.
 * - Jika panjang `#arch=<lz>` `<= 7500` karakter, sertakan `#arch=<lz>` di URL.
 * - Jika `> 7500` karakter, hilangkan `#arch=` dari URL dan kirim lewat `FROYEK_3D_INIT`
 *   setelah menerima `FROYEK_3D_READY` ber-origin valid & ber-nonce cocok.
 * - TIDAK PERNAH menaruh token JWT/Supabase di URL.
 */
export function buildFroyekStudioLaunchPlan(
  scene: HouseSceneV1,
  opts?: {
    target?: Froyek3dTarget;
    baseUrl?: string;
    nonce?: string;
    hostOrigin?: string;
    maxHashChars?: number;
    envOverride?: Record<string, string | undefined>;
  },
): FroyekStudioLaunchPlan {
  const validScene = houseSceneV1Schema.parse(scene);
  const baseUrl = (opts?.baseUrl ?? resolveFroyek3dBaseUrl(opts?.target ?? 'froyek', opts?.envOverride)).replace(/\/+$/, '');
  const nonce = opts?.nonce?.trim() || generateBridgeNonce();
  const limit = opts?.maxHashChars ?? MAX_ARCH_HASH_CHARS;
  const resolvedHostOrigin =
    opts?.hostOrigin !== undefined
      ? opts.hostOrigin.trim()
      : typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
        ? window.location.origin
        : '';

  const encoded = encodeHouseSceneToArchParam(prepareHouseSceneForHash(validScene, limit));
  const archFragment = `#arch=${encoded}`;
  const archHashLength = archFragment.length;
  const inlineHashIncluded = archFragmentFits(encoded, limit);
  const transportMode: FroyekTransportMode = inlineHashIncluded ? 'inline_hash' : 'postmessage_init';

  const params = new URLSearchParams({ bridge: '1', nonce });
  if (resolvedHostOrigin) {
    params.set('hostOrigin', resolvedHostOrigin);
  }
  const query = `?${params.toString()}`;
  const url = inlineHashIncluded ? `${baseUrl}/${query}${archFragment}` : `${baseUrl}/${query}`;
  assertSafeLaunchUrl(url);

  return {
    url,
    baseUrl,
    nonce,
    transportMode,
    archHashLength,
    inlineHashIncluded,
  };
}

function archFragmentFits(encoded: string, limit: number): boolean {
  return `#arch=${encoded}`.length <= limit;
}

/**
 * Builder URL kompatibilitas (untuk caller Estimator / modal sekunder):
 * default mengarah ke `froyek` (`https://3d.froyek.com`), menjaga batas panjang hash `MAX_ARCH_HASH_CHARS`,
 * dan bebas token JWT.
 */
export function buildFroyek3dStudioUrl(
  scene: HouseSceneV1,
  opts?: { domain?: string; mode?: StudioDomainMode; embed?: boolean; nonce?: string; hostOrigin?: string; maxHashChars?: number },
): string {
  const validScene = prepareHouseSceneForTransport(houseSceneV1Schema.parse(scene));
  const base = (opts?.domain || resolveFroyek3dBaseUrl(opts?.mode ?? 'froyek')).replace(/\/+$/, '');
  const params = new URLSearchParams();
  if (opts?.embed) params.set('embed', '1');
  if (opts?.nonce) params.set('nonce', opts.nonce);
  if (opts?.hostOrigin) params.set('hostOrigin', opts.hostOrigin);
  const qs = params.toString();
  const query = qs ? `?${qs}` : '';
  const archFragment = `#arch=${encodeHouseSceneToArchParam(validScene)}`;
  const includeHash = opts?.maxHashChars === undefined || archFragment.length <= opts.maxHashChars;
  const url = includeHash ? `${base}/${query}${archFragment}` : `${base}/${query}`;
  assertSafeLaunchUrl(url);
  return url;
}

/**
 * Membuka tab Froyek 3D Studio TANPA `'noopener'` agar `window.opener` tetap aktif
 * untuk sinkronisasi 2 arah (`postMessage`).
 */
export function openFroyekStudioTab(url: string, win?: Pick<WindowLike, 'open'>): Window | null {
  assertSafeLaunchUrl(url);
  const w = win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!w) return null;
  return w.open(url, '_blank');
}

/**
 * Membuka `3d.intero.id` secara 1 arah dengan `'noopener,noreferrer'` (opsi sekunder eksplisit).
 */
export function openInteroOneWayTab(
  scene: HouseSceneV1,
  opts?: {
    baseUrl?: string;
    envOverride?: Record<string, string | undefined>;
    win?: Pick<WindowLike, 'open'>;
  },
): { url: string; opened: Window | null; hashTruncated: boolean } {
  const validScene = prepareHouseSceneForTransport(houseSceneV1Schema.parse(scene));
  const baseUrl = (opts?.baseUrl ?? resolveFroyek3dBaseUrl('intero', opts?.envOverride)).replace(/\/+$/, '');
  const encoded = encodeHouseSceneToArchParam(validScene);
  const archFragment = `#arch=${encoded}`;
  const hashTruncated = archFragment.length > MAX_ARCH_HASH_CHARS;
  const url = hashTruncated ? `${baseUrl}/` : `${baseUrl}/${archFragment}`;
  assertSafeLaunchUrl(url);
  const w = opts?.win ?? (typeof window !== 'undefined' ? window : undefined);
  const opened = w ? w.open(url, '_blank', 'noopener,noreferrer') : null;
  return { url, opened, hashTruncated };
}

/**
 * Menghitung ulang proyek RAB dan `RabSnapshot` dari `HouseSceneV1` secara deterministik.
 */
export function computeProjectAndRabFromScene(
  baseProject: Project,
  scene: HouseSceneV1,
  baselineTotalRp?: number,
): { project: Project; rab: RabResult; snapshot: RabSnapshot } {
  const updatedProject = applyHouseSceneToProject(baseProject, scene);
  const catalogKomponen = updatedProject.ratesLocked && updatedProject.priceSnapshot?.length
    ? updatedProject.priceSnapshot
    : SEED_CATALOG.komponen;
  const rab = computeRab({
    model: updatedProject.model,
    settings: DEFAULT_SETTINGS,
    catalog: { ...SEED_CATALOG, komponen: catalogKomponen },
    facade: updatedProject.facade,
    spec: updatedProject.spec,
    scope: updatedProject.scope,
    overrides: updatedProject.boqOverrides,
    extraItems: updatedProject.extraItems,
    ppnEnabled: updatedProject.ppnEnabled ?? true,
    iterations: 200,
  });
  const snapshot = rabResultToSnapshot(rab, baselineTotalRp);
  return {
    project: {
      ...updatedProject,
      houseScene: { ...scene, rabSnapshot: snapshot },
    },
    rab,
    snapshot,
  };
}

/**
 * Membangun `Project` sintetis awal dari draft Estimasi Penawaran untuk diluncurkan ke Studio 3D.
 */
export function createSynthProjectFromEstimation(
  draft: EstimationFormDraft,
  items: Array<EstimationItem | EstimationItemDraft>,
): Project {
  const combined = `${draft.title || ''} ${draft.notes || ''}`.toLowerCase();
  const floors = /2\s*lantai|lt\.?\s*2|tingkat\s*2/.test(combined)
    ? 2
    : /3\s*lantai|lt\.?\s*3/.test(combined)
      ? 3
      : 1;

  const areaFromItems = items
    .filter((it) => it.included && /^(m2|m²)$/i.test((it.unit || '').trim()))
    .reduce((max, it) => Math.max(max, Number(it.qty) || 0), 0);
  const areaFromTitle = (() => {
    const m = combined.match(/type\s*(\d{2,3})|(\d{2,3})\s*m2|(\d{2,3})\s*m²/);
    const n = m ? Number(m[1] || m[2] || m[3]) : 0;
    return n >= 24 && n <= 400 ? n : 0;
  })();

  const area = Math.max(
    36,
    Math.min(260, areaFromTitle || (areaFromItems >= 24 && areaFromItems <= 260 ? Math.round(areaFromItems) : 70)),
  );
  const bedrooms = area >= 90 ? 4 : area >= 60 ? 3 : 2;
  const bathrooms = area >= 65 ? 2 : 1;

  const now = new Date().toISOString();
  const model = createBuildingModel({
    name: draft.title?.trim() || `Rumah Type ${Math.round(area)}`,
    area,
    floors,
    bedrooms,
    bathrooms,
    finishing: 'menengah',
    location: 'Yogyakarta',
  });
  model.rooms = buildAutoRooms(model);

  return {
    id: draft.project_id || `est-arch-${Date.now()}`,
    name: draft.title?.trim() || 'Desain Rumah Froyek 3D',
    createdAt: now,
    updatedAt: now,
    status: 'indikatif',
    archived: false,
    location: model.location,
    model,
    ratesLocked: false,
    lastSavedAt: now,
    stage: 1,
    answers: [],
    facade: defaultFacade('minimalis', floors),
    spec: defaultSpec({ floors, soil: model.soil }),
    ppnEnabled: true,
    scope: { carport: true, canopy: true, balcony: floors > 1, secondarySkin: false },
  };
}

export function estimationDraftToHouseScene(
  draft: EstimationFormDraft,
  items: Array<EstimationItem | EstimationItemDraft>,
): { baseProject: Project; scene: HouseSceneV1; rab: RabResult; snapshot: RabSnapshot } {
  const baseProject = createSynthProjectFromEstimation(draft, items);
  const rab = computeRab({
    model: baseProject.model,
    settings: DEFAULT_SETTINGS,
    catalog: SEED_CATALOG,
    facade: baseProject.facade,
    spec: baseProject.spec,
    scope: baseProject.scope,
    ppnEnabled: true,
    iterations: 120,
  });
  const scene = projectToHouseScene(baseProject, rab);
  if (draft.customer_name) scene.meta.clientName = draft.customer_name;
  scene.meta.estimationId = draft.code || undefined;
  const snapshot = scene.rabSnapshot ?? rabResultToSnapshot(rab);
  return { baseProject: { ...baseProject, houseScene: scene }, scene, rab, snapshot };
}

/**
 * Mengunduh berkas standar `<slug>.froyek3d.json` ke komputer pengguna.
 */
export function downloadHouseSceneFile(scene: HouseSceneV1, projectName?: string): string {
  const validScene = houseSceneV1Schema.parse(scene);
  const filename = houseSceneFilename({ name: projectName || validScene.meta.projectName });
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return filename;
  }
  const json = JSON.stringify(validScene, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(objectUrl);
  return filename;
}

export interface Froyek3dHostSessionOptions {
  nonce: string;
  initialProject: Project;
  initialScene: HouseSceneV1;
  readOnly?: boolean;
  dealMemory?: DealMemoryEnvelope;
  handoffSession?: StudioHandoffSessionBinding;
  onManagerQuery?: (query: ManagerQuery) => unknown | Promise<unknown>;
  onManagerEvent?: (event: ManagerEvent) => void;
  win?: Pick<WindowLike, 'addEventListener' | 'removeEventListener'>;
  getTargetWindow?: () => { postMessage: (message: unknown, targetOrigin: string) => void } | null;
  applyBack?: (scene: HouseSceneV1) => void;
  onStatusChange?: (status: FroyekSyncStatus) => void;
  onReady?: (info: { origin: string }) => void;
  onAck?: (msg: Extract<FroyekBridgeMessage, { type: 'FROYEK_3D_ACK' }>) => void;
  onScenePatch?: (payload: {
    scene: HouseSceneV1;
    project: Project;
    rab: RabResult;
    snapshot: RabSnapshot;
  }) => void;
  onSave?: (payload: {
    target: 'rab_project' | 'estimator_quotation' | 'both';
    scene: HouseSceneV1;
    project: Project;
    rab: RabResult;
    snapshot: RabSnapshot;
  }) => void;
  onError?: (err: { code?: string; message: string }) => void;
}

export interface Froyek3dHostSession {
  readonly nonce: string;
  getState: () => {
    status: FroyekSyncStatus;
    connectedOrigin: string | null;
    project: Project;
    scene: HouseSceneV1;
    rab: RabResult;
    snapshot: RabSnapshot;
  };
  sendInit: (targetOriginOverride?: string) => boolean;
  updateScene: (nextScene: HouseSceneV1) => void;
  sendManagerQuery: (query: ManagerQuery['query']) => boolean;
  dispose: () => void;
}

/**
 * Mengelola sesi host 2 arah Froyek (`apps/web`) <-> Froyek 3D Studio (`3d.froyek.com`).
 * Menolak origin tidak terpercaya dan nonce yang tidak cocok.
 */
export function createFroyek3dHostSession(opts: Froyek3dHostSessionOptions): Froyek3dHostSession {
  const initialCalc = computeProjectAndRabFromScene(opts.initialProject, opts.initialScene);
  const baselineTotalRp = initialCalc.rab.total;

  let currentProject = initialCalc.project;
  let currentRab = initialCalc.rab;
  let currentSnapshot = rabResultToSnapshot(currentRab, baselineTotalRp);
  let currentScene: HouseSceneV1 = { ...opts.initialScene, rabSnapshot: currentSnapshot };
  let status: FroyekSyncStatus = 'waiting_ready';
  let connectedOrigin: string | null = null;
  let lastSourceWindow: { postMessage: (message: unknown, targetOrigin: string) => void } | null = null;

  const setStatus = (next: FroyekSyncStatus) => {
    status = next;
    opts.onStatusChange?.(next);
  };

  const postToStudio = (
    message: unknown,
    origin: string,
    sourceWin?: { postMessage: (msg: unknown, targetOrigin: string) => void } | null,
  ): boolean => {
    if (!isTrustedFroyekOrigin(origin)) return false;
    const target = sourceWin ?? opts.getTargetWindow?.() ?? lastSourceWindow;
    if (!target || typeof target.postMessage !== 'function') return false;
    try {
      target.postMessage(message, origin);
      return true;
    } catch {
      return false;
    }
  };

  const sendInitToOrigin = (
    origin: string,
    sourceWin?: { postMessage: (msg: unknown, targetOrigin: string) => void } | null,
  ): boolean => {
    const transportScene = prepareHouseSceneForTransport(currentScene);
    const ok = postToStudio(
      {
        type: 'FROYEK_3D_INIT',
        nonce: opts.nonce,
        sessionNonce: opts.nonce,
        readOnly: Boolean(opts.readOnly),
        scene: transportScene,
        rabSnapshot: currentSnapshot,
        ...(opts.dealMemory ? { dealMemory: opts.dealMemory } : {}),
      },
      origin,
      sourceWin,
    );
    if (ok) {
      postToStudio(
        {
          type: 'FROYEK_3D_RAB_SNAPSHOT',
          nonce: opts.nonce,
          sessionNonce: opts.nonce,
          revision: currentScene.meta.revision,
          rabSnapshot: currentSnapshot,
        },
        origin,
        sourceWin,
      );
    }
    return ok;
  };

  const handleMessage = async (event: MessageEvent) => {
    if (!isTrustedFroyekOrigin(event.origin)) {
      return;
    }

    const expectedTarget = opts.getTargetWindow?.();
    if (expectedTarget && event.source && event.source !== expectedTarget) {
      return;
    }

    const parsed = froyekBridgeMessageSchema.safeParse(event.data);
    const sourceWin =
      event.source && typeof (event.source as Window).postMessage === 'function'
        ? (event.source as unknown as { postMessage: (m: unknown, o: string) => void })
        : null;
    if (!parsed.success) {
      const managerQuery = managerQuerySchema.safeParse(event.data);
      if (managerQuery.success && managerQuery.data.nonce === opts.nonce && managerQuery.data.dealId === opts.dealMemory?.dealId) {
        if (managerQuery.data.query.kind === 'save_context') {
          if (!opts.dealMemory || !opts.handoffSession) {
            const eventMessage = { type: 'FROYEK_3D_MANAGER_EVENT' as const, nonce: managerQuery.data.nonce, requestId: managerQuery.data.requestId, dealId: managerQuery.data.dealId, event: { kind: 'conflict' as const, message: 'Penyimpanan konteks tidak tersedia pada sesi standalone.' } };
            postToStudio(eventMessage, event.origin, sourceWin);
            opts.onManagerEvent?.(managerEventSchema.parse(eventMessage));
            return;
          }
          try {
            const saved = await saveDealWithHandoffSession(opts.handoffSession, opts.dealMemory.orgId, managerQuery.data.dealId, managerQuery.data.query.envelope, managerQuery.data.query.expectedRevision);
            if (!saved.ok) {
              const conflict = { type: 'FROYEK_3D_MANAGER_EVENT' as const, nonce: managerQuery.data.nonce, requestId: managerQuery.data.requestId, dealId: managerQuery.data.dealId, event: { kind: 'conflict' as const, currentRevision: saved.currentRevision, message: 'Revisi konteks sudah berubah. Muat konteks terbaru sebelum menyimpan.' } };
              postToStudio(conflict, event.origin, sourceWin);
              opts.onManagerEvent?.(managerEventSchema.parse(conflict));
              return;
            }
            opts.dealMemory = saved.envelope;
            const savedEvent = { type: 'FROYEK_3D_MANAGER_EVENT' as const, nonce: managerQuery.data.nonce, requestId: managerQuery.data.requestId, dealId: managerQuery.data.dealId, event: { kind: 'context_saved' as const, dealMemory: saved.envelope, revision: saved.envelope.revision } };
            postToStudio(savedEvent, event.origin, sourceWin);
            opts.onManagerEvent?.(managerEventSchema.parse(savedEvent));
          } catch (error) {
            opts.onError?.({ code: 'MANAGER_SAVE_FAILED', message: error instanceof Error ? error.message : 'Gagal menyimpan konteks.' });
          }
        } else {
          await opts.onManagerQuery?.(managerQuery.data);
        }
      }
      const managerParsed = managerEventSchema.safeParse(event.data);
      if (managerParsed.success && managerParsed.data.nonce === opts.nonce && managerParsed.data.dealId === opts.dealMemory?.dealId) {
        opts.onManagerEvent?.(managerParsed.data);
      }
      return;
    }

    const msg = parsed.data;
    const incomingNonce = msg.nonce ?? msg.sessionNonce;
    if (!incomingNonce || incomingNonce !== opts.nonce) {
      return;
    }

    if (sourceWin) lastSourceWindow = sourceWin;
    connectedOrigin = event.origin;

    if (msg.type === 'FROYEK_3D_READY') {
      setStatus('connected');
      sendInitToOrigin(event.origin, sourceWin);
      opts.onReady?.({ origin: event.origin });
      return;
    }

    if (msg.type === 'FROYEK_3D_ACK') {
      if (status === 'waiting_ready') setStatus('connected');
      opts.onAck?.(msg);
      return;
    }

      if (msg.type === 'FROYEK_3D_SCENE_PATCH') {
      const incomingScene = msg.scene ?? msg.payload;
      if (!incomingScene) return;
      const next = computeProjectAndRabFromScene(currentProject, incomingScene, baselineTotalRp);
      currentRab = next.rab;
      currentSnapshot = next.snapshot;
      currentScene = { ...incomingScene, rabSnapshot: currentSnapshot };
      currentProject = { ...next.project, houseScene: currentScene };
      if (status === 'waiting_ready') setStatus('connected');

      opts.onScenePatch?.({
        scene: currentScene,
        project: currentProject,
        rab: currentRab,
        snapshot: currentSnapshot,
      });

      postToStudio(
        {
          type: 'FROYEK_3D_RAB_SNAPSHOT',
          nonce: opts.nonce,
          sessionNonce: opts.nonce,
          revision: msg.revision,
          rabSnapshot: currentSnapshot,
        },
        event.origin,
        sourceWin,
      );
      postToStudio(
        {
          type: 'FROYEK_3D_ACK',
          nonce: opts.nonce,
          sessionNonce: opts.nonce,
          revision: msg.revision,
          geometryHash: incomingScene.meta.geometryHash,
          receivedType: 'FROYEK_3D_SCENE_PATCH',
        },
        event.origin,
        sourceWin,
      );
      return;
    }

    if (msg.type === 'FROYEK_3D_SAVE') {
      const incomingScene = msg.scene ?? msg.payload;
      if (!incomingScene) return;
      const next = computeProjectAndRabFromScene(currentProject, incomingScene, baselineTotalRp);
      currentRab = next.rab;
      currentSnapshot = next.snapshot;
      currentScene = { ...incomingScene, rabSnapshot: currentSnapshot };
      currentProject = { ...next.project, houseScene: currentScene };
      setStatus('saved');

      opts.applyBack?.(currentScene);
      opts.onSave?.({
        target: msg.target,
        scene: currentScene,
        project: currentProject,
        rab: currentRab,
        snapshot: currentSnapshot,
      });

      postToStudio(
        {
          type: 'FROYEK_3D_ACK',
          nonce: opts.nonce,
          sessionNonce: opts.nonce,
          revision: currentScene.meta.revision,
          geometryHash: currentScene.meta.geometryHash,
          receivedType: 'FROYEK_3D_SAVE',
        },
        event.origin,
        sourceWin,
      );
      return;
    }

    if (msg.type === 'FROYEK_3D_ERROR') {
      setStatus('error');
      opts.onError?.({ code: msg.code, message: msg.message });
    }
  };

  const hostWin: Pick<WindowLike, 'addEventListener' | 'removeEventListener'> | undefined =
    opts.win ?? (typeof window !== 'undefined' ? window : undefined);
  hostWin?.addEventListener('message', handleMessage);

  return {
    nonce: opts.nonce,
    getState: () => ({
      status,
      connectedOrigin,
      project: currentProject,
      scene: currentScene,
      rab: currentRab,
      snapshot: currentSnapshot,
    }),
    sendInit: (targetOriginOverride?: string) => {
      const origin = targetOriginOverride ?? connectedOrigin;
      if (!origin) return false;
      return sendInitToOrigin(origin);
    },
    updateScene: (nextScene: HouseSceneV1) => {
      const next = computeProjectAndRabFromScene(currentProject, nextScene, baselineTotalRp);
      currentRab = next.rab;
      currentSnapshot = next.snapshot;
      currentScene = { ...nextScene, rabSnapshot: currentSnapshot };
      currentProject = { ...next.project, houseScene: currentScene };
    },
    sendManagerQuery: (query) => {
      const origin = connectedOrigin;
      if (!origin || !opts.dealMemory) return false;
      const message = { type: 'FROYEK_3D_MANAGER_QUERY' as const, nonce: opts.nonce, requestId: crypto.randomUUID(), dealId: opts.dealMemory.dealId, query };
      const parsed = managerQuerySchema.safeParse(message);
      if (!parsed.success) return false;
      return postToStudio(parsed.data, origin);
    },
    dispose: () => {
      hostWin?.removeEventListener('message', handleMessage);
    },
  };
}
