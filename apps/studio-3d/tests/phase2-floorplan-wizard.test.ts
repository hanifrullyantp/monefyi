import { describe, expect, it } from 'vitest';
import { ensureHouseSceneV1 } from '../src/architecture/contract';
import { toRabBridgeCompatibleScene } from '../src/architecture/bridgeRuntime';
import {
  computePolygonOverlap2D,
  generateThreePlanRecommendations,
  validateArchitecturalDesign,
} from '../src/architecture/floorPlanSolver';
import { polygonArea2D, polygonBBox2D } from '../src/architecture/geometry';
import { renderConceptCardPlanSvg } from '../src/architecture/sectionAndExport';

describe('Fase 2 — Wizard Terstruktur, 3 Konsep Denah 2D Beda Tipologi & Validator Keras', () => {
  it('menghasilkan 3 konsep denah 2D berbeda nyata yang semuanya lulus validasi keras pada berbagai tipe lahan', () => {
    const scenarios = [
      { landWidthM: 8, landDepthM: 15, floors: 2, bedrooms: 3, bathrooms: 2, lotShape: 'persegi_panjang' as const },
      { landWidthM: 6, landDepthM: 12, floors: 1, bedrooms: 2, bathrooms: 1, lotShape: 'memanjang' as const },
      { landWidthM: 12, landDepthM: 15, floors: 2, bedrooms: 4, bathrooms: 3, lotShape: 'hook' as const },
      { landWidthM: 10, landDepthM: 20, floors: 3, bedrooms: 5, bathrooms: 3, lotShape: 'melebar' as const },
    ];

    for (const sc of scenarios) {
      const res = generateThreePlanRecommendations({
        projectName: `Uji ${sc.landWidthM}x${sc.landDepthM}`,
        ...sc,
        roofType: 'limasan',
      });

      expect(res.cards).toHaveLength(3);
      const hashes = new Set(res.cards.map((c) => c.scene.meta.geometryHash));
      expect(hashes.size).toBe(3);

      for (const card of res.cards) {
        expect(card.validation.valid).toBe(true);
        expect(card.validation.hardViolations).toEqual([]);
        expect(card.validation.scores.total).toBeGreaterThanOrEqual(70);

        const svg = renderConceptCardPlanSvg(card.scene, 0, { courtyardBox: card.courtyardBox });
        expect(svg).toContain('<svg');
        expect(svg).toContain('JALAN DEPAN');
      }

      // Verifikasi konsep Inner Courtyard benar-benar menyisakan bukaan taman dalam (footprint cekung < bbox)
      const courtyardCard = res.cards.find((c) => c.archetype === 'inner_courtyard')!;
      expect(courtyardCard.courtyardBox).toBeTruthy();
      const fp0 = courtyardCard.scene.levels[0].footprint;
      const bb0 = polygonBBox2D(fp0);
      expect(polygonArea2D(fp0)).toBeLessThan(bb0.w * bb0.d - 2.0);
    }
  });

  it('menolak denah cacat dengan pesan error spesifik (tumpang tindih, KDB, akses lewat kamar tidur, tanpa jendela, tangga)', () => {
    const { cards } = generateThreePlanRecommendations({
      landWidthM: 8,
      landDepthM: 15,
      floors: 2,
      bedrooms: 3,
      bathrooms: 2,
    });
    const validBase = structuredClone(cards[0].scene);

    // 1. Tumpang tindih ruang sebesar 0.5 m²
    const overlapScene = structuredClone(validBase);
    const r0bb = polygonBBox2D(overlapScene.rooms[0].polygon);
    overlapScene.rooms.push({
      id: 'r-overlap-bad',
      name: 'Gudang Tabrak',
      fungsi: 'gudang',
      level: overlapScene.rooms[0].level,
      polygon: [
        { x: r0bb.minX, z: r0bb.minZ },
        { x: r0bb.minX + 1.0, z: r0bb.minZ },
        { x: r0bb.minX + 1.0, z: r0bb.minZ + 0.5 },
        { x: r0bb.minX, z: r0bb.minZ + 0.5 },
      ],
      wet: false,
      floorMaterial: 'keramik',
      wallColor: '#FFFFFF',
    });
    const ovCheck = computePolygonOverlap2D(overlapScene.rooms[0].polygon, overlapScene.rooms[overlapScene.rooms.length - 1].polygon);
    expect(ovCheck.areaM2).toBeCloseTo(0.5, 2);
    const vOverlap = validateArchitecturalDesign(overlapScene);
    expect(vOverlap.valid).toBe(false);
    expect(vOverlap.hardViolations.some((v) => v.code === 'ROOM_OVERLAP' && v.message.includes('0,50 m²'))).toBe(true);

    // 2. Pelanggaran batas KDB
    const vKdb = validateArchitecturalDesign(validBase, { kdbLimit: 0.25 });
    expect(vKdb.valid).toBe(false);
    expect(vKdb.hardViolations.some((v) => v.code === 'KDB_EXCEEDED')).toBe(true);

    // 3. Ruang hanya bisa dicapai melewati Kamar Tidur
    const passBedScene = structuredClone(validBase);
    // Buat ruang kerja yang hanya terhubung pintu ke salah satu kamar tidur lantai 2
    const bedRoom = passBedScene.rooms.find((r) => r.fungsi === 'kamar_utama')!;
    const bbb = polygonBBox2D(bedRoom.polygon);
    passBedScene.archWalls.push({
      id: 'w-secret',
      level: bedRoom.level,
      start: { x: bbb.minX, z: bbb.minZ - 0.05 },
      end: { x: bbb.minX + 2.0, z: bbb.minZ - 0.05 },
      thicknessM: 0.12,
      heightM: 3.2,
      interior: true,
      color: '#FFFFFF',
      material: 'plester_cat',
    });
    passBedScene.rooms.push({
      id: 'r-trapped-study',
      name: 'Ruang Kerja Terjebak',
      fungsi: 'kerja',
      level: bedRoom.level,
      polygon: [
        { x: bbb.minX, z: bbb.minZ - 2.2 },
        { x: bbb.minX + 2.2, z: bbb.minZ - 2.2 },
        { x: bbb.minX + 2.2, z: bbb.minZ - 0.05 },
        { x: bbb.minX, z: bbb.minZ - 0.05 },
      ],
      wet: false,
      floorMaterial: 'parket_kayu',
      wallColor: '#FFFFFF',
    });
    passBedScene.openings.push({
      id: 'op-through-bed',
      level: bedRoom.level,
      wallId: 'w-secret',
      kind: 'pintu',
      t: 0.5,
      widthM: 0.8,
      heightM: 2.1,
      sillM: 0,
      swing: 'left',
      frameColor: '#333333',
    });
    const vBed = validateArchitecturalDesign(passBedScene);
    expect(vBed.valid).toBe(false);
    expect(vBed.hardViolations.some((v) => v.code === 'BEDROOM_PASSTHROUGH')).toBe(true);

    // 4. Kamar tidur tanpa jendela & rumah 2 lantai tanpa tangga
    const noWinStairScene = structuredClone(validBase);
    noWinStairScene.openings = noWinStairScene.openings.filter((o) => o.kind === 'pintu' || o.kind === 'pintu_ganda');
    noWinStairScene.stairs = [];
    const vNoWin = validateArchitecturalDesign(noWinStairScene);
    expect(vNoWin.valid).toBe(false);
    expect(vNoWin.hardViolations.some((v) => v.code === 'DAYLIGHT_VENTILATION')).toBe(true);
    expect(vNoWin.hardViolations.some((v) => v.code === 'INVALID_STAIR')).toBe(true);
  });

  it('mempertahankan ruang yang dikunci saat Buat Ulang sekaligus merespons instruksi "dapur lebih lega"', () => {
    const initial = generateThreePlanRecommendations(
      {
        landWidthM: 8,
        landDepthM: 15,
        floors: 2,
        bedrooms: 3,
        bathrooms: 2,
      },
      { baseSeed: 1001 },
    );

    const card0 = initial.cards[0];
    const roomToLock = { ...card0.scene.rooms[0], locked: true };
    const oldKitchen = card0.scene.rooms.find((r) => r.fungsi === 'dapur')!;
    const oldKitchenArea = polygonArea2D(oldKitchen.polygon);

    const regen = generateThreePlanRecommendations(
      {
        landWidthM: 8,
        landDepthM: 15,
        floors: 2,
        bedrooms: 3,
        bathrooms: 2,
      },
      {
        baseSeed: 2025,
        lockedRoomsByArchetype: { [card0.archetype]: [roomToLock] },
        previousCards: initial.cards,
        targetArchetype: card0.archetype,
        extraNotes: 'dapur lebih lega',
      },
    );

    const nextCard0 = regen.cards.find((c) => c.archetype === card0.archetype)!;
    expect(nextCard0.validation.valid).toBe(true);

    const preserved = nextCard0.scene.rooms.find((r) => r.id === roomToLock.id)!;
    expect(preserved).toBeTruthy();
    expect(preserved.locked).toBe(true);
    expect(preserved.polygon).toEqual(roomToLock.polygon);

    const newKitchen = nextCard0.scene.rooms.find((r) => r.fungsi === 'dapur')!;
    expect(polygonArea2D(newKitchen.polygon)).toBeGreaterThanOrEqual(oldKitchenArea);
  });

  it('menjaga kompatibilitas round-trip atap sandar terhadap kontrak modul-rab-arena', () => {
    const res = generateThreePlanRecommendations({
      landWidthM: 8,
      landDepthM: 15,
      floors: 1,
      bedrooms: 2,
      bathrooms: 1,
      roofType: 'sandar',
    });
    const scene = res.cards[0].scene;
    expect(scene.roof.type).toBe('sandar');

    const rabCompat = toRabBridgeCompatibleScene(scene);
    expect(rabCompat.roof.type).toBe('pelana');
    expect(rabCompat.facade.roofType).toBe('pelana');
    expect((rabCompat.materials.overrides as Record<string, unknown>)?.roofVariant).toBe('sandar');

    const restored = ensureHouseSceneV1(rabCompat);
    expect(restored.roof.type).toBe('sandar');
    expect(restored.facade.roofType).toBe('sandar');
  });
});

