import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  hasKitchenCabinets,
  isHouseDomain,
  isInteriorDomain,
  isKitchenDomain,
  resolveProductionDomain,
  type ProductionDomainState,
} from '../src/production/productionGuard';

describe('penentuan domain produksi', () => {
  it('menetapkan proyek interior kosong sebagai interior', () => {
    const state = resolveProductionDomain({ designDomain: 'interior', houseScene: null, items: [] });
    expect(state).toEqual({ domain: 'interior' });
  });

  it('menetapkan proyek dengan kabinet bak cuci sebagai kitchen', () => {
    const state = resolveProductionDomain({ designDomain: 'interior', houseScene: null, items: [{ type: 'sink_base' }] });
    expect(state).toEqual({ domain: 'kitchen' });
  });

  it('mempertahankan furnitur generik sebagai interior', () => {
    const state = resolveProductionDomain({
      designDomain: 'interior', houseScene: null, items: [{ type: 'custom', config: { kindLabel: 'lemari_pakaian' } }],
    });
    expect(state).toEqual({ domain: 'interior' });
  });

  it.each(['kitchen_set_i', 'kitchen_set_l'])('mengenali preset dapur %s', (kindLabel) => {
    expect(hasKitchenCabinets([{ type: 'custom', config: { kindLabel } }])).toBe(true);
  });

  it('menetapkan proyek rumah baru tanpa denah dan tanpa kabinet sebagai house pending', () => {
    const state = resolveProductionDomain({ designDomain: 'architecture', houseScene: null, items: [] });
    expect(state).toEqual({ domain: 'house', scene: 'pending' });
  });

  it('tetap menetapkan house pending jika terdapat kabinet dapur sisa', () => {
    const state = resolveProductionDomain({ designDomain: 'architecture', houseScene: null, items: [{ type: 'sink_base' }] });
    expect(state).toEqual({ domain: 'house', scene: 'pending' });
  });

  it('menetapkan house ready setelah denah tersedia', () => {
    const state = resolveProductionDomain({ designDomain: 'architecture', houseScene: {}, items: [] });
    expect(state).toEqual({ domain: 'house', scene: 'ready' });
  });

  it.each<{ state: ProductionDomainState; flags: [boolean, boolean, boolean] }>([
    { state: { domain: 'house', scene: 'pending' }, flags: [true, false, false] },
    { state: { domain: 'house', scene: 'ready' }, flags: [true, false, false] },
    { state: { domain: 'kitchen' }, flags: [false, true, false] },
    { state: { domain: 'interior' }, flags: [false, false, true] },
  ])('mengenali hanya domain yang sesuai untuk $state', ({ state, flags }) => {
    expect([isHouseDomain(state), isKitchenDomain(state), isInteriorDomain(state)]).toEqual(flags);

    if (isHouseDomain(state)) expectTypeOf(state.scene).toEqualTypeOf<'ready' | 'pending'>();
    if (isKitchenDomain(state)) expectTypeOf(state.domain).toEqualTypeOf<'kitchen'>();
    if (isInteriorDomain(state)) expectTypeOf(state.domain).toEqualTypeOf<'interior'>();
  });
});
