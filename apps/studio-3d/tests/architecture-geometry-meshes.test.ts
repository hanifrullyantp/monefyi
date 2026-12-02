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
});

