import { describe, expect, it } from 'vitest';
import {
  addUpperLevel,
  autoFurnishScene,
  drawRoomRect,
  generateArchitecturalHouse,
  moveRoomOrElement,
  placeOpeningOnNearestWall,
  polygonArea2D,
  resizeRoomRect,
  splitOrDrawWall,
} from '../src/architecture/geometry';
import { isOpenOutdoorPerimeterWall } from '../src/architecture/geometry';
import { buildHouseArchitectureGroup } from '../src/architecture/meshes';
import { exportBlueprintSvg, exportSceneGlb } from '../src/architecture/sectionAndExport';

describe('Architecture geometry, 3D PBR builder & SVG blueprint', () => {
  it('generateArchitecturalHouse menghasilkan denah 2 lantai lengkap dengan zoning, KM >= 2m2, tangga, bukaan, & furnitur', () => {
    const scene = generateArchitecturalHouse({
      projectName: 'Rumah Tropis 90',
      areaM2: 90,
      floors: 2,
      bedrooms: 3,
      bathrooms: 2,
      style: 'tropis',
      roofType: 'limasan',
    });

    expect(scene.levels).toHaveLength(2);
    expect(scene.rooms.some((r) => r.level === 0 && r.fungsi === 'ruang_tamu')).toBe(true);
    expect(scene.rooms.some((r) => r.level === 1 && r.fungsi === 'kamar_utama')).toBe(true);
    expect(scene.stairs).toHaveLength(1);
    expect(scene.archWalls.length).toBeGreaterThan(6);
    expect(scene.openings.length).toBeGreaterThanOrEqual(4);
    expect(scene.furniture.length).toBeGreaterThanOrEqual(4);

    const kms = scene.rooms.filter((r) => r.fungsi === 'kamar_mandi');
    for (const km of kms) {
      expect(polygonArea2D(km.polygon)).toBeGreaterThanOrEqual(2.0);
    }
  });

  it('operasi interaktif resizeRoomRect, moveRoomOrElement, drawRoomRect, splitOrDrawWall, addUpperLevel, & placeOpening bekerja konsisten', () => {
    let scene = generateArchitecturalHouse({ areaM2: 45, floors: 1, bedrooms: 2, bathrooms: 1 });
    const room = scene.rooms[0];
    scene = resizeRoomRect(scene, room.id, 4.2, 4.5);
    const updatedRoom = scene.rooms.find((r) => r.id === room.id)!;
    expect(polygonArea2D(updatedRoom.polygon)).toBeCloseTo(4.2 * 4.5, 1);

    scene = drawRoomRect(scene, 0, { x: 8, z: 0 }, { x: 11, z: 3 }, 'kerja', 'Ruang Kerja');
    expect(scene.rooms.some((r) => r.name === 'Ruang Kerja')).toBe(true);

    const beforeWalls = scene.archWalls.length;
    scene = splitOrDrawWall(scene, 0, { x: 1, z: 1 }, { x: 4, z: 1 });
    expect(scene.archWalls.length).toBe(beforeWalls + 1);

    const beforeOps = scene.openings.length;
    scene = placeOpeningOnNearestWall(scene, 0, { x: 2.5, z: 1 }, 'pintu_geser');
    expect(scene.openings.length).toBe(beforeOps + 1);

    scene = addUpperLevel(scene);
    expect(scene.levels).toHaveLength(2);
    expect(scene.stairs.length).toBeGreaterThanOrEqual(1);

    const moved = moveRoomOrElement(scene, 'r-lv1-1', 0.4, 0.2);
    expect(moved.meta.revision).toBeGreaterThan(scene.meta.revision);
    scene = autoFurnishScene(moved);
    expect(scene.furniture.length).toBeGreaterThan(0);
  });

  it('buildHouseArchitectureGroup dan exportBlueprintSvg berjalan di Node tanpa error serta melepas resource saat dispose()', async () => {
    const scene = generateArchitecturalHouse({ areaM2: 70, floors: 2, bedrooms: 3, bathrooms: 2, style: 'minimalis' });
    const built = buildHouseArchitectureGroup(scene, { roofMode: 'xray', showFurniture: true });
    expect(built.group.children.length).toBeGreaterThan(5);
    expect(built.radiusMm).toBeGreaterThan(1000);

    const svg = exportBlueprintSvg(scene, 0);
    expect(svg).toContain('<svg');
    expect(svg).toContain('DENAH ARSITEKTUR');
    expect(svg).toContain('Ruang Tamu');

    const origFileReader = (globalThis as Record<string, unknown>).FileReader;
    class NodeFileReaderShim {
      result: ArrayBuffer | string | null = null;
      error: unknown = null;
      onloadend: (() => void) | null = null;
      onload: (() => void) | null = null;
      onerror: ((err: unknown) => void) | null = null;
      readAsArrayBuffer(blob: Blob) {
        blob
          .arrayBuffer()
          .then((buf) => {
            this.result = buf;
            this.onload?.();
            this.onloadend?.();
          })
          .catch((err) => {
            this.error = err;
            this.onerror?.(err);
            this.onloadend?.();
          });
      }
    }
    if (!origFileReader) {
      (globalThis as Record<string, unknown>).FileReader = NodeFileReaderShim;
    }
    try {
      const glb = await exportSceneGlb(built.group);
      expect(glb.byteLength).toBeGreaterThan(1024);
      const magic = new TextDecoder().decode(new Uint8Array(glb, 0, 4));
      expect(magic).toBe('glTF');
    } finally {
      if (!origFileReader) {
        delete (globalThis as Record<string, unknown>).FileReader;
      }
    }

    built.dispose();
  });

  it('atap limasan/perisai mengikuti poligon footprint L (bukan bounding-box): cincin inset & lembah tanpa menutup cekungan', async () => {
    const { buildRoofBands2D, insetPolygon2D, pointInPoly2D } = await import('../src/architecture/geometry');
    // Denah L (CCW): sayap 8×4 m + 4×4 m, cekungan di kuadran x>4, z>4
    const lPoly = [
      { x: 0, z: 0 },
      { x: 8, z: 0 },
      { x: 8, z: 4 },
      { x: 4, z: 4 },
      { x: 4, z: 8 },
      { x: 0, z: 8 },
    ];
    const inset = insetPolygon2D(lPoly, 0.5);
    expect(inset).not.toBeNull();
    expect(inset!.length).toBe(6);
    expect(inset!.every((p) => !(p.x > 4.4 && p.z > 4.4))).toBe(true);

    const bands = buildRoofBands2D(lPoly, 0.65, 28, 0.5);
    expect(bands).not.toBeNull();
    expect(bands!.rings.length).toBeGreaterThan(2);
    // Cincin pertama (overstek 0,65 m) tetap berbentuk L (6 titik) — cekungan tidak terisi
    expect(bands!.eavePoly.length).toBe(6);
    // Tidak satu pun cincin atap menutup area cekungan (titik jauh di dalam halaman L tetap di luar atap)
    for (const ring of bands!.rings) {
      expect(pointInPoly2D(5.5, 5.5, ring.poly)).toBe(false);
    }
    const areas = bands!.rings.map((r) => polygonArea2D(r.poly));
    for (let i = 1; i < areas.length; i++) expect(areas[i]).toBeLessThan(areas[i - 1]);
    expect(bands!.ridgeHeightM).toBeGreaterThan(0.5);
    // Tinggi naik sesuai pitch (tan 28° × inset+overstek)
    const topRing = bands!.rings[bands!.rings.length - 1];
    expect(topRing.heightM).toBeCloseTo((topRing.insetM + 0.65) * Math.tan((28 * Math.PI) / 180), 1);
  });

  it('bukaan tervalidasi eksak (tanpa clamp diam-diam), tangga memenuhi standar riser 15–20 cm & tread ≥ 25 cm, jendela sadar-ruang', async () => {
    const { validateArchitecturalDesign } = await import('../src/architecture/floorPlanSolver');
    const { dist2D } = await import('../src/architecture/geometry');
    const scene = generateArchitecturalHouse({
      areaM2: 90,
      floors: 2,
      bedrooms: 3,
      bathrooms: 2,
      style: 'tropis',
      roofType: 'limasan',
    });

    // 1) Semua bukaan muat di dindingnya dan tidak bertumpuk
    for (const op of scene.openings) {
      const wall = scene.archWalls.find((w) => w.id === op.wallId);
      expect(wall).toBeDefined();
      const len = dist2D(wall!.start, wall!.end);
      const c = op.t * len;
      expect(c - op.widthM / 2).toBeGreaterThanOrEqual(-0.01);
      expect(c + op.widthM / 2).toBeLessThanOrEqual(len + 0.01);
    }
    const check = validateArchitecturalDesign(scene);
    expect((check.warnings ?? []).some((w) => w.code === 'OPENING_OVERFLOW' || w.code === 'OPENING_OVERLAP')).toBe(false);
    expect((check.hardViolations ?? []).some((v) => v.code === 'INVALID_STAIR')).toBe(false);

    // 2) Tangga memenuhi riser 150–200 mm & pijakan ≥ 250 mm
    const stair = scene.stairs[0];
    const lvH = scene.levels[0].heightM;
    const steps = Math.max(10, Math.round((lvH * 1000) / 185));
    const riser = lvH / steps;
    const tread = (stair.shape === 'lurus' ? stair.lengthM : stair.lengthM * 1.35) / steps;
    expect(riser).toBeGreaterThanOrEqual(0.15);
    expect(riser).toBeLessThanOrEqual(0.2);
    expect(tread).toBeGreaterThanOrEqual(0.25);

    // 3) Jendela kamar mandi memakai bouvenlight kecil-tinggi (sill 1,4 m)
    const kmWallIds = new Set(
      scene.rooms
        .filter((r) => r.fungsi === 'kamar_mandi')
        .flatMap((r) => {
          const ids: string[] = [];
          for (const w of scene.archWalls) {
            if (w.interior || w.level !== r.level) continue;
            const a = r.polygon.some((p) => dist2D(p, w.start) < 0.06);
            const b = r.polygon.some((p) => dist2D(p, w.end) < 0.06);
            if (a && b) ids.push(w.id);
          }
          return ids;
        }),
    );
    const kmOpenings = scene.openings.filter((o) => kmWallIds.has(o.wallId));
    for (const op of kmOpenings) {
      if (op.kind === 'pintu' || op.kind === 'pintu_geser' || op.kind === 'pintu_ganda') continue;
      expect(op.kind).toBe('bouvenlight');
      expect(op.sillM).toBe(1.4);
      expect(op.heightM).toBe(0.8);
    }
    // Setiap bouvenlight yang dihasilkan wajib ukuran kecil-tinggi (0,6×0,8 m, sill 1,4 m)
    for (const op of scene.openings.filter((o) => o.kind === 'bouvenlight')) {
      expect(op.widthM).toBeLessThanOrEqual(0.6);
      expect(op.sillM).toBe(1.4);
      expect(op.heightM).toBe(0.8);
    }
  });

  it('placeOpeningOnNearestWall menolak bukaan yang menembus ujung dinding (lebar eksak, bukan di-clamp)', async () => {
    const { dist2D } = await import('../src/architecture/geometry');
    let scene = generateArchitecturalHouse({ areaM2: 45, floors: 1, bedrooms: 2, bathrooms: 1 });
    const wall = [...scene.archWalls]
      .filter((w) => w.level === 0 && !w.interior)
      .sort((a, b) => dist2D(b.start, b.end) - dist2D(a.start, a.end))[0];
    const len = dist2D(wall.start, wall.end);
    const before = scene.openings.length;
    // Lebar besar di dekat ujung dinding → harus ditolak utuh, bukan diperkecil diam-diam
    scene = placeOpeningOnNearestWall(scene, 0, { x: wall.start.x + (wall.end.x - wall.start.x) * 0.05, z: wall.start.z + (wall.end.z - wall.start.z) * 0.05 }, 'jendela_panjang', len - 0.5);
    expect(scene.openings.length).toBe(before);
    // Lebar melebihi panjang dinding juga ditolak
    const before2 = scene.openings.length;
    scene = placeOpeningOnNearestWall(scene, 0, { x: wall.start.x + (wall.end.x - wall.start.x) * 0.5, z: wall.start.z + (wall.end.z - wall.start.z) * 0.5 }, 'jendela', len + 1, { wallId: wall.id, t: 0.5 });
    expect(scene.openings.length).toBe(before2);
  });

  it('membangun mesh bertag untuk setiap bukaan pada dinding tertutup', () => {
    const scene = generateArchitecturalHouse({ areaM2: 90, floors: 2, bedrooms: 3, bathrooms: 2, style: 'tropis' });
    const built = buildHouseArchitectureGroup(scene);
    const tagged = new Set<string>();
    built.group.traverse((object) => {
      if (object.userData.archKind === 'opening' && typeof object.userData.archId === 'string') tagged.add(object.userData.archId);
    });
    const closedOpeningIds = scene.openings
      .filter((opening) => {
        const wall = scene.archWalls.find((item) => item.id === opening.wallId);
        return wall !== undefined && !isOpenOutdoorPerimeterWall(wall, scene.rooms);
      })
      .map((opening) => opening.id);
    expect(closedOpeningIds.length).toBeGreaterThan(0);
    expect(closedOpeningIds.every((id) => tagged.has(id))).toBe(true);
    built.dispose();
  });
});
