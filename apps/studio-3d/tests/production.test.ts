import { describe, expect, it } from 'vitest';
import { PROJECTDOC_V1_FLAG } from '../src/projectdoc/flag';
import { DEFAULT_LED, DEFAULT_MATERIALS, DEFAULT_SETTINGS } from '../src/lib/constants';
import { briefToWizardInput, DEFAULT_ROOM_BRIEF } from '../src/ai/room-brief';
import { generateLayout } from '../src/engine/layout-generator';
import { buildProduction } from '../src/production';
import { nestPanels } from '../src/production/nesting';
import { autoHppRows } from '../src/production/hpp2';
import { panelLabelRows } from '../src/production/labels';
import { resizeSharedDivider } from '../src/lib/cabinetLayout';
import { planPartCuts } from '../src/production/cutlist';
import { useStore, type NewItemInput } from '../src/store';
import { makeRoomWalls } from '../src/engine/walls';
import { OrthographicCamera } from 'three';
import { SceneController } from '../src/three/SceneController';
import type { Item, Panel, Scenario } from '../src/types';
import { genCorner } from '../src/generators/corner';
import { MatCache } from '../src/generators/common';
import { buildItem } from '../src/generators';
import { wallHeightOf } from '../src/lib/cabinetLayout';
import { wizardApplianceRange } from '../src/components/editor/Wizard';
import * as THREE from 'three';

function asItem(n: NewItemInput, i: number): Item {
  return {
    id: n.id ?? `cab-${i}`, name: n.name ?? n.type, type: n.type, wallId: n.wallId ?? null, orderIndex: n.orderIndex ?? i,
    position: n.position ?? { x: 0, y: 0, z: 0 }, rotationY: n.rotationY ?? 0, dims: n.dims,
    materials: { ...DEFAULT_MATERIALS, ...n.materials }, config: { ...n.config }, led: { ...DEFAULT_LED, ...n.led },
    visible: true, locked: false, colorLabel: null, createdAt: '',
  };
}

function piece(w: number, h: number): Panel {
  return {
    id: `p-${w}x${h}`, code: 'SL', itemId: 'i', itemTag: 'BC01', itemName: 'Base', label: 'Side', kind: 'side',
    w, h, t: 18, material: 'ply18', qty: 1, grain: 'none', hplFaces: 0, edges: { t: false, b: false, l: false, r: false },
  };
}

const papan: Scenario = { id: 'p', name: 'Papan', method: 'papan_hpl', margin: 30, ppnOn: true, slots: {} };
const rangka: Scenario = { ...papan, id: 'r', name: 'Rangka', method: 'rangka_acp' };

describe('produksi', () => {
  const layout = generateLayout(briefToWizardInput({ ...DEFAULT_ROOM_BRIEF, island: true }), DEFAULT_SETTINGS);
  const items = layout.items.map(asItem);
  const settings = DEFAULT_SETTINGS;

  it('luas terpakai ditambah sisa sama dengan luas lembar', () => {
    const nest = nestPanels('ply18', [piece(400, 700), piece(600, 800)]);
    const offcut = nest.sheets.reduce((sum, sheet) => sum + sheet.offcutMm2, 0);
    expect(nest.usedArea + offcut).toBe(nest.sheets.length * nest.sheetW * nest.sheetH);
    expect(nest.sheets[0].placements[0].x).toBeGreaterThanOrEqual(10);
    expect(nest.unplaced).toHaveLength(0);
  });

  it('resize divider mempertahankan total lebar dan batas minimum 250 mm', () => {
    const a = asItem({ id: 'divider-a', type: 'base', wallId: 'back', dims: { w: 600, h: 850, d: 600 } }, 0);
    const b = asItem({ id: 'divider-b', type: 'base', wallId: 'back', dims: { w: 400, h: 850, d: 600 } }, 1);
    const widened = resizeSharedDivider([a, b], a.id, b.id, 200);
    expect(widened.appliedDelta).toBe(150);
    expect(widened.items[0].dims.w + widened.items[1].dims.w).toBe(1000);
    expect(widened.items[1].dims.w).toBe(250);
    const reversed = resizeSharedDivider(widened.items, a.id, b.id, -1000);
    expect(reversed.items[0].dims.w).toBe(250);
    expect(reversed.items[1].dims.w).toBe(750);
    expect(reversed.items[0].dims.w + reversed.items[1].dims.w).toBe(1000);
  });

  it('preset gaya mempertahankan tinggi global 600 mm dan kedalaman wall 300 mm', () => {
    const settings = { ...DEFAULT_SETTINGS, globalCabinetHeight: 2050, wallDepth: 300 };
    const input = { ...briefToWizardInput(DEFAULT_ROOM_BRIEF), style: 'modern' };
    const generated = generateLayout(input, settings);
    const wall = generated.items.find((item) => item.type === 'wall');
    const hood = generated.items.find((item) => item.type === 'hood');
    expect(wallHeightOf(settings)).toBe(600);
    expect(settings.globalCabinetHeight).toBe(2050);
    expect(settings.baseHeight).toBe(850);
    expect(settings.wallGap).toBe(600);
    expect(wall?.dims.d).toBe(300);
    expect(hood?.dims.d).toBe(300);
    expect(generated.countertop).toBe(input.material.countertop);
  });

  it('divider depan dapat mengubah pasangan wall-hood dan base-cooktop_base', () => {
    const wall = asItem({ id: 'wall', type: 'wall', wallId: 'back', dims: { w: 500, h: 600, d: 300 } }, 0);
    const hood = asItem({ id: 'hood', type: 'hood', wallId: 'back', dims: { w: 500, h: 600, d: 300 } }, 1);
    const base = asItem({ id: 'base', type: 'base', wallId: 'back', dims: { w: 500, h: 850, d: 600 } }, 0);
    const cooktop = asItem({ id: 'cooktop', type: 'cooktop_base', wallId: 'back', dims: { w: 500, h: 850, d: 600 } }, 1);
    expect(resizeSharedDivider([wall, hood], wall.id, hood.id, 50).appliedDelta).toBe(50);
    expect(resizeSharedDivider([wall, hood], wall.id, hood.id, -50).appliedDelta).toBe(-50);
    expect(resizeSharedDivider([base, cooktop], base.id, cooktop.id, 50).appliedDelta).toBe(50);
    const wallPair = [
      { ...wall, dims: { ...wall.dims, w: 600 } },
      { ...hood, dims: { ...hood.dims, w: 400 } },
    ];
    const basePair = [
      { ...base, dims: { ...base.dims, w: 600 } },
      { ...cooktop, dims: { ...cooktop.dims, w: 400 } },
    ];
    expect(resizeSharedDivider(wallPair, wall.id, hood.id, 50).appliedDelta).toBe(50);
    expect(resizeSharedDivider(basePair, base.id, cooktop.id, 50).appliedDelta).toBe(50);
  });

  it('warna pintu corner_wall mengikuti perubahan doorColor', () => {
    const item = asItem({ id: 'corner-wall', type: 'corner_wall', wallId: 'back', dims: { w: 900, h: 600, d: 300 }, materials: { doorColor: '#123456' } }, 0);
    const built = genCorner(item, { cache: new MatCache(), settings: DEFAULT_SETTINGS, items: [item], walls: [] });
    const colors: number[] = [];
    built.group.traverse((object) => {
      if (object instanceof THREE.Mesh && object.userData.isDoor) colors.push((object.material as THREE.MeshStandardMaterial).color.getHex());
    });
    expect(colors.length).toBeGreaterThan(0);
    expect(colors).toContain(0x123456);
  });

  it('ID daun generator stabil dan unik untuk setiap item animasi', () => {
    const item = asItem({ id: 'cabinet-stable', type: 'base', wallId: 'back', dims: { w: 900, h: 850, d: 600 }, config: { doorCount: 2 } }, 0);
    const build = () => buildItem(item, { cache: new MatCache(), settings: DEFAULT_SETTINGS, items: [item], walls: [] });
    const firstIds = build().animatables.map((animation) => animation.leafId);
    const secondIds = build().animatables.map((animation) => animation.leafId);
    expect(firstIds).toEqual(secondIds);
    expect(firstIds.every((id) => id?.startsWith('cabinet-stable:'))).toBe(true);
    expect(new Set(firstIds).size).toBe(firstIds.length);
  });

  it('corner base memakai kaki 600 mm dan wizard menyisihkan ruang yang sama', () => {
    const walls = makeRoomWalls('L', { left: 3000, back: 3000, right: 0, front: 0 });
    const layout = generateLayout({ ...briefToWizardInput(DEFAULT_ROOM_BRIEF), shape: 'L', lengths: { left: 300, back: 300, right: 0, front: 0 }, island: false }, DEFAULT_SETTINGS);
    const corners = layout.items.filter((item) => item.type === 'corner_base');
    expect(corners).toHaveLength(1);
    expect(corners[0].dims.w).toBe(600);
    const wall = walls.find((candidate) => candidate.id === corners[0].wallId)!;
    expect(wizardApplianceRange(walls, wall, 600)?.min).toBe(60);
  });

  it('panel sebesar lembar utuh tidak muat karena margin tepi', () => {
    const nest = nestPanels('ply18', [piece(1220, 2440)]);
    expect(nest.sheets).toHaveLength(0);
    expect(nest.unplaced).toHaveLength(1);
  });

  it('menyimpan satu Undo untuk rangkaian geser dan melewati gerakan tanpa perubahan', () => {
    const initial = useStore.getState();
    const walls = makeRoomWalls('I', { back: 300, left: 240, right: 240, front: 300 });
    const pair = [600, 250].map((w, i) => asItem({ type: 'base', wallId: walls[0].id, dims: { w, h: 850, d: 600 } }, i));
    try {
      useStore.setState({ items: pair, walls, past: [], future: [] });
      const { resizeSharedDivider: resize, undo } = useStore.getState();
      expect(resize(pair[0].id, pair[1].id, 50)).toBe(0);
      expect(useStore.getState().past).toHaveLength(0);
      expect(resize(pair[0].id, pair[1].id, -60)).toBe(-60);
      expect(resize(pair[0].id, pair[1].id, -40, false)).toBe(-40);
      expect(resize(pair[0].id, pair[1].id, 100, false)).toBe(100);
      expect(resize(pair[0].id, pair[1].id, -30, false)).toBe(-30);
      expect(useStore.getState().past).toHaveLength(1);
      undo();
      expect(useStore.getState().items.map((it) => it.dims.w)).toEqual([600, 250]);
    } finally {
      useStore.setState(initial, true);
    }
  });

  it('menyinkronkan lebar divider ke ProjectDoc selama resize', () => {
    const initial = useStore.getState();
    const walls = makeRoomWalls('I', { back: 300, left: 240, right: 240, front: 300 });
    const pair = [600, 400].map((w, i) => asItem({ type: 'base', wallId: walls[0].id, dims: { w, h: 850, d: 600 } }, i));
    const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => '1' } });
    try {
      useStore.setState({ items: pair, walls, projectDoc: null, past: [], future: [] });
      useStore.getState().resizeSharedDivider(pair[0].id, pair[1].id, 50, false);
      const state = useStore.getState();
      expect(state.items.map((item) => item.dims.w)).toEqual([650, 350]);
      expect(state.projectDoc?.items.map((item) => item.dims.w * 10)).toEqual([650, 350]);
    } finally {
      if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
      else Reflect.deleteProperty(globalThis, 'localStorage');
      useStore.setState(initial, true);
    }
  });

  it('memproyeksikan sumbu pembatas di denah, tampak depan, dan kedua panel split', () => {
    const camera = new OrthographicCamera(-4, 4, 3, -3, 0.1, 100);
    const renderer = { domElement: { clientWidth: 800, clientHeight: 600 } };
    const point = { x: 1000, y: 0, z: 0 };
    const project = (viewMode: 'top' | 'front', topSub: 'all' | 'split', row: 'base' | 'wall') =>
      SceneController.prototype.projectCabinetPoint.call({ camera, renderer, viewMode, topSub, splitRatio: 0.6 } as unknown as SceneController, point, row);

    camera.position.set(0, 10, 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const top = project('top', 'all', 'base');
    const splitWall = project('top', 'split', 'wall');
    const splitBase = project('top', 'split', 'base');
    expect(top.x).toBeCloseTo(500);
    expect(top.y).toBeCloseTo(300);
    expect(splitWall.x).toBeCloseTo(440);
    expect(splitWall.y).toBeCloseTo(120);
    expect(splitBase.x).toBeCloseTo(460);
    expect(splitBase.y).toBeCloseTo(420);

    camera.position.set(0, 0, 10);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const front = project('front', 'all', 'base');
    expect(front.x).toBeCloseTo(500);
    expect(front.y).toBeCloseTo(300);
  });

  it('dapur L dengan island: papan tidak membeli hollow, rangka memakai batang, meja masuk RAB', () => {
    const board = buildProduction(items, settings, 'papan_hpl');
    const steel = buildProduction(items, settings, 'rangka_acp');
    const boardRows = autoHppRows(items, layout.walls, settings, board, [], papan);
    const steelRows = autoHppRows(items, layout.walls, settings, steel, [], rangka);
    expect(board.panels.length).toBeGreaterThan(0);
    expect(board.nests.some((n) => n.sheets.length > 0)).toBe(true);
    expect(boardRows.some((r) => r.cat === 'Rangka')).toBe(false);
    expect(steelRows.some((r) => r.cat === 'Rangka')).toBe(true);
    expect(boardRows.some((r) => r.name === 'Countertop Marble Putih')).toBe(true);
    expect(boardRows.some((r) => r.name.includes('Rak gas'))).toBe(true);
    expect(boardRows.some((r) => r.name === 'Rak Sendok L' && r.estVol > 1)).toBe(false);
    const labels = panelLabelRows(board.panels);
    expect(labels[0][0]).toBe('Kode');
    expect(labels.length).toBe(board.panels.length + 1);
  });

  it.each([20, 25] as const)('ACP memasukkan kedua kulit ke nesting dan profil %i mm ke HPP', (profile) => {
    const units = [asItem({ id: 'acp-1', type: 'base', dims: { w: 800, h: 850, d: 600 }, materials: { doorMaterial: 'ACP' } }, 0)];
    const productionSettings = { ...settings, production: { ...settings.production, hollowProfileMm: profile } };
    const result = buildProduction(units, productionSettings, 'rangka_acp');
    const acpPanels = result.panels.filter((panel) => panel.material === 'acp4');
    const acpParts = (result.parts ?? []).filter((part) => part.layer);
    const acpNest = result.nests.find((nest) => nest.material === 'acp4');
    expect(acpPanels.length).toBeGreaterThan(0);
    expect(acpPanels.map((panel) => panel.id)).toEqual(acpParts.filter((part) => part.kind === 'panel').map((part) => part.id));
    expect(acpNest?.sheets.flatMap((sheet) => sheet.placements)).toHaveLength(acpPanels.length);
    expect(acpNest?.usedArea).toBe(acpNest?.sheets.flatMap((sheet) => sheet.placements).reduce((area, placement) => area + placement.w * placement.h, 0));
    const [cut] = planPartCuts(result.parts ?? []);
    expect(cut.profile).toBe(`${profile}x${profile}`);
    const rows = autoHppRows(units, [], productionSettings, result, [], rangka);
    expect(rows.find((row) => row.name === `Hollow ${profile}×${profile} mm`)?.estVol).toBe(cut.buy);
    expect(rows.find((row) => row.name === 'ACP 4 mm')?.estVol).toBe(acpNest?.sheets.length);
  });
});
