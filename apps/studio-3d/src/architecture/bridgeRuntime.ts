import { useEffect, useRef } from 'react';
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import {
  ensureHouseSceneV1,
  froyekBridgeMessageSchema,
  HOUSE_SCENE_SCHEMA_VERSION,
  parseHouseSceneV1,
  type HouseSceneV1,
} from './contract';
import { useStore } from '../store';
import { createManagerBridge, getActiveHandoffSession, isStrictManagerOrigin, parseManagerEvent, type HandoffSession, type ManagerBridgeDeps } from './managerBridge';
import { dealMemoryEnvelopeSchema, mergeDecisions, type DealDecision, type DealMemoryEnvelope, type ManagerEvent } from './managerContract';

const SYNC_CHANNEL = 'froyek-3d-sync';
const MAX_BRIDGE_PAYLOAD_BYTES = 256 * 1024;

let lastTrustedOrigin: string | null = null;
let activeExpectedNonce: string | null = null;
let activeManagerPost: ((message: unknown, targetOrigin: string) => void) | null = null;
const pendingContextSaves = new Map<string, { session: HandoffSession; envelope: DealMemoryEnvelope }>();
const pendingContextReloads = new Set<HandoffSession>();

function requestId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function saveActiveDealDecision(decision: DealDecision): DealMemoryEnvelope | null {
  const session = getActiveHandoffSession();
  if (!session || !activeManagerPost) return null;
  let next: DealMemoryEnvelope;
  try {
    next = dealMemoryEnvelopeSchema.parse({
      ...session.envelope,
      revision: session.envelope.revision + 1,
      decisions: mergeDecisions(session.envelope.decisions, [decision]).slice(-40),
      rollingSummary: `${session.envelope.rollingSummary} ${decision.key}: ${decision.value}`.trim().slice(-680),
    });
  } catch {
    activeManagerPost({
      type: 'FROYEK_3D_MANAGER_EVENT',
      nonce: session.session,
      requestId: requestId(),
      dealId: session.dealId,
      event: { kind: 'error', code: 'MANAGER_SAVE_INVALID', message: 'Konteks Manager tidak dapat disiapkan untuk disimpan.' },
    }, lastTrustedOrigin ?? 'https://froyek.com');
    return null;
  }
  const id = requestId();
  pendingContextSaves.set(id, { session, envelope: next });
  activeManagerPost({
    type: 'FROYEK_3D_MANAGER_QUERY',
    nonce: session.session,
    requestId: id,
    dealId: session.dealId,
    query: { kind: 'save_context', envelope: next, expectedRevision: session.envelope.revision },
  }, lastTrustedOrigin ?? 'https://froyek.com');
  return next;
}

export function applyContextSaveResult(
  session: HandoffSession,
  event: ManagerEvent,
): 'saved' | 'conflict' | 'error' | 'ignored' {
  if (event.dealId !== session.dealId) return 'ignored';
  if (event.event.kind === 'context_saved') {
    session.envelope = event.event.dealMemory;
    return 'saved';
  }
  if (event.event.kind === 'conflict') return 'conflict';
  if (event.event.kind === 'error') return 'error';
  return 'ignored';
}

function handleManagerEventMessage(data: unknown): void {
  const event = parseManagerEvent(data);
  if (event?.event.kind === 'context') {
    for (const session of pendingContextReloads) {
      if (session.dealId === event.dealId) {
        session.envelope = event.event.dealMemory;
        pendingContextReloads.delete(session);
        break;
      }
    }
  }
  if (!event) return;
  const pending = pendingContextSaves.get(event.requestId);
  if (!pending || pending.session.dealId !== event.dealId) return;
  const result = applyContextSaveResult(pending.session, event);
  if (result === 'saved') {
    pendingContextSaves.delete(event.requestId);
  } else if (result === 'conflict') {
    pendingContextSaves.delete(event.requestId);
    pendingContextReloads.add(pending.session);
    activeManagerPost?.({
      type: 'FROYEK_3D_MANAGER_QUERY',
      nonce: pending.session.session,
      requestId: requestId(),
      dealId: pending.session.dealId,
      query: { kind: 'get_context' },
    }, lastTrustedOrigin ?? 'https://froyek.com');
  } else if (result === 'error') {
    pendingContextSaves.delete(event.requestId);
  }
}

export function emitActiveRenderReady(imageDataUrl: string, driftScore: number, renderRequestId?: string): boolean {
  const session = getActiveHandoffSession();
  if (!session || !activeManagerPost || driftScore > 0.35 || !imageDataUrl.startsWith('data:image/')) return false;
  activeManagerPost({
    type: 'FROYEK_3D_MANAGER_EVENT',
    nonce: session.renderNonce ?? session.session,
    requestId: renderRequestId ?? requestId(),
    dealId: session.dealId,
    event: { kind: 'render_ready', imageDataUrl, driftScore },
  }, lastTrustedOrigin ?? 'https://froyek.com');
  return true;
}

export function getLastTrustedOrigin(): string | null {
  return lastTrustedOrigin;
}

export function resetBridgeSecurityState(): void {
  lastTrustedOrigin = null;
  activeExpectedNonce = null;
}

export function extractOriginFromUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === 'null') return null;
  try {
    const u = new URL(trimmed);
    if (u.username || u.password) return null;
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.origin;
  } catch {
    return null;
  }
}

/**
 * Validasi ketat allowlist origin untuk komunikasi `postMessage` Froyek 3D Studio.
 * Mengizinkan:
 * - `window.location.origin` (atau `currentOrigin` eksplisit)
 * - `https://froyek.com` & subdomain `https://*.froyek.com`
 * - preview Vercel untuk prefix proyek resmi dengan suffix branch
 * - dev lokal `http://localhost:*`, `https://localhost:*`, `http://127.0.0.1:*`, `https://127.0.0.1:*`
 */
export function isTrustedFroyekOrigin(origin: string, currentOrigin?: string | null): boolean {
  if (!origin || typeof origin !== 'string') return false;
  const trimmed = origin.trim();
  if (!trimmed || trimmed === 'null') return false;

  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    return false;
  }

  // Tolak kredensial di URL, path tambahan, query, hash, atau trailing slash
  if (u.username || u.password || u.pathname !== '/' || u.search || u.hash || u.origin !== trimmed) {
    return false;
  }

  const selfOrigin =
    currentOrigin !== undefined
      ? currentOrigin
      : typeof window !== 'undefined' && window.location
        ? window.location.origin
        : null;
  if (selfOrigin && selfOrigin !== 'null' && u.origin === selfOrigin) {
    return true;
  }

  if ((u.protocol === 'http:' || u.protocol === 'https:') && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) {
    return true;
  }

  if (u.protocol === 'https:') {
    if (u.hostname === 'froyek.com' || /^(?:app|estimator|3d)\.froyek\.com$/i.test(u.hostname)) {
      return true;
    }
    if (/^(?:froyek|monefyi|estimator|intero|3d-intero)(?:-(?:git|preview|studio)(?:-[a-z0-9-]+)?)?\.vercel\.app$/i.test(u.hostname)) {
      return true;
    }
  }

  return false;
}

/**
 * Menentukan target origin aman untuk `FROYEK_3D_READY` (tanpa pernah memakai `'*'`):
 * 1. `?hostOrigin` jika valid menurut `isTrustedFroyekOrigin`
 * 2. Origin dari `document.referrer` jika valid menurut `isTrustedFroyekOrigin`
 * 3. `window.location.origin`
 */
export function resolveReadyTargetOrigin(opts?: {
  hostOrigin?: string | null;
  referrer?: string | null;
  currentOrigin?: string | null;
}): string {
  const selfOrigin =
    opts?.currentOrigin ??
    (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
      ? window.location.origin
      : 'https://froyek.com');

  const candidateHost = extractOriginFromUrl(opts?.hostOrigin);
  if (candidateHost && isTrustedFroyekOrigin(candidateHost, selfOrigin)) {
    return candidateHost;
  }

  const rawRef = opts?.referrer !== undefined ? opts.referrer : typeof document !== 'undefined' ? document.referrer : '';
  const candidateRef = extractOriginFromUrl(rawRef);
  if (candidateRef && isTrustedFroyekOrigin(candidateRef, selfOrigin)) {
    return candidateRef;
  }

  return selfOrigin;
}

export interface FroyekLaunchParams {
  embed: boolean;
  bridge: boolean;
  syncFroyek: boolean;
  importJson: boolean;
  importAuto: boolean;
  designId: string | null;
  nonce: string | null;
  hostOrigin: string | null;
  resolvedTargetOrigin: string;
  archScene: HouseSceneV1 | null;
  shouldEnterEditorImmediately: boolean;
}

export function parseArchFromHash(hash: string): HouseSceneV1 | null {
  if (!hash || !hash.startsWith('#arch=')) return null;
  try {
    const encoded = hash.slice('#arch='.length);
    const json = decompressFromEncodedURIComponent(encoded);
    if (!json) return null;
    return parseHouseSceneV1(JSON.parse(json));
  } catch {
    return null;
  }
}

export function encodeHouseSceneToHash(scene: HouseSceneV1): string {
  return compressToEncodedURIComponent(JSON.stringify(prepareHouseSceneForTransport(ensureHouseSceneV1(scene))));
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
  const structuralOnly = { ...scene, mep: undefined, engineeringOmitted: { ...scene.engineeringOmitted, mep: true } };
  if (byteLength(structuralOnly) <= maxBytes) return structuralOnly;
  const mepOnly = { ...scene, structural: undefined, engineeringOmitted: { ...scene.engineeringOmitted, structural: true } };
  if (byteLength(mepOnly) <= maxBytes) return mepOnly;
  return { ...scene, structural: undefined, mep: undefined, engineeringOmitted: { ...scene.engineeringOmitted, structural: true, mep: true } };
}

export function parseFroyekLaunchParams(
  search: string,
  hash = '',
  referrer?: string | null,
  currentOrigin?: string | null,
): FroyekLaunchParams {
  const qs = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const embedParam = (qs.get('embed') ?? '').trim().toLowerCase();
  const embed = embedParam === '1' || embedParam === 'true';
  const bridgeParam = (qs.get('bridge') ?? '').trim().toLowerCase();
  const bridge = bridgeParam === '1' || bridgeParam === 'true';
  const syncParam = (qs.get('sync') ?? '').trim().toLowerCase();
  const syncFroyek = syncParam === 'froyek' || syncParam === '1' || bridge;
  const importParam = (qs.get('import') ?? '').trim().toLowerCase();
  const importJson = importParam === 'json' || importParam === '1';
  const importAuto = importParam === 'auto';
  const rawDesignId = (qs.get('design') ?? '').trim();
  const designId = rawDesignId ? rawDesignId : null;
  const rawNonce = (qs.get('nonce') ?? qs.get('sessionNonce') ?? '').trim();
  const nonce = rawNonce ? rawNonce : null;

  const rawHostOrigin = extractOriginFromUrl(qs.get('hostOrigin'));
  const validHostOrigin =
    rawHostOrigin && isTrustedFroyekOrigin(rawHostOrigin, currentOrigin) ? rawHostOrigin : null;

  const resolvedTargetOrigin = resolveReadyTargetOrigin({
    hostOrigin: validHostOrigin,
    referrer,
    currentOrigin,
  });

  const archScene = parseArchFromHash(hash);
  const shouldEnterEditorImmediately = embed || bridge || syncFroyek || importJson || importAuto || Boolean(designId) || Boolean(archScene);

  return {
    embed,
    bridge,
    syncFroyek,
    importJson,
    importAuto,
    designId,
    nonce,
    hostOrigin: validHostOrigin,
    resolvedTargetOrigin,
    archScene,
    shouldEnterEditorImmediately,
  };
}

export interface PostBridgeOptions {
  targetOrigin?: string;
  allowSameOriginChannel?: boolean;
  postTarget?: {
    parent?: { postMessage: (msg: unknown, targetOrigin: string) => void } | null;
    opener?: { postMessage: (msg: unknown, targetOrigin: string) => void } | null;
  };
}

function withNonceFields(nonce?: string | null): { nonce: string; sessionNonce: string } | Record<string, never> {
  const clean = typeof nonce === 'string' && nonce.trim().length > 0 ? nonce.trim() : null;
  return clean ? { nonce: clean, sessionNonce: clean } : {};
}

/**
 * Menjaga kompatibilitas penuh dengan kontrak `modul-rab-arena` (`["pelana","perisai","limasan","datar"]`)
 * saat mengirim pesan `postMessage` keluar: atap `sandar` dipetakan ke `pelana` secara struktural
 * sambil menyimpan penanda `materials.overrides.roofVariant = 'sandar'` agar pulih utuh di Studio 3D.
 */
export function toRabBridgeCompatibleScene(scene: HouseSceneV1): HouseSceneV1 {
  const ensured = ensureHouseSceneV1(scene);
  if (ensured.roof.type !== 'sandar' && ensured.facade.roofType !== 'sandar') {
    return ensured;
  }
  return {
    ...ensured,
    roof: {
      ...ensured.roof,
      type: 'pelana',
    },
    facade: {
      ...ensured.facade,
      roofType: 'pelana',
    },
    materials: {
      ...ensured.materials,
      overrides: {
        ...(ensured.materials.overrides ?? {}),
        roofVariant: 'sandar',
      },
    },
  };
}

export function postBridgeToHost(msg: unknown, opts?: PostBridgeOptions): string | null {
  const resolvedOrigin =
    opts?.targetOrigin ??
    lastTrustedOrigin ??
    (typeof window !== 'undefined'
      ? resolveReadyTargetOrigin({
        hostOrigin: new URLSearchParams(window.location.search).get('hostOrigin'),
        referrer: typeof document !== 'undefined' ? document.referrer : '',
        currentOrigin: window.location.origin,
      })
      : null);

  if (!resolvedOrigin || resolvedOrigin === '*' || !isTrustedFroyekOrigin(resolvedOrigin)) {
    return null;
  }

  try {
    if (opts?.postTarget) {
      opts.postTarget.parent?.postMessage(msg, resolvedOrigin);
      opts.postTarget.opener?.postMessage(msg, resolvedOrigin);
    } else if (typeof window !== 'undefined') {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(msg, resolvedOrigin);
      }
      if (window.opener) {
        window.opener.postMessage(msg, resolvedOrigin);
      }
    }

    const selfOrigin = typeof window !== 'undefined' && window.location ? window.location.origin : null;
    const messageType = msg && typeof msg === 'object' && 'type' in msg ? (msg as { type?: unknown }).type : null;
    const isManagerMessage = messageType === 'FROYEK_3D_MANAGER_QUERY' || messageType === 'FROYEK_3D_MANAGER_EVENT';
    if (
      !isManagerMessage &&
      opts?.allowSameOriginChannel !== false &&
      selfOrigin &&
      resolvedOrigin === selfOrigin &&
      typeof BroadcastChannel !== 'undefined'
    ) {
      const ch = new BroadcastChannel(SYNC_CHANNEL);
      ch.postMessage(msg);
      ch.close();
    }
  } catch {
    /* abaikan error lintas-origin yang tidak kritis */
  }

  return resolvedOrigin;
}

export interface BridgeHandleResult {
  accepted: boolean;
  reason?: 'ignored' | 'untrusted_origin' | 'missing_nonce' | 'nonce_mismatch' | 'invalid_payload';
  type?: string;
  replyTargetOrigin?: string | null;
}

export { isStrictManagerOrigin };

const managerBridges = new WeakMap<object, ReturnType<typeof createManagerBridge>>();

export async function handleManagerMessage(event: { origin: string; source?: unknown; data: unknown }, deps: ManagerBridgeDeps) {
  let bridge = managerBridges.get(deps);
  if (!bridge) {
    bridge = createManagerBridge(deps);
    managerBridges.set(deps, bridge);
  }
  return bridge.handleManagerMessage(event);
}

const OUTGOING_ONLY_TYPES = new Set([
  'FROYEK_3D_READY',
  'FROYEK_3D_ACK',
  'FROYEK_3D_SAVE',
  'FROYEK_3D_SCENE_PATCH',
  'FROYEK_3D_ERROR',
]);

export function handleFroyekMessageEvent(
  event: { origin: string; data: unknown },
  opts?: {
    currentOrigin?: string | null;
    expectedNonce?: string | null;
    onEnterEditor?: () => void;
    onSceneLoaded?: (scene: HouseSceneV1) => void;
    postTarget?: PostBridgeOptions['postTarget'];
  },
): BridgeHandleResult {
  if (!isTrustedFroyekOrigin(event.origin, opts?.currentOrigin)) {
    return { accepted: false, reason: 'untrusted_origin' };
  }

  const raw = event.data;
  if (!raw || typeof raw !== 'object') {
    return { accepted: false, reason: 'ignored' };
  }
  const rec = raw as Record<string, unknown>;
  if (typeof rec.type !== 'string' || !rec.type.startsWith('FROYEK_3D_')) {
    return { accepted: false, reason: 'ignored' };
  }
  if (OUTGOING_ONLY_TYPES.has(rec.type)) {
    return { accepted: false, reason: 'ignored' };
  }

  const st = useStore.getState();
  const expectedNonce =
    opts?.expectedNonce !== undefined
      ? opts.expectedNonce
      : activeExpectedNonce ?? st.froyekSession.sessionNonce;

  const rawNonce =
    typeof rec.nonce === 'string' && rec.nonce.trim()
      ? rec.nonce.trim()
      : typeof rec.sessionNonce === 'string' && rec.sessionNonce.trim()
        ? rec.sessionNonce.trim()
        : null;

  const errorReplyOrigin = lastTrustedOrigin ?? event.origin;

  if (rec.type === 'FROYEK_3D_INIT' && !rawNonce) {
    postBridgeToHost(
      {
        type: 'FROYEK_3D_ERROR',
        ...withNonceFields(expectedNonce),
        code: 'MISSING_NONCE',
        message: 'FROYEK_3D_INIT wajib menyertakan nonce atau sessionNonce non-kosong.',
      },
      { targetOrigin: errorReplyOrigin, postTarget: opts?.postTarget },
    );
    return { accepted: false, reason: 'missing_nonce', replyTargetOrigin: errorReplyOrigin };
  }

  if (expectedNonce && rawNonce !== expectedNonce) {
    postBridgeToHost(
      {
        type: 'FROYEK_3D_ERROR',
        ...withNonceFields(expectedNonce),
        code: 'NONCE_MISMATCH',
        message: 'Nonce sesi sinkronisasi Froyek 3D tidak cocok.',
      },
      { targetOrigin: errorReplyOrigin, postTarget: opts?.postTarget },
    );
    return { accepted: false, reason: 'nonce_mismatch', replyTargetOrigin: errorReplyOrigin };
  }

  const parsed = froyekBridgeMessageSchema.safeParse(raw);
  if (!parsed.success) {
    postBridgeToHost(
      {
        type: 'FROYEK_3D_ERROR',
        ...withNonceFields(expectedNonce ?? rawNonce),
        code: 'INVALID_PAYLOAD',
        message: 'Payload pesan Froyek 3D tidak memenuhi skema HouseSceneV1.',
      },
      { targetOrigin: errorReplyOrigin, postTarget: opts?.postTarget },
    );
    return { accepted: false, reason: 'invalid_payload', replyTargetOrigin: errorReplyOrigin };
  }

  const msg = parsed.data;

  if (msg.type === 'FROYEK_3D_INIT') {
    const incomingScene = msg.scene ?? msg.payload;
    if (!incomingScene || !rawNonce) {
      postBridgeToHost(
        {
          type: 'FROYEK_3D_ERROR',
          ...withNonceFields(expectedNonce ?? rawNonce),
          code: 'MISSING_SCENE',
          message: 'FROYEK_3D_INIT tidak menyertakan objek scene HouseSceneV1.',
        },
        { targetOrigin: errorReplyOrigin, postTarget: opts?.postTarget },
      );
      return { accepted: false, reason: 'invalid_payload', replyTargetOrigin: errorReplyOrigin };
    }

    const ensured = ensureHouseSceneV1(incomingScene);
    lastTrustedOrigin = event.origin;
    const effectiveNonce = rawNonce;
    activeExpectedNonce = effectiveNonce;

      st.loadHouseScene(ensured, { pushHistory: false, resetCamera: true });
      st.ui({
        froyekSession: {
        connected: true,
        sessionNonce: effectiveNonce,
        readOnly: msg.readOnly,
        rabLoading: false,
        lastSyncedAt: Date.now(),
      },
      ...(msg.readOnly ? { shareMode: 'view' } : {}),
      });
      if (ensured.engineeringOmitted?.structural || ensured.engineeringOmitted?.mep) {
        useStore.getState().setFroyekNotices([
          ...useStore.getState().froyekNotices.filter((notice) => notice.userMessage !== 'Data teknis tidak dikirim karena ukuran payload.'),
          { severity: 'warning', userMessage: 'Data teknis tidak dikirim karena ukuran payload.' },
        ]);
      }

    opts?.onSceneLoaded?.(ensured);
    opts?.onEnterEditor?.();

    postBridgeToHost(
      {
        type: 'FROYEK_3D_ACK',
        ...withNonceFields(effectiveNonce),
        projectId: ensured.meta.projectId,
        revision: ensured.meta.revision,
        modelVersion: ensured.meta.modelVersion,
        geometryHash: ensured.meta.geometryHash,
      },
      { targetOrigin: lastTrustedOrigin, postTarget: opts?.postTarget },
    );

    return { accepted: true, type: 'FROYEK_3D_INIT', replyTargetOrigin: lastTrustedOrigin };
  }

  if (msg.type === 'FROYEK_3D_RAB_SNAPSHOT') {
    const snap = msg.rabSnapshot ?? msg.payload;
    const replyNonce = expectedNonce ?? rawNonce;
    if (!snap) {
      postBridgeToHost(
        {
          type: 'FROYEK_3D_ERROR',
          ...withNonceFields(replyNonce),
          code: 'MISSING_RAB_SNAPSHOT',
          message: 'FROYEK_3D_RAB_SNAPSHOT tidak menyertakan rabSnapshot.',
        },
        { targetOrigin: errorReplyOrigin, postTarget: opts?.postTarget },
      );
      return { accepted: false, reason: 'invalid_payload', replyTargetOrigin: errorReplyOrigin };
    }
    if (!lastTrustedOrigin) lastTrustedOrigin = event.origin;
    st.receiveRabSnapshot(snap);
    return { accepted: true, type: 'FROYEK_3D_RAB_SNAPSHOT', replyTargetOrigin: lastTrustedOrigin };
  }

  return { accepted: false, reason: 'ignored' };
}

export function sendFroyekReady(opts?: {
  nonce?: string | null;
  hostOrigin?: string | null;
  referrer?: string | null;
  currentOrigin?: string | null;
  postTarget?: PostBridgeOptions['postTarget'];
}): string | null {
  const targetOrigin = resolveReadyTargetOrigin({
    hostOrigin: opts?.hostOrigin,
    referrer: opts?.referrer,
    currentOrigin: opts?.currentOrigin,
  });
  const nonce = opts?.nonce ?? activeExpectedNonce ?? useStore.getState().froyekSession.sessionNonce ?? null;
  if (nonce) activeExpectedNonce = nonce;

  return postBridgeToHost(
    {
      type: 'FROYEK_3D_READY',
      supportsArchitecture: true,
      schemaVersion: HOUSE_SCENE_SCHEMA_VERSION,
      ...withNonceFields(nonce),
    },
    { targetOrigin, postTarget: opts?.postTarget },
  );
}

export function triggerFroyekSave(
  target: 'rab_project' | 'estimator_quotation' | 'both' = 'both',
  postTarget?: PostBridgeOptions['postTarget'],
): boolean {
  const s = useStore.getState();
  if (!s.houseScene) return false;
  const replyOrigin = lastTrustedOrigin;
  if (!replyOrigin || !isTrustedFroyekOrigin(replyOrigin)) {
    return false;
  }
  const ensured = prepareHouseSceneForTransport(toRabBridgeCompatibleScene(s.houseScene));
  const nonce = activeExpectedNonce ?? s.froyekSession.sessionNonce ?? null;
  postBridgeToHost(
    {
      type: 'FROYEK_3D_SAVE',
      ...withNonceFields(nonce),
      target,
      scene: ensured,
    },
    { targetOrigin: replyOrigin, postTarget },
  );
  return true;
}

export function downloadFroyek3dFile(scene: HouseSceneV1) {
  const ensured = ensureHouseSceneV1(scene);
  const blob = new Blob([JSON.stringify(prepareHouseSceneForTransport(ensured), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${ensured.meta.projectName.replace(/[^a-zA-Z0-9_-]/g, '_')}.froyek3d.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Hook sinkronisasi real-time 2 arah antara Froyek 3D Studio dan Host Monefyi/Froyek + Engine RAB
 * dengan validasi ketat `isTrustedFroyekOrigin` & `nonce`.
 */
export function useFroyekBridgeRuntime(opts?: {
  onEnterEditor?: () => void;
  managerSession?: HandoffSession | null;
  onManagerDesign?: ManagerBridgeDeps['onDesign'];
}) {
  const lastRevSent = useRef<number>(0);
  const onEnterRef = useRef(opts?.onEnterEditor);
  onEnterRef.current = opts?.onEnterEditor;
  const managerDesignRef = useRef(opts?.onManagerDesign);
  managerDesignRef.current = opts?.onManagerDesign;

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const launch = parseFroyekLaunchParams(
      window.location.search,
      window.location.hash,
      typeof document !== 'undefined' ? document.referrer : '',
      window.location.origin,
    );

    if (opts?.managerSession) {
      lastTrustedOrigin = launch.resolvedTargetOrigin;
      const cur = useStore.getState();
      cur.ui({
        froyekSession: {
          ...cur.froyekSession,
          connected: true,
          sessionNonce: opts.managerSession.session,
          readOnly: false,
        },
      });
    }

    if (launch.nonce) {
      activeExpectedNonce = launch.nonce;
      const cur = useStore.getState();
      if (cur.froyekSession.sessionNonce !== launch.nonce) {
        cur.ui({
          froyekSession: {
            ...cur.froyekSession,
            sessionNonce: launch.nonce,
          },
        });
      }
    }

    const managerDeps: ManagerBridgeDeps | null = opts?.managerSession ? {
      nonce: opts.managerSession.session,
      dealId: opts.managerSession.dealId,
      source: window.parent !== window ? window.parent : (window.opener ?? undefined),
      getRevision: () => useStore.getState().houseScene?.meta.revision ?? opts.managerSession!.envelope.revision,
      getDealMemory: () => opts.managerSession!.envelope,
      onQuery: (query) => {
        if (query.query.kind !== 'save_context') return undefined;
        if (query.query.envelope.dealId !== opts.managerSession!.dealId) throw new Error('DEAL_MISMATCH');
        if (query.query.expectedRevision !== opts.managerSession!.envelope.revision) throw new Error('REVISION_CONFLICT');
        return undefined;
      },
      onDesign: (design, query) => managerDesignRef.current?.(design, query),
      postMessage: (message, targetOrigin) => postBridgeToHost(message, { targetOrigin }),
    } : null;
    activeManagerPost = managerDeps ? (message, targetOrigin) => postBridgeToHost(message, { targetOrigin }) : null;
    const onWindowMessage = (e: MessageEvent) => {
      if (managerDeps && (e.data?.type === 'FROYEK_3D_MANAGER_QUERY' || e.data?.type === 'FROYEK_3D_MANAGER_EVENT')) {
        if (isStrictManagerOrigin(e.origin)) lastTrustedOrigin = e.origin;
        if (e.data.type === 'FROYEK_3D_MANAGER_EVENT') handleManagerEventMessage(e.data);
        void handleManagerMessage({ origin: e.origin, source: e.source, data: e.data }, managerDeps);
        return;
      }
      handleFroyekMessageEvent(
        { origin: e.origin, data: e.data },
        {
          currentOrigin: window.location.origin,
          onEnterEditor: () => onEnterRef.current?.(),
          onSceneLoaded: (scene) => {
            lastRevSent.current = scene.meta.revision;
          },
        },
      );
    };
    window.addEventListener('message', onWindowMessage);

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(SYNC_CHANNEL);
      bc.onmessage = (e) => {
        if (e.data && typeof e.data === 'object' &&
          ((e.data as { type?: unknown }).type === 'FROYEK_3D_MANAGER_QUERY' ||
            (e.data as { type?: unknown }).type === 'FROYEK_3D_MANAGER_EVENT')) return;
        handleFroyekMessageEvent(
          { origin: window.location.origin, data: e.data },
          {
            currentOrigin: window.location.origin,
            onEnterEditor: () => onEnterRef.current?.(),
            onSceneLoaded: (scene) => {
              lastRevSent.current = scene.meta.revision;
            },
          },
        );
      };
    }

    sendFroyekReady({
      nonce: launch.nonce,
      hostOrigin: launch.hostOrigin,
      referrer: typeof document !== 'undefined' ? document.referrer : '',
      currentOrigin: window.location.origin,
    });

    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = useStore.subscribe((s, prev) => {
      if (
        s.houseScene !== prev.houseScene &&
        s.houseScene &&
        s.froyekSession.connected &&
        lastTrustedOrigin
      ) {
        if (s.houseScene.meta.revision <= lastRevSent.current) return;
        const nextRev = s.houseScene.meta.revision;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          const cur = useStore.getState();
          if (!cur.houseScene || !lastTrustedOrigin) return;
          const ensured = prepareHouseSceneForTransport(toRabBridgeCompatibleScene(cur.houseScene));
          lastRevSent.current = ensured.meta.revision;
          const nonce = activeExpectedNonce ?? cur.froyekSession.sessionNonce ?? null;
          cur.ui({ froyekSession: { ...cur.froyekSession, rabLoading: true } });
          postBridgeToHost(
            {
              type: 'FROYEK_3D_SCENE_PATCH',
              ...withNonceFields(nonce),
              revision: nextRev,
              scene: ensured,
            },
            { targetOrigin: lastTrustedOrigin },
          );
        }, 180);
      }
    });

    return () => {
      window.removeEventListener('message', onWindowMessage);
      bc?.close();
      unsub();
      if (timer) clearTimeout(timer);
      for (const [id, pending] of pendingContextSaves) {
        if (pending.session === opts?.managerSession) pendingContextSaves.delete(id);
      }
      if (opts?.managerSession) pendingContextReloads.delete(opts.managerSession);
      activeManagerPost = null;
    };
  }, [opts?.managerSession?.session, opts?.managerSession?.dealId]);
}
