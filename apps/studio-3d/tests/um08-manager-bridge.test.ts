import { describe, expect, it, vi } from 'vitest';
import { createManagerBridge, isStrictManagerOrigin } from '../src/architecture/managerBridge';
import { postBridgeToHost } from '../src/architecture/bridgeRuntime';

const dealId = '00000000-0000-4000-8000-000000000002';
const requestId = '00000000-0000-4000-8000-000000000003';
const nonce = '0123456789abcdef';
const design = { schemaVersion: 'FroyekDesignV3', projectName: 'Dapur', units: [], customAssemblies: [] };

function base(query: unknown) {
  return { type: 'FROYEK_3D_MANAGER_QUERY', nonce, requestId, dealId, query };
}

describe('UM-08 manager bridge', () => {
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
