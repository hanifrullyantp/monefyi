import { describe, expect, it } from 'vitest';
import { compileFroyekFurnitureToProjectData, isFroyekFurnitureCandidate } from '../src/mcp/froyekFurnitureCompiler';
import { compileFroyekDesignV3, parseFroyekDesignV3, resolveCells, type FroyekDesignV3 } from '../src/design/froyekDesignV3';
import { createEmptyProjectDoc } from '../src/projectdoc/schema';
import { runAiGateway, modelsFromEnv } from '../src/ai/gateway';

const cell = (id: string, size: { mm: number } | { fr: number }) => ({ id, size, front: 'none' as const, content: 'empty' as const });
const design: FroyekDesignV3 = {
  schemaVersion: 'FroyekDesignV3', projectName: 'Uji V3',
  units: [{ id: 'u1', label: 'Base', category: 'base', positionMm: { x: 0, y: 0, z: 0 }, rotationDeg: 0, dimsMm: { w: 1000, h: 850, d: 600 }, boardMm: 18, split: 'columns', cells: [cell('a', { fr: 1 }), cell('b', { fr: 2 })], materials: { backsplash: '#eeeeee' } }],
  customAssemblies: [], settings: { backsplashHeightMm: 600, countertopThicknessMm: 20 },
};

describe('UM-07 FroyekDesignV3', () => {
  it('resolves mm and fr exactly, including the final rounding remainder', () => {
    const resolved = resolveCells([cell('a', { mm: 200 }), cell('b', { fr: 1 }), cell('c', { fr: 1 })], 1000, 18);
    expect(resolved.map((c) => c.resolvedMm)).toEqual([200, 382, 382]);
    expect(resolved.reduce((sum, c) => sum + c.resolvedMm, 0) + 2 * 18).toBe(1000);
  });

  it('rejects unsafe depth, duplicate IDs, non-finite values, and over-sized cells with paths', () => {
    const invalid = structuredClone(design) as unknown as Record<string, unknown>;
    (invalid.units as Record<string, unknown>[])[0].positionMm = { x: Number.NaN, y: 0, z: 0 };
    (invalid.units as Record<string, unknown>[])[0].cells = [cell('x', { mm: 13_000 }), { ...cell('x', { mm: 10 }), cells: [{ ...cell('d1', { mm: 10 }), cells: [{ ...cell('d2', { mm: 10 }), cells: [{ ...cell('d3', { mm: 10 }), cells: [{ ...cell('d4', { mm: 10 }), cells: [{ ...cell('d5', { mm: 10 }), cells: [{ ...cell('d6', { mm: 10 }), cells: [{ ...cell('d7', { mm: 10 }) }] }] }] }] }] }] }] }];
    const result = parseFroyekDesignV3(invalid);
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.errors.some((e) => e.includes('positionMm.x'))).toBe(true);
    expect(result.errors.some((e) => e.includes('cells') && e.includes('kedalaman'))).toBe(true);
    expect(result.errors.some((e) => e.includes('ID duplikat'))).toBe(true);
  });

  it('rejects unchecked enums, settings, tags, materials, parts, and bounds before descending', () => {
    const invalid = structuredClone(design) as unknown as Record<string, unknown>;
    const unit = (invalid.units as Record<string, unknown>[])[0];
    unit.category = 'surprise'; unit.materials = { carcass: '#fff', unknown: '#000' }; unit.cells = Array.from({ length: 401 }, (_, i) => cell(`c${i}`, { mm: 1 }));
    invalid.settings = { countertopThicknessMm: 20, secret: true };
    invalid.customAssemblies = [{ id: 'a', label: 'A', originMm: { x: 0, y: 0, z: 0 }, parts: [{ kind: 'octagon', sizeMm: { w: 1, h: 1, d: 1 }, offsetMm: { x: 0, y: 0, z: 0 }, color: '#fff' }], pricingTags: [{ tag: 4, unit: 'watts', qty: '2' }] }];
    const result = parseFroyekDesignV3(invalid);
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.errors.some((e) => e.includes('category') && e.includes('tidak dikenal'))).toBe(true);
    expect(result.errors.some((e) => e.includes('total sel melebihi 400'))).toBe(true);
    expect(result.errors.some((e) => e.includes('settings.secret'))).toBe(true);
    expect(result.errors.some((e) => e.includes('materials.unknown'))).toBe(true);
    expect(result.errors.some((e) => e.includes('parts.0.kind'))).toBe(true);
    expect(result.errors.some((e) => e.includes('pricingTags.0'))).toBe(true);
  });

  it('validates nested geometry and emits recursive preview shapes with child dimensions', () => {
    const nested = structuredClone(design) as FroyekDesignV3;
    nested.units[0].cells = [{ id: 'outer', size: { mm: 1000 }, split: 'rows', cells: [cell('top', { fr: 1 }), cell('bottom', { fr: 1 })] }];
    const project = compileFroyekDesignV3(nested);
    const shapes = project.cabinets[0].config.customShapes ?? [];
    expect(shapes.map((shape) => [shape.w, shape.h, shape.x, shape.y])).toEqual([[1000, 416, 0, -217], [1000, 416, 0, 217]]);
  });

  it('rejects zero and underfilled layouts while allowing explicit noCells', () => {
    const underfilled = structuredClone(design) as FroyekDesignV3;
    underfilled.units[0].cells = [cell('a', { mm: 200 })];
    expect(() => compileFroyekDesignV3(underfilled)).toThrow(/fixed harus memenuhi/);
    const empty = structuredClone(design) as FroyekDesignV3;
    empty.units[0].cells = []; empty.units[0].noCells = true;
    expect(parseFroyekDesignV3(empty).success).toBe(true);
  });

  it('compiles deterministically, sets explicit backsplash wall gap, and records limitations', () => {
    const first = compileFroyekDesignV3(design);
    const second = compileFroyekDesignV3(design);
    expect(first).toEqual(second);
    expect(first.settings.wallGap).toBe(620);
    expect(first.settings.countertop.backsplashAuto).toBe(false);
    expect(first.notices?.some((notice) => notice.severity === 'limitation')).toBe(true);
    expect(first.cabinets[0].config.customShapes).toHaveLength(2);
  });

  it('keeps V1/V2 candidate support and applies explicit legacy backsplash height', () => {
    const legacy = { schemaVersion: 'FroyekFurnitureV2', units: [{ id: 'u', kind: 'kitchen_base', lengthM: 1, heightM: 0.85, depthM: 0.6 }], room: { backsplash: { heightM: 0.7 } } };
    expect(isFroyekFurnitureCandidate(legacy)).toBe(true);
    const project = compileFroyekFurnitureToProjectData(legacy);
    expect(project.settings.wallGap).toBe(720);
    expect(project.settings.countertop.backsplashAuto).toBe(false);
  });

  it('does not synthesize a design after two invalid model responses', async () => {
    let calls = 0;
    const result = await runAiGateway('buat desain dapur baru', createEmptyProjectDoc(), [], {
      apiKey: 'server-key', models: modelsFromEnv({}), fetchImpl: async () => { calls += 1; return new Response(JSON.stringify({ choices: [{ message: { content: '{"message":"gagal","design":{}}' } }] }), { status: 200 }); },
    });
    expect(calls).toBe(2);
    expect(result.design).toBeUndefined();
    expect(result.preview.violations.length).toBeGreaterThan(0);
    expect(result.message).toContain('gagal divalidasi');
  });
});
