import { describe, expect, it } from 'vitest';
import { DEFAULT_LED, DEFAULT_MATERIALS, DEFAULT_SETTINGS } from '../src/lib/constants';
import { itemConfigSchema } from '../src/projectdoc/schema';
import { buildProduction } from '../src/production';
import { activeScenario } from '../src/production/hpp';
import { autoHppRows } from '../src/production/hpp2';
import { buildKitchenConcrete, DEFAULT_CONCRETE_CAST, kitchenConcreteCosts } from '../src/production/kitchenConcrete';
import type { Item } from '../src/types';

function unit(type: Item['type'] = 'sink_base'): Item {
  return {
    id: type, name: type, type, wallId: null, orderIndex: 0, rotationY: 0,
    position: { x: 0, y: 0, z: 0 }, dims: { w: 900, d: 600, h: 850 },
    materials: DEFAULT_MATERIALS, led: DEFAULT_LED, visible: true, locked: false, colorLabel: null, createdAt: '',
    config: { concrete_existing: { slabMm: 175, postMm: 100, postSides: ['left'], cast: { ...DEFAULT_CONCRETE_CAST } } },
  };
}

describe('meja cor beton', () => {
  it.each(['sink_base', 'cooktop_base'] as const)('mengurangi volume dan memotong tulangan pada bukaan %s', (type) => {
    const concrete = buildKitchenConcrete(unit(type))!;
    const hole = concrete.cutout!;
    expect(hole.w * hole.d).toBeGreaterThan(0);
    expect(concrete.slabM3).toBeCloseTo((900 * 600 - hole.w * hole.d) * 175 / 1e9);
    expect(concrete.partitionsM3).toBeCloseTo(100 * 600 * 675 / 1e9);
    expect(concrete.rebarKg).toBeGreaterThan(0);
    for (const { from, to } of concrete.rebar) {
      expect(Math.max(from.x, to.x) <= hole.x || Math.min(from.x, to.x) >= hole.x + hole.w
        || Math.max(from.z, to.z) <= hole.z || Math.min(from.z, to.z) >= hole.z + hole.d).toBe(true);
    }
  });

  it('menyimpan pilihan sekat/tulangan dan hanya membebankan pengecoran baru', () => {
    const cast = unit('base');
    const config = cast.config.concrete_existing!;
    config.cast = { rebarDiameterMm: 12, rebarSpacingMm: 100, showRebar: true };
    expect(itemConfigSchema.parse(cast.config).concrete_existing).toEqual(config);
    const existing = unit();
    delete existing.config.concrete_existing!.cast;
    const concrete = buildKitchenConcrete(cast)!;
    expect(concrete.rebar.every((bar) => bar.diameterMm === 12)).toBe(true);
    expect(kitchenConcreteCosts([existing]).every((line) => line.qty === 0)).toBe(true);
    const items = [cast, existing];
    const scenario = activeScenario(DEFAULT_SETTINGS);
    const bundle = buildProduction(items, DEFAULT_SETTINGS, scenario.method);
    const rows = autoHppRows(items, [], DEFAULT_SETTINGS, bundle, [], scenario);
    expect(rows.find((row) => row.name === 'Cor beton meja dapur')?.estVol).toBe(concrete.slabM3);
    expect(rows.find((row) => row.name === 'Besi tulangan meja dan sekat')?.estVol).toBeCloseTo(concrete.rebarKg, 2);
  });
});
