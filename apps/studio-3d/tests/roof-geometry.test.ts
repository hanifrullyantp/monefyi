import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { generateArchitecturalHouse, insetPolygon2D, pointInPoly2D } from '../src/architecture/geometry';
import { buildHouseArchitectureGroup } from '../src/architecture/meshes';
import { buildRoofSurfaceTriangles, chebyshevDistanceToBoundary } from '../src/architecture/roofGeometry';

const BOX = [{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 5 }, { x: 0, z: 5 }];
const L = [{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 3 }, { x: 4, z: 3 }, { x: 4, z: 7 }, { x: 0, z: 7 }];
const U = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 7 }, { x: 7, z: 7 }, { x: 7, z: 3 }, { x: 3, z: 3 }, { x: 3, z: 7 }, { x: 0, z: 7 }];
const TYPES = ['limasan', 'perisai', 'pelana', 'sandar', 'datar'] as const;

function makeScene(footprint: typeof BOX, roofType: (typeof TYPES)[number]) {
  const scene = generateArchitecturalHouse({ areaM2: 40, floors: 1, bedrooms: 1, bathrooms: 1, roofType });
  scene.levels[0].footprint = footprint;
  scene.roof = { ...scene.roof, type: roofType, pitchDeg: 28, overhangM: 0.6 };
  scene.facade = { ...scene.facade, roofType, roofPitch: 28, overhang: 0.6 };
  return scene;
}

function coverMeshes(group: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  group.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh && mesh.userData.archId === 'roof' && mesh.userData.roofCover === true) out.push(mesh);
  });
  return out;
}

function rayHitsCover(group: THREE.Object3D, x: number, z: number): boolean {
  group.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(x * 1000, 10000, z * 1000), new THREE.Vector3(0, -1, 0));
  return ray.intersectObjects(coverMeshes(group), true).length > 0;
}

function rayHeight(group: THREE.Object3D, x: number, z: number): number | null {
  group.updateMatrixWorld(true);
  const hits = new THREE.Raycaster(new THREE.Vector3(x * 1000, 10000, z * 1000), new THREE.Vector3(0, -1, 0)).intersectObjects(coverMeshes(group), true);
  return hits[0]?.point.y ?? null;
}

function grid(poly: { x: number; z: number }[], step = 0.25): [number, number][] {
  const minX = Math.min(...poly.map((p) => p.x));
  const maxX = Math.max(...poly.map((p) => p.x));
  const minZ = Math.min(...poly.map((p) => p.z));
  const maxZ = Math.max(...poly.map((p) => p.z));
  const points: [number, number][] = [];
  for (let x = minX + step / 2; x < maxX; x += step) {
    for (let z = minZ + step / 2; z < maxZ; z += step) {
      if (pointInPoly2D(x, z, poly)) points.push([x, z]);
    }
  }
  return points;
}

describe('roof cover raycast geometry', () => {
  it('covers every 0.25 m grid point in Box/L/U for all five roof types', () => {
    for (const footprint of [BOX, L, U]) {
      for (const roofType of TYPES) {
        const built = buildHouseArchitectureGroup(makeScene(footprint, roofType));
        for (const [x, z] of grid(footprint)) expect(rayHitsCover(built.group, x, z), `${roofType} @ ${x},${z}`).toBe(true);
        built.dispose();
      }
    }
  }, 60000);

  it('leaves the U courtyard outside the eave cover', () => {
    for (const roofType of TYPES) {
      const scene = makeScene(U, roofType);
      const built = buildHouseArchitectureGroup(scene);
      for (const [x, z] of [[5, 5], [5, 4], [4.5, 5.5]] as [number, number][]) {
        expect(rayHitsCover(built.group, x, z), `${roofType} courtyard @ ${x},${z}`).toBe(false);
      }
      built.dispose();
    }
  }, 30000);

  it('measures the expected square hip peak and creates a continuous height field', () => {
    const scene = makeScene(BOX, 'limasan');
    const built = buildHouseArchitectureGroup(scene);
    const covers = coverMeshes(built.group);
    const ys = covers.flatMap((mesh) => {
      const position = mesh.geometry.getAttribute('position');
      const values: number[] = [];
      for (let i = 0; i < position.count; i++) values.push(position.getY(i) + mesh.position.y);
      return values;
    });
    const baseY = scene.levels[0].heightM * 1000 + scene.levels[0].elevationM * 1000;
    const measuredRise = Math.max(...ys) - baseY;
    expect(measuredRise).toBeCloseTo(3.1 * Math.tan((28 * Math.PI) / 180) * 1000, -1);

    const triangles = buildRoofSurfaceTriangles(BOX, insetPolygon2D(BOX, -0.6)!, 28, 'hip');
    const vertexHeights = new Map<string, number[]>();
    for (const triangle of triangles) for (const [p, h] of [[triangle.a, triangle.heightA], [triangle.b, triangle.heightB], [triangle.c, triangle.heightC]] as const) {
      const key = `${p.x.toFixed(5)}:${p.z.toFixed(5)}`;
      vertexHeights.set(key, [...(vertexHeights.get(key) ?? []), h]);
    }
    for (const heights of vertexHeights.values()) expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1e-3);
    built.dispose();
  });

  it('matches exact Chebyshev height on L, includes overhang, keeps flat constant, and closes interior edges', () => {
    const eave = insetPolygon2D(L, -0.6)!;
    const scene = makeScene(L, 'limasan');
    const built = buildHouseArchitectureGroup(scene);
    const baseY = scene.levels[0].heightM * 1000;
    let maxError = 0;
    for (let x = 0.1; x < 8; x += 0.1) for (let z = 0.1; z < 7; z += 0.1) {
      if (!pointInPoly2D(x, z, L)) continue;
      const actual = rayHeight(built.group, x, z);
      const expected = baseY + chebyshevDistanceToBoundary({ x, z }, eave) * Math.tan((28 * Math.PI) / 180) * 1000;
      if (actual !== null) maxError = Math.max(maxError, Math.abs(actual - expected));
    }
    expect(maxError).toBeLessThanOrEqual(1);
    expect(rayHitsCover(built.group, -0.3, 1.5)).toBe(true);
    expect(rayHitsCover(built.group, -0.7, 1.5)).toBe(false);
    built.dispose();

    const flat = makeScene(L, 'datar');
    const flatBuilt = buildHouseArchitectureGroup(flat);
    const flatHeights = grid(L).map(([x, z]) => rayHeight(flatBuilt.group, x, z)).filter((v): v is number => v !== null);
    expect(Math.max(...flatHeights) - Math.min(...flatHeights)).toBeLessThan(1e-3);
    flatBuilt.dispose();

    const triangles = buildRoofSurfaceTriangles(L, eave, 28, 'hip');
    const edges = new Map<string, number>();
    for (const t of triangles) for (const [a, b] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) {
      const key = [a, b].sort((u, v) => `${u.x.toFixed(5)}:${u.z.toFixed(5)}`.localeCompare(`${v.x.toFixed(5)}:${v.z.toFixed(5)}`)).map((p) => `${p.x.toFixed(5)}:${p.z.toFixed(5)}`).join('|');
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
    expect([...edges.values()].filter((count) => count === 1).length).toBeGreaterThan(0);
  }, 30000);
});
