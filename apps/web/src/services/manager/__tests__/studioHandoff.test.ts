import { describe, expect, it } from 'vitest';
import {
  HANDOFF_INVALID,
  createHandoff,
  exchangeHandoff,
  loadSession,
  saveContext,
  mapCreateOwnerOrgError,
  assertWebCallerOrigin,
  isAllowedSaveCallerOrigin,
  sha256Hex,
  type HandoffRow,
  type HandoffStore,
} from '../../../../../../my-supabase-project/supabase/functions/_shared/studioHandoff';

const ids = {
  user: '00000000-0000-4000-8000-000000000001',
  org: '00000000-0000-4000-8000-000000000003',
  otherOrg: '00000000-0000-4000-8000-000000000004',
  deal: '00000000-0000-4000-8000-000000000005',
};
const origin = 'https://3d.froyek.com';
const origins = new Set([origin, 'https://3d.intero.id']);
const webOrigins = new Set(['https://froyek.com', 'https://app.froyek.com']);

function makeStore(): HandoffStore & { rows: Map<string, HandoffRow & { codeHash: string; sessionHash?: string }>; active: boolean; dealOrg: string; savedTargetOrigin?: string } {
  const rows = new Map<string, HandoffRow & { codeHash: string; sessionHash?: string }>();
  const context: { envelope: unknown; design: { schemaVersion: string }; revision: number } = {
    envelope: {
      schemaVersion: 'DealMemoryEnvelopeV1', orgId: ids.org, dealId: ids.deal, sessionId: null, estimationId: null, projectId: null,
      revision: 1, customer: { displayName: '' }, brief: { roomKind: 'other' }, decisions: [], lessons: [], rollingSummary: '',
    },
    design: { schemaVersion: 'design' },
    revision: 1,
  };
  return {
    rows,
    active: true,
    dealOrg: ids.org,
    async isActiveMember(userId, orgId) { return this.active && userId === ids.user && orgId === ids.org; },
    async isDealInOrg(dealId, orgId) { return dealId === ids.deal && orgId === this.dealOrg; },
    async insertHandoff(input) {
      this.rows.set(input.codeHash, { id: 'handoff', orgId: input.orgId, userId: input.userId, dealId: input.dealId, targetOrigin: input.targetOrigin, expiresAt: input.expiresAt, codeHash: input.codeHash });
    },
    async exchangeHandoff(input) {
      const row = [...this.rows.values()].find((candidate) => candidate.codeHash === input.codeHash && !candidate.sessionHash && candidate.targetOrigin === input.targetOrigin && Date.parse(candidate.expiresAt) > Date.parse(input.now));
      if (!row) return null;
      row.sessionHash = input.sessionHash;
      row.sessionExpiresAt = input.sessionExpiresAt;
      return row;
    },
    async getSession(sessionHash) { return [...this.rows.values()].find((row) => row.sessionHash === sessionHash) ?? null; },
    async getDealContext() { return context; },
    async saveContext(input) {
      this.savedTargetOrigin = input.targetOrigin;
      if (input.expectedRevision !== context.revision) return { row: null, currentRevision: context.revision };
      context.envelope = input.envelope;
      if (input.design !== undefined) context.design = input.design as { schemaVersion: string };
      context.revision += 1;
      return { row: { ...context } };
    },
  };
}

function clock() {
  let now = new Date('2026-12-23T01:00:00.000Z');
  return { clock: { now: () => now }, advance: (ms: number) => { now = new Date(now.getTime() + ms); } };
}

describe('UM-06 studio handoff defensive behavior', () => {
  it('maps create auth failures without exposing opaque credentials or server errors', () => {
    expect(mapCreateOwnerOrgError(new Error('UNAUTHORIZED'))).toEqual({ status: 401, message: 'Unauthorized' });
    expect(mapCreateOwnerOrgError(new Error('Invalid JWT'))).toEqual({ status: 401, message: 'Unauthorized' });
    expect(mapCreateOwnerOrgError(new Error('EMAIL_NOT_VERIFIED'))).toEqual({ status: 403, message: 'Email belum diverifikasi' });
    expect(mapCreateOwnerOrgError(new Error('INVALID_OPAQUE_CREDENTIAL'))).toEqual({ status: 401, message: 'Unauthorized' });
    expect(mapCreateOwnerOrgError(new Error('database connection includes bearer secret'))).toEqual({ status: 500, message: 'Internal server error' });
  });

  it('stores only a SHA-256 digest and accepts one exchange', async () => {
    const store = makeStore();
    const time = clock();
    const created = await createHandoff({ actorUserId: ids.user, orgId: ids.org, dealId: ids.deal, targetOrigin: origin, allowedOrigins: origins, store, clock: time.clock });
    expect([...store.rows.values()][0].codeHash).toBe(await sha256Hex(created.code));
    expect([...store.rows.values()][0].codeHash).not.toContain(created.code);
    const results = await Promise.allSettled([
       exchangeHandoff({ code: created.code, targetOrigin: origin, allowedOrigins: origins, store, clock: time.clock }),
       exchangeHandoff({ code: created.code, targetOrigin: origin, allowedOrigins: origins, store, clock: time.clock }),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    const exchanged = results.find((result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof exchangeHandoff>>> => result.status === 'fulfilled')!.value;
    expect(exchanged.session).not.toBe(created.code);
    await expect(exchangeHandoff({ code: created.code, targetOrigin: origin, allowedOrigins: origins, store, clock: time.clock })).rejects.toThrow(HANDOFF_INVALID);
  });

  it('rejects wrong origins, cross-org deals, and expired codes', async () => {
    const store = makeStore();
    const time = clock();
    await expect(createHandoff({ actorUserId: ids.user, orgId: ids.org, dealId: ids.deal, targetOrigin: 'https://froyek-evil.vercel.app', allowedOrigins: origins, store, clock: time.clock })).rejects.toThrow(HANDOFF_INVALID);
    await expect(createHandoff({ actorUserId: ids.user, orgId: ids.otherOrg, dealId: ids.deal, targetOrigin: origin, allowedOrigins: origins, store, clock: time.clock })).rejects.toThrow(HANDOFF_INVALID);
    const created = await createHandoff({ actorUserId: ids.user, orgId: ids.org, dealId: ids.deal, targetOrigin: origin, allowedOrigins: origins, store, clock: time.clock });
    time.advance(60_001);
    await expect(exchangeHandoff({ code: created.code, targetOrigin: origin, allowedOrigins: origins, store, clock: time.clock })).rejects.toThrow(HANDOFF_INVALID);
  });

  it('revokes an exchanged session when membership is removed', async () => {
    const store = makeStore();
    const time = clock();
    const created = await createHandoff({ actorUserId: ids.user, orgId: ids.org, dealId: ids.deal, targetOrigin: origin, allowedOrigins: origins, store, clock: time.clock });
    const exchanged = await exchangeHandoff({ code: created.code, targetOrigin: origin, allowedOrigins: origins, store, clock: time.clock });
    store.active = false;
    await expect(loadSession({ session: exchanged.session, targetOrigin: origin, allowedOrigins: origins, store, clock: time.clock })).rejects.toThrow(HANDOFF_INVALID);
  });

  it('loads deal context and saves it through an opaque session with CAS', async () => {
    const store = makeStore();
    const time = clock();
    const created = await createHandoff({ actorUserId: ids.user, orgId: ids.org, dealId: ids.deal, targetOrigin: origin, allowedOrigins: origins, store, clock: time.clock });
    const exchanged = await exchangeHandoff({ code: created.code, targetOrigin: origin, allowedOrigins: origins, store, clock: time.clock });
    const envelope = {
      schemaVersion: 'DealMemoryEnvelopeV1', orgId: ids.org, dealId: ids.deal, sessionId: null, estimationId: null, projectId: null,
      revision: 2, customer: { displayName: 'Bu Rina' }, brief: { roomKind: 'kitchen' }, decisions: [], lessons: [], rollingSummary: '',
    };
    assertWebCallerOrigin('https://froyek.com', webOrigins);
    const saved = await saveContext({ session: exchanged.session, targetOrigin: origin, allowedOrigins: origins, callerOrigin: 'https://froyek.com', allowedWebOrigins: webOrigins, envelope, expectedRevision: 1, store, clock: time.clock });
    expect(saved.revision).toBe(2);
    expect(store.savedTargetOrigin).toBe(origin);
    expect((saved.envelope as { orgId: string; dealId: string; revision: number }).orgId).toBe(ids.org);
    expect((saved.envelope as { orgId: string; dealId: string; revision: number }).dealId).toBe(ids.deal);
    expect((saved.envelope as { orgId: string; dealId: string; revision: number }).revision).toBe(2);
    expect(() => assertWebCallerOrigin('https://evil.example', webOrigins)).toThrow(HANDOFF_INVALID);
    await expect(saveContext({ session: exchanged.session, targetOrigin: origin, allowedOrigins: origins, envelope: { ...envelope, revision: 2 }, expectedRevision: 1, store, clock: time.clock })).rejects.toMatchObject({ message: 'REVISION_CONFLICT', currentRevision: 2 });
  });

  it('accepts each allowlisted Studio origin and rejects a session origin mismatch on save', async () => {
    for (const studioOrigin of origins) {
      const store = makeStore();
      const time = clock();
      const created = await createHandoff({ actorUserId: ids.user, orgId: ids.org, dealId: ids.deal, targetOrigin: studioOrigin, allowedOrigins: origins, store, clock: time.clock });
      const exchanged = await exchangeHandoff({ code: created.code, targetOrigin: studioOrigin, allowedOrigins: origins, store, clock: time.clock });
      const envelope = {
        schemaVersion: 'DealMemoryEnvelopeV1', orgId: ids.org, dealId: ids.deal, sessionId: null, estimationId: null, projectId: null,
        revision: 2, customer: { displayName: '' }, brief: { roomKind: 'other' }, decisions: [], lessons: [], rollingSummary: '',
      };
      await expect(saveContext({ session: exchanged.session, targetOrigin: studioOrigin, allowedOrigins: origins, envelope, expectedRevision: 1, store, clock: time.clock })).resolves.toMatchObject({ revision: 2 });
      expect(store.savedTargetOrigin).toBe(studioOrigin);
      const mismatchedOrigin = studioOrigin === origin ? 'https://3d.intero.id' : origin;
      await expect(saveContext({ session: exchanged.session, targetOrigin: mismatchedOrigin, allowedOrigins: origins, envelope: { ...envelope, revision: 2 }, expectedRevision: 2, store, clock: time.clock })).rejects.toThrow(HANDOFF_INVALID);
    }
  });

  it('allows web callers or the exact allowlisted Studio caller only', () => {
    expect(isAllowedSaveCallerOrigin('https://froyek.com', origin, origins, webOrigins)).toBe(true);
    expect(isAllowedSaveCallerOrigin(origin, origin, origins, webOrigins)).toBe(true);
    expect(isAllowedSaveCallerOrigin('https://3d.intero.id', origin, origins, webOrigins)).toBe(false);
    expect(isAllowedSaveCallerOrigin('https://evil.example', origin, origins, webOrigins)).toBe(false);
    expect(isAllowedSaveCallerOrigin(null, origin, origins, webOrigins)).toBe(false);
  });
});
