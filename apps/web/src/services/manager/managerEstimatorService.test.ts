import { describe, expect, it, vi } from 'vitest';
import { createManagerEstimation, extractManagerBrief } from './managerEstimatorService';

describe('manager estimator service', () => {
  it('extracts dimensions, fixtures, tiers, and missing wizard fields', () => {
    const brief = extractManagerBrief('penawaran kitchen set bentuk L panjang 3 m, sisi kedua 1.8 m, dua susun dengan sink');
    expect(brief.intent).toBe('quick_quote');
    expect(brief.dimensions.widthM).toBe(3);
    expect(brief.dimensions.depthM).toBe(1.8);
    expect(brief.tier).toBe(2);
    expect(brief.fixtures).toContain('sink');
    expect(brief.fields).toEqual([]);
  });

  it('returns missing fields for an underspecified brief', () => {
    const brief = extractManagerBrief('buat estimasi kitchen set');
    expect(brief.fields).toEqual(expect.arrayContaining(['panjang', 'susun', 'fixture utama']));
  });

  it('creates an estimation and deal using only supplied priced items', async () => {
    const createEstimation = vi.fn(async (_org: string, _user: string, draft: any) => ({ id: 'est-1', ...draft }));
    const loadOrCreateDeal = vi.fn(async () => ({ envelope: { dealId: 'deal-1' }, demo: false }));
    const result = await createManagerEstimation({
      orgId: 'org-1', userId: 'user-1', brief: extractManagerBrief('kitchen set 3 meter sink'),
      client: {
        loadPricelistItems: async () => [{ id: 'pl-1', name: 'Sink Kitchen', product: 'Kitchen', category: 'material', unit: 'pcs', base_cost: 100, default_margin_pct: 20, selling_price: 120, is_active: true } as any],
        generateCode: async () => 'EST-001', createEstimation, loadOrCreateDeal: loadOrCreateDeal as any,
      },
    });
    expect(result.estimation.id).toBe('est-1');
    expect(result.dealId).toBe('deal-1');
    expect(createEstimation.mock.calls[0][2].items[0].selling_price_per_unit).toBeGreaterThan(0);
  });
});
