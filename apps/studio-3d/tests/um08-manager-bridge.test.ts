import { describe, expect, it, vi } from 'vitest';
import { consumeHandoffFromHash, createManagerBridge, isStrictManagerOrigin } from '../src/architecture/managerBridge';
import { applyContextSaveResult, postBridgeToHost } from '../src/architecture/bridgeRuntime';

const dealId = '00000000-0000-4000-8000-000000000002';
const requestId = '00000000-0000-4000-8000-000000000003';
const nonce = '0123456789abcdef';
const design = { schemaVersion: 'FroyekDesignV3', projectName: 'Dapur', units: [], customAssemblies: [] };

function base(query: unknown) {
  return { type: 'FROYEK_3D_MANAGER_QUERY', nonce, requestId, dealId, query };
}

describe('UM-08 manager bridge', () => {
  it('applies a context revision only after context_saved', () => {
    const session = {
      session: 'opaque-session',
      dealId,
      orgId: '00000000-0000-4000-8000-000000000010',
      envelope: {
        schemaVersion: 'DealMemoryEnvelopeV1' as const,
        orgId: '00000000-0000-4000-8000-000000000010',
        dealId,
        sessionId: null,
        estimationId: null,
        projectId: null,
        revision: 1,
        customer: { displayName: 'Bu Rina' },
        brief: { roomKind: 'kitchen' as const },
        decisions: [],
        lessons: [],
        rollingSummary: 'ringkas',
      },
    };
    const pending = { envelope: { ...session.envelope, revision: 2 } };
    const contextSaved = { type: 'FROYEK_3D_MANAGER_EVENT' as const, nonce, requestId, dealId, event: { kind: 'context_saved' as const, dealMemory: pending.envelope, revision: 2 } };
    expect(session.envelope.revision).toBe(1);
    expect(applyContextSaveResult(session, { ...contextSaved, event: { kind: 'error', code: 'MANAGER_ERROR', message: 'failed' } })).toBe('error');
    expect(session.envelope.revision).toBe(1);
    expect(applyContextSaveResult(session, contextSaved)).toBe('saved');
    expect(session.envelope.revision).toBe(2);
  });

  it('exchanges handoff against the configured endpoint and removes the fragment first', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    const replaceState = vi.fn();
    vi.stubGlobal('window', { location: { href: 'https://3d.froyek.com/studio?bridge=1&nonce=render-nonce#handoff=opaque%20code', hash: '#handoff=opaque%20code', pathname: '/studio', search: '?bridge=1&nonce=render-nonce', origin: 'https://3d.froyek.com' }, history: { replaceState } });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ session: 'opaque-session', orgId: '00000000-0000-4000-8000-000000000010', dealId, revision: 1, envelope: { schemaVersion: 'DealMemoryEnvelopeV1', orgId: '00000000-0000-4000-8000-000000000010', dealId, sessionId: null, estimationId: null, projectId: null, revision: 1, customer: { displayName: 'Bu Rina' }, brief: { roomKind: 'kitchen' }, decisions: [], lessons: [], rollingSummary: 'ringkas' }, design: { schemaVersion: 'FroyekDesignV3', projectName: 'Dapur', units: [], customAssemblies: [] } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const session = await consumeHandoffFromHash();
    expect(replaceState).toHaveBeenCalledWith(null, '', '/studio?bridge=1');
    expect(fetchMock).toHaveBeenCalledWith('https://example.supabase.co/functions/v1/studio-handoff', expect.objectContaining({ body: JSON.stringify({ action: 'exchange', code: 'opaque code', targetOrigin: 'https://3d.froyek.com' }) }));
    expect(session?.session).toBe('opaque-session');
    expect(session?.renderNonce).toBe('render-nonce');
    expect(session?.design?.kind).toBe('froyek_design_v3');
    vi.unstubAllGlobals();
  });
  it('uses a strict origin allowlist', () => {
    expect(isStrictManagerOrigin('https://froyek.com')).toBe(true);
    expect(isStrictManagerOrigin('https://3d.froyek.com')).toBe(true);
    expect(isStrictManagerOrigin('https://monefyi-git-feat-studio3d.vercel.app')).toBe(true);
    expect(isStrictManagerOrigin('https://froyek-studio-preview.vercel.app')).toBe(true);
    expect(isStrictManagerOrigin('https://froyek-evil.vercel.app')).toBe(false);
    expect(isStrictManagerOrigin('https://monefyi-evil.vercel.app')).toBe(false);
  });

  it('checks source, nonce, deal, schema, and deduplicates request ids', async () => {
    const postMessage = vi.fn();
    const source = {};
    const bridge = createManagerBridge({ nonce, dealId, source, getRevision: () => 1, postMessage, onQuery: vi.fn() });
    const message = base({ kind: 'generate_design', utterance: 'buat dapur' });
    expect((await bridge.handleManagerMessage({ origin: 'https://froyek.com', source: {}, data: message })).accepted).toBe(false);
    expect((await bridge.handleManagerMessage({ origin: 'https://froyek.com', source, data: message })).accepted).toBe(true);
    expect((await bridge.handleManagerMessage({ origin: 'https://froyek.com', source, data: message })).reason).toBe('duplicate');
  });

  it('rejects apply in read only and stale revisions', async () => {
    const postMessage = vi.fn();
    const readOnly = createManagerBridge({ nonce, dealId, getRevision: () => 1, readOnly: true, postMessage });
    expect((await readOnly.handleManagerMessage({ origin: 'https://froyek.com', data: base({ kind: 'apply_design', design, baseRevision: 1 }) })).reason).toBe('read_only');
    const stale = createManagerBridge({ nonce, dealId, getRevision: () => 2, postMessage });
    expect((await stale.handleManagerMessage({ origin: 'https://froyek.com', data: { ...base({ kind: 'apply_design', design, baseRevision: 1 }), requestId: '00000000-0000-4000-8000-000000000004' } })).reason).toBe('conflict');
  });

  it('parses V3 design before handing it to the store', async () => {
    const onDesign = vi.fn();
    const bridge = createManagerBridge({ nonce, dealId, getRevision: () => 1, onDesign });
    const result = await bridge.handleManagerMessage({ origin: 'https://froyek.com', data: base({ kind: 'apply_design', design, baseRevision: 1 }) });
    expect(result.accepted).toBe(true);
    expect(onDesign).toHaveBeenCalledWith(expect.objectContaining({ schemaVersion: 'FroyekDesignV3' }), expect.anything());
  });

  it('emits context when deal memory exists and never invents price results', async () => {
    const postMessage = vi.fn();
    const memory = { schemaVersion: 'DealMemoryEnvelopeV1', orgId: '00000000-0000-4000-8000-000000000010', dealId, sessionId: null, estimationId: null, projectId: null, revision: 1, customer: { displayName: 'Bu Rina' }, brief: { roomKind: 'kitchen' }, decisions: [], lessons: [], rollingSummary: 'ringkas' } as const;
    const bridge = createManagerBridge({ nonce, dealId, getRevision: () => 1, getDealMemory: () => memory, postMessage });
    const contextResult = await bridge.handleManagerMessage({ origin: 'https://froyek.com', data: base({ kind: 'get_context' }) });
    expect(contextResult.accepted).toBe(true);
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ event: { kind: 'context', dealMemory: memory } }), 'https://froyek.com');

    postMessage.mockClear();
    const priceResult = await bridge.handleManagerMessage({ origin: 'https://froyek.com', data: { ...base({ kind: 'price_design', design }), requestId: '00000000-0000-4000-8000-000000000005' } });
    expect(priceResult.accepted).toBe(true);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('keeps Manager messages off the legacy HouseScene BroadcastChannel', () => {
    const broadcastPost = vi.fn();
    const close = vi.fn();
    vi.stubGlobal('window', {
      location: { origin: 'https://froyek.com' },
      parent: null,
      opener: null,
    });
    vi.stubGlobal('BroadcastChannel', vi.fn(() => ({ postMessage: broadcastPost, close })));
    try {
      postBridgeToHost({ type: 'FROYEK_3D_MANAGER_EVENT' }, { targetOrigin: 'https://froyek.com', postTarget: {} });
      expect(broadcastPost).not.toHaveBeenCalled();
      postBridgeToHost({ type: 'FROYEK_3D_SCENE_PATCH' }, { targetOrigin: 'https://froyek.com', postTarget: {} });
      expect(broadcastPost).toHaveBeenCalledWith({ type: 'FROYEK_3D_SCENE_PATCH' });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
