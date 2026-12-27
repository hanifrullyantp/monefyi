import { describe, expect, it } from 'vitest';
import { DEFAULT_LED, DEFAULT_MATERIALS, DEFAULT_SETTINGS } from '../src/lib/constants';
import { briefToWizardInput, DEFAULT_ROOM_BRIEF } from '../src/ai/room-brief';
import { generateLayout } from '../src/engine/layout-generator';
import { buildProduction } from '../src/production';
import { planPartCuts } from '../src/production/cutlist';
import { genCorner } from '../src/generators/corner';
import { MatCache } from '../src/generators/common';
import { parseModelPreset } from '../src/lib/designPreset';
import { commitNumberText } from '../src/lib/utils';
import type { Item } from '../src/types';
import type { NewItemInput } from '../src/store';

function asItem(input: NewItemInput, index: number): Item {
  return {
    id: input.id ?? `item-${index}`, name: input.name ?? input.type, type: input.type,
    wallId: input.wallId ?? null, orderIndex: input.orderIndex ?? index,
    position: input.position ?? { x: 0, y: 0, z: 0 }, rotationY: input.rotationY ?? 0,
    dims: input.dims, materials: { ...DEFAULT_MATERIALS, ...input.materials }, config: { ...input.config },
    led: { ...DEFAULT_LED, ...input.led }, visible: true, locked: false, colorLabel: null, createdAt: '',
  };
}

describe('Fase 4 Studio 3D', () => {
  it('commitNumberText mempertahankan nilai saat kosong dan melakukan clamp', () => {
    expect(commitNumberText('', 175, 150, 200)).toBe(175);
    expect(commitNumberText('999', 175, 150, 200)).toBe(200);
    expect(commitNumberText('40', 175, 50, 250)).toBe(50);
  });

  it('generateLayout L memisahkan sink dan kompor serta menaruh kulkas di ujung', () => {
    const input = briefToWizardInput({ ...DEFAULT_ROOM_BRIEF, shape: 'L', lengthsCm: { left: 240, back: 360, right: 240, front: 360 } });
    input.sink.wallId = 'back';
    input.cooktop.wallId = 'back';
    input.fridge.wallId = 'back';
    const layout = generateLayout(input, DEFAULT_SETTINGS);
    const sink = layout.items.find((item) => item.type === 'sink_base');
    const cooktop = layout.items.find((item) => item.type === 'cooktop_base');
    const fridge = layout.items.find((item) => item.type === 'fridge');
    expect(sink?.wallId).not.toBe(cooktop?.wallId);
    expect(fridge?.wallId).toBeTruthy();
    expect(fridge?.orderIndex).toBeGreaterThan(Math.max(...layout.items.filter((item) => item.wallId === fridge?.wallId && item.type !== 'wall' && item.type !== 'corner_wall').map((item) => item.orderIndex ?? 0)) - 1);
  });

  it('parseModelPreset menerima preset valid dan menolak warna invalid', () => {
    const preset = parseModelPreset({ name: 'Japandi', desc: '', doorMaterial: 'HPL', doorColor: '#B98B5A', bodyFollowsDoor: false, bodyColor: '#F3EBDD', countertop: 'solid_surface', handleType: 'push', handleColor: '#1A1A1A', led: true, arrangement: 'balanced' });
    expect(preset.name).toBe('Japandi');
    expect(() => parseModelPreset({ ...preset, doorColor: 'brown' })).toThrow();
  });

  it('memproduksi panel sisip di dalam bukaan beton tanpa batang hollow', () => {
    const input = briefToWizardInput(DEFAULT_ROOM_BRIEF);
    input.concreteExisting = { slabMm: 175, postMm: 100, postSides: ['right'] };
    const layout = generateLayout(input, DEFAULT_SETTINGS);
    const items = layout.items.map(asItem);
    const concrete = items.find((item) => item.config.concrete_existing);
    expect(concrete).toBeDefined();
    const production = buildProduction(items, DEFAULT_SETTINGS, 'rangka_acp');
    expect(production.concreteExistingIds).toContain(concrete!.id);
    expect(production.concreteExisting?.[0]).toMatchObject({ itemId: concrete!.id, postSides: ['right'], postMm: 100 });
    expect(production.concreteExisting?.[0].posts).toHaveLength(1);
    expect(production.concreteExisting?.[0].posts[0].xMm).toBeGreaterThan(0);
    expect(production.items.find((item) => item.itemId === concrete!.id)).toMatchObject({ segments: [], concrete_existing: true });
    expect(production.items.find((item) => item.itemId === concrete!.id)?.panels.length).toBeGreaterThan(0);
    const panelCenterX = production.parts?.find((part) => part.unitId === concrete!.id && part.kind === 'panel')?.box.cx;
    expect(panelCenterX).toBeDefined();
    const posts = production.concreteExisting?.[0].posts ?? [];
    const postStart = posts[0].xMm - posts[0].widthMm / 2;
    for (const part of production.parts?.filter((part) => part.unitId === concrete!.id) ?? []) {
      expect(part.box.cx + part.box.sx / 2).toBeLessThanOrEqual(postStart);
    }
    expect(production.parts?.filter((part) => part.unitId === concrete!.id && part.kind === 'bar')).toHaveLength(0);
  });

  it('menjaga material dan jenis panel laci sisip pada daftar potong', () => {
    const item = asItem({ type: 'drawer_base', dims: { w: 600, h: 850, d: 600 }, config: { concrete_existing: { slabMm: 175, postMm: 100, postSides: ['left'] } } }, 0);
    const result = buildProduction([item], DEFAULT_SETTINGS, 'rangka_acp');
    expect(result.panels).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'drawer', material: 'ply18' }),
      expect.objectContaining({ kind: 'drawerbox', material: 'ply15' }),
      expect.objectContaining({ kind: 'drawerbox', material: 'hdf5' }),
    ]));
    expect(result.panels.find((panel) => panel.kind === 'drawer')?.box?.cx).toBe(50);
    expect(planPartCuts(result.parts ?? [])).toEqual([]);
  });

  it('menyamakan bukaan corner, posisi sekat, dan ukuran potong dengan model', () => {
    const item = asItem({ type: 'corner_base', dims: { w: 950, h: 850, d: 900 }, materials: { doorMaterial: 'ACP' }, config: { concrete_existing: { slabMm: 175, postMm: 100, postSides: ['left'] } } }, 0);
    const { group } = genCorner(item, { cache: new MatCache(), settings: DEFAULT_SETTINGS, items: [item], walls: [] });
    const doorWidths: number[] = [];
    group.traverse((object) => {
      if (object.userData.isDoor && 'geometry' in object) {
        const geometry = object.geometry as import('three').BufferGeometry;
        geometry.computeBoundingBox();
        const bounds = geometry.boundingBox!;
        doorWidths.push(bounds.max.x - bounds.min.x);
      }
    });
    const result = buildProduction([item], DEFAULT_SETTINGS, 'rangka_acp');
    expect(doorWidths).toEqual([346, 196]);
    expect(result.panels.map((panel) => panel.w)).toEqual(doorWidths);
    expect(result.concreteExisting?.[0]).toMatchObject({ openingWidthMm: 350, returnOpeningWidthMm: 200, posts: [{ side: 'left', zMm: 400, depthMm: 100 }] });
  });

  it('tidak menghasilkan panel pintu corner dengan dimensi nol atau negatif', () => {
    const item = asItem({ type: 'corner_base', dims: { w: 610, h: 190, d: 610 }, config: { concrete_existing: { slabMm: 175, postMm: 100, postSides: ['left', 'right'] } } }, 0);
    const panels = buildProduction([item], DEFAULT_SETTINGS, 'papan_hpl').panels.filter((panel) => panel.kind === 'door');
    expect(panels.every((panel) => panel.w > 0 && panel.h > 0)).toBe(true);
  });

  it('mencerminkan koordinat post concreteExisting untuk corner berorientasi terbalik', () => {
    const base = asItem({ type: 'corner_base', dims: { w: 950, h: 850, d: 900 }, config: { concrete_existing: { slabMm: 175, postMm: 100, postSides: ['left'] } } }, 0);
    const mirrored = { ...base, rotationY: 180 };
    const originalPosts = buildProduction([base], DEFAULT_SETTINGS, 'papan_hpl').concreteExisting?.[0].posts ?? [];
    const mirroredPosts = buildProduction([mirrored], DEFAULT_SETTINGS, 'papan_hpl').concreteExisting?.[0].posts ?? [];
    expect(mirroredPosts).toEqual(originalPosts.map((post) => ({ ...post, side: post.side === 'left' ? 'right' : 'left', xMm: -post.xMm, zMm: -post.zMm })));
  });
});
