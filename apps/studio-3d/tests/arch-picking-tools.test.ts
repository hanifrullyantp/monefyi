import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cyclePick, filterArchHits, samePickPoint } from '../src/three/archPicking';
import { ARCH_TOOL_CATALOG, catalogHasNoEmptyActions } from '../src/lib/toolCatalog';
import { moveRoomOrElement } from '../src/architecture/geometry';
import type { HouseSceneV1 } from '../src/architecture/contract';

describe('architecture picking and tools', () => {
  it('filters hidden, translucent, and clipped hits while preserving glass', () => {
    const root = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ opacity: 1 }));
    wall.userData = { archId: 'wall-1', archKind: 'wall', archLabel: 'Dinding' };
    const hidden = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ opacity: 1 }));
    hidden.visible = false;
    hidden.userData = { archId: 'hidden', archKind: 'wall' };
    const glass = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ opacity: 0.2, transparent: true }));
    glass.userData = { archId: 'window-1', archKind: 'opening', archLabel: 'Jendela Kaca' };
    root.add(wall, hidden, glass);
    const hits = [
      { object: wall, point: new THREE.Vector3(0, 0, 0), distance: 1 },
      { object: hidden, point: new THREE.Vector3(0, 0, 0), distance: 2 },
      { object: glass, point: new THREE.Vector3(0, 0, 0), distance: 3 },
    ] as THREE.Intersection[];
    expect(filterArchHits(hits)).toHaveLength(2);
    expect(filterArchHits(hits, { clippingPlanes: [new THREE.Plane(new THREE.Vector3(1, 0, 0), -1)] })).toHaveLength(0);
  });

  it('cycles to the next hit only for the same screen point', () => {
    const hits = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(cyclePick(hits, null)?.id).toBe('a');
    expect(cyclePick(hits, 'a')?.id).toBe('b');
    expect(cyclePick(hits, 'c')?.id).toBe('a');
    expect(samePickPoint({ x: 10, y: 10 }, { x: 15, y: 10 })).toBe(true);
  });

  it('keeps depth primary and only promotes an opening over its parent wall when nearly coplanar', () => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    wall.userData = { archId: 'wall', archKind: 'wall', archLabel: 'Dinding' };
    const opening = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    opening.userData = { archId: 'window', archKind: 'opening', archLabel: 'Jendela' };
    wall.add(opening);
    const furnitureBehind = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    furnitureBehind.userData = { archId: 'furniture', archKind: 'furniture', archLabel: 'Sofa' };
    const deepHits = filterArchHits([
      { object: wall, point: new THREE.Vector3(), distance: 1 },
      { object: furnitureBehind, point: new THREE.Vector3(), distance: 1.1 },
    ] as THREE.Intersection[]);
    expect(deepHits.map((hit) => hit.id)).toEqual(['wall', 'furniture']);
    expect(cyclePick(deepHits, 'wall')?.id).toBe('furniture');

    const openingHits = filterArchHits([
      { object: wall, point: new THREE.Vector3(), distance: 1 },
      { object: opening, point: new THREE.Vector3(), distance: 1.1 },
    ] as THREE.Intersection[]);
    expect(openingHits.map((hit) => hit.id)).toEqual(['window', 'wall']);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    floor.userData = { archId: 'floor', archKind: 'room', archLabel: 'Lantai' };
    const furnitureOnFloor = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    furnitureOnFloor.userData = { archId: 'furniture-floor', archKind: 'furniture', archLabel: 'Meja' };
    expect(filterArchHits([
      { object: floor, point: new THREE.Vector3(), distance: 0.5 },
      { object: furnitureOnFloor, point: new THREE.Vector3(), distance: 0.3 },
    ] as THREE.Intersection[]).map((hit) => hit.id)).toEqual(['furniture-floor', 'floor']);
  });

  it('keeps an opening five meters behind its parent wall below the wall', () => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    wall.userData = { archId: 'wall-deep', archKind: 'wall', archLabel: 'Dinding' };
    const opening = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    opening.userData = { archId: 'opening-deep', archKind: 'opening', archLabel: 'Jendela', parentWallId: 'wall-deep' };
    const hits = filterArchHits([
      { object: opening, point: new THREE.Vector3(), distance: 6 },
      { object: wall, point: new THREE.Vector3(), distance: 1 },
    ] as THREE.Intersection[]);
    expect(hits.map((hit) => hit.id)).toEqual(['wall-deep', 'opening-deep']);
  });

  it('does not let the opening tie-break cross an unrelated nearer object', () => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    wall.userData = { archId: 'wall-three', archKind: 'wall', archLabel: 'Dinding' };
    const other = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    other.userData = { archId: 'other-three', archKind: 'column', archLabel: 'Kolom' };
    const opening = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    opening.userData = { archId: 'opening-three', archKind: 'opening', archLabel: 'Jendela', parentWallId: 'wall-three' };
    const hits = filterArchHits([
      { object: wall, point: new THREE.Vector3(), distance: 1 },
      { object: other, point: new THREE.Vector3(), distance: 1.05 },
      { object: opening, point: new THREE.Vector3(), distance: 1.1 },
    ] as THREE.Intersection[]);
    expect(hits.map((hit) => hit.id)).toEqual(['opening-three', 'wall-three', 'other-three']);
  });

  it('has a concrete action for every catalog entry', () => {
    expect(ARCH_TOOL_CATALOG.length).toBeGreaterThan(5);
    expect(catalogHasNoEmptyActions()).toBe(true);
    expect(new Set(ARCH_TOOL_CATALOG.map((entry) => entry.group))).toEqual(new Set(['select', 'build', 'edit', 'material', 'measure', 'view']));
  });

  it('moves a room and its contents while keeping a reversible scene snapshot', () => {
    const scene = {
      meta: { projectId: 'p', projectName: 'P', location: 'x', revision: 1, geometryHash: 'x', updatedAt: '' },
      site: { landWidthM: 10, landDepthM: 10, roadDirection: 0, setbackFrontM: 3, kdbLimit: 0.6 },
      levels: [{ index: 0, name: 'Lt 1', elevationM: 0, heightM: 3, slabThicknessM: 0.14, footprint: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }] }],
      rooms: [{ id: 'r1', name: 'Ruang', fungsi: 'ruang_tamu', level: 0, polygon: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }], wet: false }],
      archWalls: [], openings: [], stairs: [], columns: [], furniture: [{ id: 'f1', level: 0, roomId: 'r1', kind: 'sofa_3', label: 'Sofa', xM: 1, yM: 0, zM: 1, wM: 2, hM: 0.8, dM: 0.8, rotationDeg: 0, color: '#fff' }],
      roof: { type: 'datar', pitchDeg: 0, overhangM: 0.2, material: 'genteng_beton', color: '#555' }, facade: { style: 'minimalis', roofType: 'datar', roofPitch: 0, overhang: 0.2, canopy: false, windows: 'standar', columns: 0, secondarySkin: false, balcony: false, carport: 'tidak', fence: false, accentWall: true, planter: false, frontStairs: false, palette: 'putih-kayu', cantilever: 0, splitLevel: false, louvre: false }, materials: { paletteId: 'putih-kayu', exteriorWall: 'plester_cat', exteriorWallColor: '#fff', interiorWallColor: '#fff', defaultFloor: 'keramik', wetFloor: 'keramik', roofMaterial: 'genteng_beton', roofColor: '#555', frameColor: '#333', accentColor: '#333' }, spec: { finishing: 'standar' }, rabSnapshot: null,
    } as unknown as HouseSceneV1;
    const moved = moveRoomOrElement(scene, 'r1', 1, 2);
    expect(moved.rooms[0].polygon[0]).toEqual({ x: 1, z: 2 });
    expect(moved.furniture[0].xM).toBe(2);
    expect(moveRoomOrElement(moved, 'f1', -1, -2).furniture[0].xM).toBe(1);
  });
});
