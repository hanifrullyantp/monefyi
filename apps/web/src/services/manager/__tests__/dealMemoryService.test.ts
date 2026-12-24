import { describe, expect, it, vi } from 'vitest';
import { loadOrCreateDeal, saveDeal, createStudioHandoff } from '../dealMemoryService';
import type { DealMemoryEnvelope } from '../managerContract';

const orgId = '00000000-0000-4000-8000-000000000001';
const dealId = '00000000-0000-4000-8000-000000000002';
const envelope: DealMemoryEnvelope = {
  schemaVersion: 'DealMemoryEnvelopeV1', orgId, dealId, sessionId: null, estimationId: null, projectId: null, revision: 1,
  customer: { displayName: '' }, brief: { roomKind: 'other' }, decisions: [], lessons: [], rollingSummary: '',
};

function client(data: unknown = null) {
  const queries: Array<{ table: string; calls: string[] }> = [];
  const make = (table: string): any => {
    const entry = { table, calls: [] as string[] };
    queries.push(entry);
    const q: any = {
      select: () => { entry.calls.push('select'); return q; },
      eq: (column: string, value: unknown) => { entry.calls.push(`eq:${column}:${String(value)}`); return q; },
      insert: () => { entry.calls.push('insert'); return q; },
      update: () => { entry.calls.push('update'); return q; },
      maybeSingle: async () => ({ data, error: null }),
    };
    return q;
  };
  return { queries, from: make, functions: { invoke: vi.fn(async () => ({ data: { code: 'opaque-code' }, error: null })) } } as any;
}

describe('UM-09 deal memory service', () => {
  it('guards every deal query with org_id and performs CAS', async () => {
    const db = client({ envelope, revision: 1 });
    await loadOrCreateDeal(orgId, null, { client: db });
    expect(db.queries[0].calls).toContain(`eq:org_id:${orgId}`);

    const casDb = client({ envelope: { ...envelope, revision: 2 }, revision: 2 });
    const saved = await saveDeal(orgId, dealId, envelope, 1, { client: casDb });
    expect(saved.ok).toBe(true);
    expect(casDb.queries[0].calls).toContain(`eq:org_id:${orgId}`);
    expect(casDb.queries[0].calls).toContain('eq:revision:1');
  });

  it('returns conflict without overwriting when CAS finds no row', async () => {
    const db = client(null);
    const result = await saveDeal(orgId, dealId, envelope, 1, { client: db });
    expect(result).toEqual({ ok: false, conflict: true });
    expect(db.queries[0].calls).toContain(`eq:org_id:${orgId}`);
  });

  it('does not call Supabase in demo mode', async () => {
    const db = client();
    const handoff = await createStudioHandoff('demo-org-embed', 'demo-deal', { client: db });
    const loaded = await loadOrCreateDeal('demo-org-embed', null, { client: db });
    expect(handoff).toEqual({ demo: true, code: null, targetOrigin: null });
    expect(loaded.demo).toBe(true);
    expect(db.queries).toHaveLength(0);
    expect(db.functions.invoke).not.toHaveBeenCalled();
  });

  it('invokes handoff through the Edge Function body without putting credentials in a URL', async () => {
    const db = client();
    const result = await createStudioHandoff(orgId, dealId, { client: db });
    expect(result).toEqual({ code: 'opaque-code', targetOrigin: 'https://3d.froyek.com' });
    expect(db.functions.invoke).toHaveBeenCalledWith('studio-handoff', {
      body: { action: 'create', orgId, dealId, targetOrigin: 'https://3d.froyek.com' },
    });
  });
});
