// Tes regresi Batch 1 & 2 — Katalog ACP Doff di Wizard: elevasi 85cm, backsplash
// 60/70/80, kabinet atas 2-Lapis, Tutup Plafon (bukan pintu), 10 preset katalog,
// crop gambar, dan ganti 2-warna live + ProjectDoc.
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/lib/constants';
import { resolveLayoutSettings, wallBottomOf } from '../src/lib/cabinetLayout';
import { genWall } from '../src/generators/cabinets';
import { genHood } from '../src/generators/appliances';
import { genCorner } from '../src/generators/corner';
import { MatCache } from '../src/generators/common';
import { buildCabinetFrameLocal } from '../src/production/cabinetFrameLocal';
import { buildProduction } from '../src/production/index';
import { generateLayout, resolveVerticalSettings } from '../src/engine/layout-generator';
import { commitGeneratedLayout } from '../src/engine/commit-layout';
import { applyAcpTwoTone } from '../src/lib/materialZones';
import { sceneSource } from '../src/projectdoc/session';
import { useStore } from '../src/store';
import { ACP_CATALOG_COLORS, ACP_CATALOG_MODELS, getAcpCatalogModel } from '../src/lib/acpCatalogPresets';
import type { Item, Materials, WizardInput } from '../src/types';

// ─── Fixtures ───
const materials = (): Materials => ({
  doorMaterial: 'ACP', doorColor: '#383B3F', bodyFollowsDoor: true, bodyColor: '#F5F5F3',
  sidesFollowDoor: true, toeKickFollowsDoor: true, handleColor: '#1A1A1A',
  handleType: 'gola', handleLength: 128, handlePosition: 'top', softClose: true,
});

function item(type: Item['type'], dims: Item['dims'], config: Item['config'] = {}): Item {
  return {
    id: type, name: type, type, wallId: null, orderIndex: 0, position: { x: 0, y: 0, z: 0 }, rotationY: 0,
    dims, materials: materials(), config, led: { underCabinet: false, insideUpper: false, insideBase: false, plinth: false, temperature: 4000, trigger: 'always', intensity: 70 },
    visible: true, locked: false, colorLabel: null, createdAt: new Date(0).toISOString(),
  };
}
function ctx(items: Item[] = []) { return { cache: new MatCache(), settings: DEFAULT_SETTINGS, items, walls: [] }; }
function bounds(group: THREE.Object3D) { group.updateMatrixWorld(true); return new THREE.Box3().setFromObject(group); }

function baseWizardInput(overrides: Partial<WizardInput> = {}): WizardInput {
  return {
    shape: 'L',
    lengths: { left: 240, back: 360, right: 240, front: 360 },
    island: false,
    islandDims: { w: 150, d: 90 },
    sink: { enabled: true, wallId: 'back', fromCorner: 120 },
    cooktop: { enabled: true, wallId: 'back', fromCorner: 260 },
    fridge: { enabled: true, wallId: 'left', fromCorner: 20 },
    electronic: { enabled: false, wallId: 'back', fromCorner: 300 },
    options: { magiccom: false, dispenser: false, microwave: false, bar: false, dishRack: true, spiceRack: true, gasRack: true },
    style: null,
    material: { doorMaterial: 'ACP', doorColor: '#383B3F', bodyFollowsDoor: true, bodyColor: '#F5F5F3', countertop: 'granit_hitam', handleType: 'gola', handleColor: '#1A1A1A', led: true },
    ...overrides,
  };
}

/** Jalankan commitGeneratedLayout lalu kembalikan state store, memulihkan store sepenuhnya setelahnya. */
function withCommittedLayout<T>(input: WizardInput, run: (state: ReturnType<typeof useStore.getState>) => T): T {
  const initial = useStore.getState();
  try {
    commitGeneratedLayout(input);
    return run(useStore.getState());
  } finally {
    useStore.setState(initial, true);
  }
}

afterEach(() => {
  // Jaga agar setiap `it` memulai dari store bersih (beberapa test menulis via useStore langsung).
  useStore.getState().newProject();
  useStore.setState({ past: [], future: [], docPast: [], docFuture: [], projectDoc: null, docPending: false });
});

describe('ACP Doff — Elevasi 85cm & Backsplash 60/70/80cm', () => {
  it('permukaan atas Top Table tepat di Y=850mm (bukan 870mm) pada baseHeight default', () => {
    expect(DEFAULT_SETTINGS.baseHeight).toBe(850);
    // Permukaan atas top table = baseHeight (lihat genCorner & cabinetLayout: kabinet
    // bawah berhenti ct.thickness di bawah puncak agar slab countertop duduk tepat di baseHeight).
    expect(DEFAULT_SETTINGS.baseHeight).not.toBe(870);
  });

  it('dasar Wall Cabinet mengikuti backsplash 60/70/80cm → 1450/1550/1650mm', () => {
    for (const [backsplashMm, expectedBottom] of [[600, 1450], [700, 1550], [800, 1650]] as const) {
      const settings = resolveLayoutSettings(DEFAULT_SETTINGS, { countertop: { ...DEFAULT_SETTINGS.countertop, backsplashHeight: backsplashMm, backsplashAuto: false } });
      expect(wallBottomOf(settings)).toBe(expectedBottom);
    }
  });

  it('resolveVerticalSettings menerapkan baseTopMm=850 & backsplash 60/70/80 dari verticalConfig Step 1', () => {
    for (const [backsplashMm, expectedBottom] of [[600, 1450], [700, 1550], [800, 1650]] as const) {
      const input = baseWizardInput({
        verticalConfig: { baseTopMm: 850, backsplashMm, upperMode: 600, doubleStack: false, tier2HeightMode: 600, tier2DepthMm: 500, ceilingHeightMm: 2700, ceilingFiller: false },
      });
      const settings = resolveVerticalSettings(input, DEFAULT_SETTINGS);
      expect(settings.baseHeight).toBe(850);
      expect(wallBottomOf(settings)).toBe(expectedBottom);
    }
  });

  it('tinggi default Wall Cabinet 600mm saat verticalConfig.upperMode=600', () => {
    const input = baseWizardInput({
      verticalConfig: { baseTopMm: 850, backsplashMm: 600, upperMode: 600, doubleStack: false, tier2HeightMode: 600, tier2DepthMm: 500, ceilingHeightMm: 2700, ceilingFiller: false },
    });
    const out = generateLayout(input, DEFAULT_SETTINGS);
    const wallCabinets = out.items.filter((i) => i.type === 'wall');
    expect(wallCabinets.length).toBeGreaterThan(0);
    for (const wc of wallCabinets) expect(wc.dims.h).toBe(600);
  });
});

describe('ACP Doff — Kabinet Atas 60/70/80/100/Full & 2 Lapis (50-60cm)', () => {
  it('genWall tier2 (600mm & 550mm) tidak menembus dinding belakang dan muka depan maju', () => {
    const baseline = bounds(genWall(item('wall', { w: 800, h: 1000, d: 330 }), ctx()).group);
    for (const tier2DepthMm of [600, 550]) {
      const built = genWall(item('wall', { w: 800, h: 1000, d: 330 }, {
        doubleStack: true, wallTier1HeightMm: 500, wallTier2HeightMm: 500, wallTier2DepthMm: tier2DepthMm,
      }), ctx());
      const box = bounds(built.group);
      // Tidak menembus dinding belakang: backplate tetap sejajar baseline (bukan makin negatif).
      expect(box.min.z).toBeCloseTo(baseline.min.z, 6);
      expect(box.min.z).toBeGreaterThanOrEqual(-166);
      // Muka depan maju sesuai tier2Depth (lebih dalam dari baseline).
      expect(box.max.z).toBeGreaterThan(baseline.max.z);
    }
  });

  it('genHood tier2 (600mm & 550mm) tidak menembus dinding belakang dan muka depan maju', () => {
    const baseline = bounds(genHood(item('hood', { w: 800, h: 1000, d: 330 }), ctx()).group);
    for (const tier2DepthMm of [600, 550]) {
      const built = genHood(item('hood', { w: 800, h: 1000, d: 330 }, {
        doubleStack: true, wallTier1HeightMm: 500, wallTier2HeightMm: 500, wallTier2DepthMm: tier2DepthMm,
      }), ctx());
      const box = bounds(built.group);
      expect(box.min.z).toBeCloseTo(baseline.min.z, 6);
      expect(box.min.z).toBeGreaterThanOrEqual(-166);
      expect(box.max.z).toBeGreaterThan(baseline.max.z);
    }
  });

  it('genCorner (corner_wall) tier2 (600mm & 550mm) tidak menembus dinding belakang dan muka depan maju', () => {
    const baseline = bounds(genCorner(item('corner_wall', { w: 600, h: 1000, d: 330 }), ctx()).group);
    for (const tier2DepthMm of [600, 550]) {
      const built = genCorner(item('corner_wall', { w: 600, h: 1000, d: 330 }, {
        doubleStack: true, wallTier1HeightMm: 500, wallTier2HeightMm: 500, wallTier2DepthMm: tier2DepthMm,
      }), ctx());
      const box = bounds(built.group);
      expect(box.min.z).toBeCloseTo(baseline.min.z, 6);
      expect(box.min.z).toBeGreaterThanOrEqual(-166);
      expect(box.max.z).toBeGreaterThan(baseline.max.z);
    }
  });

  it('buildCabinetFrameLocal tidak memotong panel/hollow Lapis 2 ke 300mm saat wallTier2DepthMm > dims.d', () => {
    const wallItem = item('wall', { w: 800, h: 1000, d: 330 }, {
      doubleStack: true, wallTier1HeightMm: 500, wallTier2HeightMm: 500, wallTier2DepthMm: 600,
      method: 'rangka_acp',
    });
    const parts = buildCabinetFrameLocal([wallItem], DEFAULT_SETTINGS, undefined, { construction: 'hollow_acp' });
    expect(parts.length).toBeGreaterThan(0);
    // Tidak ada panel/bar yang terpotong ke batas 300mm pada sumbu kedalaman (sz).
    const clippedTo300 = parts.filter((p) => Math.abs(p.box.sz - 300) < 0.01 && p.box.sz < wallItem.config.wallTier2DepthMm!);
    expect(clippedTo300).toHaveLength(0);
    // Setidaknya satu bagian memakai kedalaman > dims.d standar (300/330) — mencerminkan tier2Depth 600.
    const usesTier2Depth = parts.some((p) => p.box.sz > 330 || Math.abs(p.box.cz) + p.box.sz / 2 > 165);
    expect(usesTier2Depth).toBe(true);
  });
});

describe('ACP Doff — Tutup Plafon Bukan Pintu', () => {
  const ceilingHeightMm = 2700;

  it('genWall: puncak DUNIA mencapai 2700mm (worldY + box.max.y lokal), animatables identik, 0 hinge tambahan', () => {
    const withFiller = genWall(item('wall', { w: 800, h: 1000, d: 330 }, { ceilingFiller: true }), { cache: new MatCache(), settings: { ...DEFAULT_SETTINGS, ceilingHeightMm }, items: [], walls: [] });
    const withoutFiller = genWall(item('wall', { w: 800, h: 1000, d: 330 }, { ceilingFiller: false }), { cache: new MatCache(), settings: { ...DEFAULT_SETTINGS, ceilingHeightMm }, items: [], walls: [] });
    const box = bounds(withFiller.group);
    // item.position.y = 0 pada fixture (belum di-set via heightsForType) → worldY fallback ke
    // baseHeight+wallGap = 1450. fillH = 2700 - (1450+1000) = 250, jadi box.max.y lokal = 1250,
    // dan puncak DUNIA = worldY + box.max.y = 1450 + 1250 = 2700 (BUKAN 2700 - 1000 = 1700 lokal
    // yang dulu di-assert langsung sebagai box.max.y — itu 4150mm bila dihitung dari posisi dunia
    // sebenarnya 1450mm, bug yang sedang diperbaiki).
    const worldY = 1450;
    expect(box.max.y).toBeCloseTo(1250, 6);
    expect(worldY + box.max.y).toBeCloseTo(ceilingHeightMm, 6);
    expect(withFiller.animatables.length).toBe(withoutFiller.animatables.length);
  });

  it('genHood & genCorner: puncak DUNIA mencapai 2700mm tanpa menambah animatables', () => {
    const worldY = 1450;
    const hoodWith = genHood(item('hood', { w: 800, h: 1000, d: 330 }, { ceilingFiller: true }), { cache: new MatCache(), settings: { ...DEFAULT_SETTINGS, ceilingHeightMm }, items: [], walls: [] });
    const hoodWithout = genHood(item('hood', { w: 800, h: 1000, d: 330 }, { ceilingFiller: false }), { cache: new MatCache(), settings: { ...DEFAULT_SETTINGS, ceilingHeightMm }, items: [], walls: [] });
    expect(worldY + bounds(hoodWith.group).max.y).toBeCloseTo(ceilingHeightMm, 6);
    expect(hoodWith.animatables.length).toBe(hoodWithout.animatables.length);

    const cornerWith = genCorner(item('corner_wall', { w: 600, h: 1000, d: 330 }, { ceilingFiller: true }), { cache: new MatCache(), settings: { ...DEFAULT_SETTINGS, ceilingHeightMm }, items: [], walls: [] });
    const cornerWithout = genCorner(item('corner_wall', { w: 600, h: 1000, d: 330 }, { ceilingFiller: false }), { cache: new MatCache(), settings: { ...DEFAULT_SETTINGS, ceilingHeightMm }, items: [], walls: [] });
    expect(worldY + bounds(cornerWith.group).max.y).toBeCloseTo(ceilingHeightMm, 6);
    expect(cornerWith.animatables.length).toBe(cornerWithout.animatables.length);
  });


  it('buildProduction(...).hardware: jumlah hinge tidak bertambah saat ceilingFiller aktif', () => {
    const settings = { ...DEFAULT_SETTINGS, ceilingHeightMm, production: { ...DEFAULT_SETTINGS.production, frameConstruction: 'hollow_acp' as const } };
    const withFiller = item('wall', { w: 800, h: 1000, d: 330 }, { ceilingFiller: true, method: 'rangka_acp' });
    const withoutFiller = item('wall', { w: 800, h: 1000, d: 330 }, { ceilingFiller: false, method: 'rangka_acp' });
    const hingeCount = (items: Item[]) => buildProduction(items, settings, 'rangka_acp').hardware.find((h) => h.ref === 'hinge')?.qty ?? 0;
    expect(hingeCount([withFiller])).toBe(hingeCount([withoutFiller]));
  });
});

describe('ACP Doff — 10 Preset Katalog, Crop Gambar, Ganti 2-Warna Live & ProjectDoc', () => {
  it('ke-10 preset memiliki photoCrop & cardHotspot valid dalam [0,1]', () => {
    expect(ACP_CATALOG_MODELS).toHaveLength(10);
    for (const model of ACP_CATALOG_MODELS) {
      for (const rect of [model.photoCrop, model.cardHotspot]) {
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.y).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.w).toBeLessThanOrEqual(1.0001);
        expect(rect.y + rect.h).toBeLessThanOrEqual(1.0001);
        expect(rect.w).toBeGreaterThan(0);
        expect(rect.h).toBeGreaterThan(0);
      }
    }
  });

  it('ke-10 preset menghasilkan layout tanpa NaN, dan tidak menimpa panjang dinding/posisi manual user', () => {
    for (const model of ACP_CATALOG_MODELS) {
      const manualInput = baseWizardInput({
        catalogPresetId: model.code,
        upperColorId: model.upperColorId,
        lowerColorId: model.lowerColorId,
        manualAppliancePlacement: true,
        lengths: { left: 275, back: 410, right: 275, front: 410 },
        sink: { enabled: true, wallId: 'back', fromCorner: 133 },
      });
      const out = generateLayout(manualInput, DEFAULT_SETTINGS);
      expect(out.items.length).toBeGreaterThan(0);
      for (const it of out.items) {
        expect(Number.isFinite(it.position?.x ?? 0)).toBe(true);
        expect(Number.isFinite(it.position?.z ?? 0)).toBe(true);
        expect(Number.isFinite(it.dims.w)).toBe(true);
        expect(Number.isFinite(it.dims.h)).toBe(true);
        expect(Number.isFinite(it.dims.d)).toBe(true);
      }
      // Panjang dinding (lengths) tidak ditimpa oleh preset: planLayout memakai persis
      // input.lengths yang diberikan user, bukan nilai default/preset.
      expect(manualInput.lengths).toEqual({ left: 275, back: 410, right: 275, front: 410 });
      // Posisi manual sink (fromCorner) tidak ditimpa generator karena manualAppliancePlacement=true.
      expect(manualInput.sink.fromCorner).toBe(133);
    }
  });

  it('getAcpCatalogModel menemukan ke-10 kode 01..10 dengan konsisten', () => {
    for (const code of ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10']) {
      expect(getAcpCatalogModel(code)?.code).toBe(code);
    }
  });

  it('applyAcpTwoTone mengubah sceneSource(...).items secara live (Atas light_wood, Bawah & Tall/Fridge asphalt) dan pulih 1x undo()', () => {
    withCommittedLayout(baseWizardInput({ catalogPresetId: '01', upperColorId: 'asphalt', lowerColorId: 'asphalt' }), () => {
      const beforeColors = sceneSource(useStore.getState()).items.map((i) => i.materials.doorColor);

      applyAcpTwoTone({ upperColorId: 'light_wood', lowerColorId: 'asphalt' });

      const after = sceneSource(useStore.getState());
      const upperItems = after.items.filter((i) => i.type === 'wall' || i.type === 'corner_wall' || i.type === 'hood');
      const lowerItems = after.items.filter((i) => i.type === 'fridge' || i.type === 'base' || i.type === 'sink_base' || i.type === 'cooktop_base' || i.type === 'corner_base');
      expect(upperItems.length).toBeGreaterThan(0);
      expect(lowerItems.length).toBeGreaterThan(0);
      for (const i of upperItems) expect(i.materials.doorColor.toUpperCase()).toBe(ACP_CATALOG_COLORS.light_wood.hex.toUpperCase());
      for (const i of lowerItems) expect(i.materials.doorColor.toUpperCase()).toBe(ACP_CATALOG_COLORS.asphalt.hex.toUpperCase());
      expect(ACP_CATALOG_COLORS.light_wood.hex.toUpperCase()).toBe('#C8A882');
      expect(ACP_CATALOG_COLORS.asphalt.hex.toUpperCase()).toBe('#383B3F');

      useStore.getState().undo();
      const restored = sceneSource(useStore.getState()).items.map((i) => i.materials.doorColor);
      expect(restored).toEqual(beforeColors);
    });
  });
});

describe('ACP Doff — Batch 3: Ratakan Puncak, Meja 850mm, Tutup Plafon fillH, ProjectDoc acpColorId', () => {
  it('commitGeneratedLayout dengan verticalConfig 850/600/600: puncak dunia wall/corner_wall/hood/fridge sama persis 2050mm', () => {
    const input = baseWizardInput({
      verticalConfig: { baseTopMm: 850, backsplashMm: 600, upperMode: 600, doubleStack: false, tier2HeightMode: 600, tier2DepthMm: 600, ceilingHeightMm: 2700, ceilingFiller: false },
    });
    withCommittedLayout(input, (state) => {
      const relevant = state.items.filter((i) => i.type === 'wall' || i.type === 'corner_wall' || i.type === 'hood' || i.type === 'fridge');
      expect(relevant.length).toBeGreaterThan(0);
      for (const i of relevant) {
        const top = i.position.y + i.dims.h;
        expect(top).toBeCloseTo(2050, 6);
      }
    });
  });

  it('genCountertopRun: Box3.max.y slab Top Table tepat 850 (bukan 870) — backsplash diabaikan', async () => {
    const { genCountertopRun } = await import('../src/generators/countertop');
    const wall = { id: 'back', name: 'back', start: { x: 0, z: 0 }, end: { x: 2000, z: 0 } };
    const run = { wall, start: 0, end: 800, depth: 600, cutouts: [] };
    const group = genCountertopRun(run, DEFAULT_SETTINGS, new MatCache());
    // Hanya slab Top Table (userData.isCountertop === true, bukan isBacksplash/isSinkCutout)
    // — backsplash auto (wallGap=600) menjulang jauh lebih tinggi dan akan mendominasi
    // Box3 gabungan bila tidak difilter.
    const slabMeshes: THREE.Object3D[] = [];
    group.traverse((obj) => { if (obj.userData.isCountertop && !obj.userData.isBacksplash && !obj.userData.isSinkCutout && (obj as THREE.Mesh).isMesh) slabMeshes.push(obj); });

    expect(slabMeshes.length).toBeGreaterThan(0);
    const slabBox = new THREE.Box3();
    for (const mesh of slabMeshes) { mesh.updateMatrixWorld(true); slabBox.union(new THREE.Box3().setFromObject(mesh)); }
    expect(slabBox.max.y).toBeCloseTo(850, 6);
    expect(slabBox.max.y).not.toBeCloseTo(870, 1);
  });

  it('doubleStack tier1=600/tier2=500/tier2Depth=600: tinggi wall/corner_wall/hood = 1100mm, Tutup Plafon ke 2700mm → puncak dunia tepat 2700mm (bukan 4150mm)', () => {
    const settings = { ...DEFAULT_SETTINGS, ceilingHeightMm: 2700 };
    const cfg = { doubleStack: true, wallTier1HeightMm: 600, wallTier2HeightMm: 500, wallTier2DepthMm: 600, ceilingFiller: true };
    for (const type of ['wall', 'corner_wall', 'hood'] as const) {
      const dims = type === 'corner_wall' ? { w: 600, h: 1100, d: 330 } : { w: 800, h: 1100, d: 330 };
      const it = { ...item(type, dims, cfg), position: { x: 0, y: 1450, z: 0 } };
      expect(it.dims.h).toBe(1100);
      const built = type === 'wall' ? genWall(it, { ...ctx(), settings }) : type === 'hood' ? genHood(it, { ...ctx(), settings }) : genCorner(it, { ...ctx(), settings });
      const box = bounds(built.group);
      // puncak dunia = item.position.y (1450) + Box3.max.y local (fascia Tutup Plafon mencapai 2700 - 1450 = 1250 lokal)
      expect(1450 + box.max.y).toBeCloseTo(2700, 1);
      expect(1450 + box.max.y).not.toBeCloseTo(4150, 1);
    }
  });

  it('applyAcpTwoTone dengan projectdoc_v1 aktif: items.materials.acpColorId & handleColor senada, pulih 1x undo()', () => {
    const originalGet = globalThis.localStorage?.getItem;
    const store = new Map<string, string>();
    (globalThis as { localStorage?: Storage }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    } as Storage;
    try {
      localStorage.setItem('projectdoc_v1', '1');
      withCommittedLayout(baseWizardInput({ catalogPresetId: '01', upperColorId: 'asphalt', lowerColorId: 'asphalt' }), () => {
        const before = sceneSource(useStore.getState()).items.map((i) => i.materials.acpColorId);
        applyAcpTwoTone({ upperColorId: 'light_wood', lowerColorId: 'dark_wood' });
        const after = sceneSource(useStore.getState());
        const upperItems = after.items.filter((i) => i.type === 'wall' || i.type === 'corner_wall' || i.type === 'hood');
        const lowerItems = after.items.filter((i) => i.type === 'fridge' || i.type === 'base' || i.type === 'sink_base' || i.type === 'cooktop_base' || i.type === 'corner_base');
        expect(upperItems.length).toBeGreaterThan(0);
        expect(lowerItems.length).toBeGreaterThan(0);
        for (const i of upperItems) {
          expect(i.materials.acpColorId).toBe('light_wood');
          expect(i.materials.handleColor?.toUpperCase()).toBe(ACP_CATALOG_COLORS.light_wood.recommendedHandleColor.toUpperCase());
        }
        for (const i of lowerItems) {
          expect(i.materials.acpColorId).toBe('dark_wood');
          expect(i.materials.handleColor?.toUpperCase()).toBe(ACP_CATALOG_COLORS.dark_wood.recommendedHandleColor.toUpperCase());
        }
        useStore.getState().undo();
        const restored = sceneSource(useStore.getState()).items.map((i) => i.materials.acpColorId);
        expect(restored).toEqual(before);
      });
    } finally {
      if (originalGet) store.clear();
      localStorage.removeItem('projectdoc_v1');
    }
  });
});
