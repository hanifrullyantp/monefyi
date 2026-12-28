import { describe, expect, it } from 'vitest';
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
