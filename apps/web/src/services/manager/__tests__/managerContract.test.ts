import { describe, expect, it } from 'vitest';
import {
  dealMemoryEnvelopeSchema,
  managerEventSchema,
  managerQuerySchema,
  mergeDecisions,
} from '../managerContract';

const ids = {
  orgId: '00000000-0000-4000-8000-000000000001',
  dealId: '00000000-0000-4000-8000-000000000002',
  requestId: '00000000-0000-4000-8000-000000000003',
};

const validEnvelope = {
  schemaVersion: 'DealMemoryEnvelopeV1' as const,
  orgId: ids.orgId,
  dealId: ids.dealId,
  sessionId: null,
  estimationId: null,
  projectId: null,
  revision: 1,
  customer: { displayName: 'Bu Rina' },
  brief: { roomKind: 'kitchen' as const, dimsMm: { w: 3000, d: 600, h: 2400 }, style: 'minimalis', budgetRp: 45_000_000 },
  decisions: [{ key: 'countertop', value: 'granit putih', source: 'user' as const, at: '2026-12-23T01:00:00.000Z' }],
  lessons: ['Konfirmasi ukuran sebelum membuat penawaran.'],
  rollingSummary: 'Klien memilih dapur minimalis dengan countertop granit putih.',
};

const validBase = { nonce: '0123456789abcdef', requestId: ids.requestId, dealId: ids.dealId };

describe('UM-05 manager contract', () => {
  it('accepts the shared valid envelope and manager messages', () => {
    expect(dealMemoryEnvelopeSchema.safeParse(validEnvelope).success).toBe(true);
    expect(managerQuerySchema.safeParse({ type: 'FROYEK_3D_MANAGER_QUERY', ...validBase, query: { kind: 'price_design', design: { schemaVersion: 'future' } } }).success).toBe(true);
    expect(managerEventSchema.safeParse({ type: 'FROYEK_3D_MANAGER_EVENT', ...validBase, event: { kind: 'design_preview', design: { schemaVersion: 'future' }, message: 'Pratinjau siap.' } }).success).toBe(true);
  });

  it('rejects phone fields, short nonces, and missing required design payloads', () => {
    expect(dealMemoryEnvelopeSchema.safeParse({ ...validEnvelope, customer: { displayName: 'Bu Rina', phone: '08123456789' } }).success).toBe(false);
    expect(managerQuerySchema.safeParse({ type: 'FROYEK_3D_MANAGER_QUERY', ...validBase, nonce: 'short', query: { kind: 'get_context' } }).success).toBe(false);
    expect(managerQuerySchema.safeParse({ type: 'FROYEK_3D_MANAGER_QUERY', ...validBase, query: { kind: 'price_design' } }).success).toBe(false);
  });

  it('merges by newest date, protects user decisions, and does not mutate inputs', () => {
    const prev = [{ key: 'style', value: 'minimalis', source: 'user' as const, at: '2026-12-23T01:00:00.000Z' }];
    const next = [
      { key: 'style', value: 'industrial', source: 'manager_ai' as const, at: '2026-12-23T02:00:00.000Z' },
      { key: 'budget', value: '50000000', source: 'studio' as const, at: '2026-12-23T03:00:00.000Z' },
    ];
    const prevSnapshot = structuredClone(prev);
    const nextSnapshot = structuredClone(next);
    expect(mergeDecisions(prev, next)).toEqual([
      prev[0],
      next[1],
    ]);
    expect(prev).toEqual(prevSnapshot);
    expect(next).toEqual(nextSnapshot);
    expect(mergeDecisions(next, [{ ...prev[0], at: '2026-12-23T00:00:00.000Z' }])[0]).toEqual({ ...prev[0], at: '2026-12-23T00:00:00.000Z' });
  });
});
