import * as THREE from 'three';
import { buildRoofSurfaceTriangles, type RoofSurfaceTriangle } from './roofGeometry';
import type { HouseSceneV1, Pt2D } from './contract';

const MM = 1000;
const CLEARANCE_M = 0.01;

type RoofTruss = { id: string; start: Pt2D; end: Pt2D; elevationZ: number; level: number; profile: string; wingId: string };
type StructuralGraph = { roofTrusses: RoofTruss[] };

export interface RoofTrussBuild {
  group: THREE.Group;
  meshCount: number;
  pointCount: number;
  dispose: () => void;
}

function graphOf(scene: HouseSceneV1 | Record<string, unknown>): StructuralGraph | null {
  const graph = (scene as { structural?: unknown }).structural;
  if (!graph || typeof graph !== 'object' || !Array.isArray((graph as StructuralGraph).roofTrusses)) return null;
  return graph as StructuralGraph;
}

function pointInTriangle(point: Pt2D, triangle: RoofSurfaceTriangle): boolean {
  const d = (a: Pt2D, b: Pt2D, c: Pt2D) => a.x * (b.z - c.z) + b.x * (c.z - a.z) + c.x * (a.z - b.z);
  const denominator = d(triangle.a, triangle.b, triangle.c);
  if (Math.abs(denominator) < 1e-8) return false;
  const u = d(point, triangle.b, triangle.c) / denominator;
  const v = d(triangle.a, point, triangle.c) / denominator;
  const w = 1 - u - v;
  return u >= -1e-6 && v >= -1e-6 && w >= -1e-6;
}

function surfaceHeight(point: Pt2D, triangles: RoofSurfaceTriangle[], baseY: number): number {
  for (const triangle of triangles) {
    if (!pointInTriangle(point, triangle)) continue;
    const d = (a: Pt2D, b: Pt2D, c: Pt2D) => a.x * (b.z - c.z) + b.x * (c.z - a.z) + c.x * (a.z - b.z);
    const denominator = d(triangle.a, triangle.b, triangle.c);
    const u = d(point, triangle.b, triangle.c) / denominator;
    const v = d(triangle.a, point, triangle.c) / denominator;
    const w = 1 - u - v;
    return baseY + u * triangle.heightA + v * triangle.heightB + w * triangle.heightC;
  }
  return baseY;
}

function material(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.58, metalness: 0.35 });
}

function addMember(group: THREE.Group, id: string, start: THREE.Vector3, end: THREE.Vector3, mat: THREE.Material): void {
  const direction = end.clone().sub(start);
  const length = Math.max(1, direction.length());
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, length, 8), mat);
  mesh.position.copy(start.clone().add(end).multiplyScalar(0.5));
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.userData.archId = id;
  mesh.userData.archKind = 'roofTruss';
  mesh.userData.archLabel = 'Kuda-kuda C75';
  mesh.userData.engineeringLayer = 'trusses';
  group.add(mesh);
}

export function buildRoofTrussGroup(scene: HouseSceneV1 | Record<string, unknown>): RoofTrussBuild {
  const group = new THREE.Group();
  group.name = 'engineering-trusses';
  group.userData.engineeringLayer = 'trusses';
  if (scene instanceof Object && 'roof' in scene && (scene as HouseSceneV1).roof.type === 'datar') {
    return { group, meshCount: 0, pointCount: 0, dispose: () => group.clear() };
  }
  const graph = graphOf(scene);
  const source = scene as HouseSceneV1;
  const top = source.levels?.[source.levels.length - 1];
  if (!graph || !top) return { group, meshCount: 0, pointCount: 0, dispose: () => group.clear() };
  const mode = source.roof.type === 'pelana' ? 'gable' : source.roof.type === 'sandar' ? 'shed' : 'hip';
  const overhang = source.roof.overhangM;
  const eave = overhang > 0 ? source.levels[top.index]?.footprint ?? top.footprint : top.footprint;
  const triangles = buildRoofSurfaceTriangles(top.footprint, eave, source.roof.pitchDeg, mode);
  const mat = material();
  let pointCount = 0;
  const surfaceChecks: Array<{ yM: number; roofY: number }> = [];
  for (const truss of graph.roofTrusses) {
    const baseY = truss.elevationZ;
    const startPoint = { x: truss.start.x, z: truss.start.z };
    const endPoint = { x: truss.end.x, z: truss.end.z };
    const startSurface = surfaceHeight(startPoint, triangles, baseY);
    const endSurface = surfaceHeight(endPoint, triangles, baseY);
    const startY = Math.min(startSurface, baseY + Math.max(0, source.roof.pitchDeg > 0 ? 0.12 : 0)) - CLEARANCE_M;
    const endY = Math.min(endSurface, baseY + Math.max(0, source.roof.pitchDeg > 0 ? 0.12 : 0)) - CLEARANCE_M;
    const start = new THREE.Vector3(truss.start.x * MM, startY * MM, truss.start.z * MM);
    const end = new THREE.Vector3(truss.end.x * MM, endY * MM, truss.end.z * MM);
    const midpoint = start.clone().add(end).multiplyScalar(0.5);
    const roofPeak = Math.min(surfaceHeight({ x: (truss.start.x + truss.end.x) / 2, z: (truss.start.z + truss.end.z) / 2 }, triangles, baseY), Math.max(startY, endY) + Math.max(0.12, Math.abs(startY - endY) + 0.12)) - CLEARANCE_M;
    const peak = new THREE.Vector3(midpoint.x, roofPeak * MM, midpoint.z);
    surfaceChecks.push(
      { yM: startY, roofY: startSurface },
      { yM: endY, roofY: endSurface },
      { yM: roofPeak, roofY: surfaceHeight({ x: (truss.start.x + truss.end.x) / 2, z: (truss.start.z + truss.end.z) / 2 }, triangles, baseY) },
    );
    addMember(group, `${truss.id}:bottom`, start, end, mat);
    addMember(group, `${truss.id}:top-a`, start, peak, mat);
    addMember(group, `${truss.id}:top-b`, peak, end, mat);
    addMember(group, `${truss.id}:web`, start.clone().lerp(end, 0.5).setY((Math.min(startY, endY) + roofPeak) * MM), peak, mat);
    pointCount += 4;
  }
  group.userData.pointCount = pointCount;
  group.userData.surfaceChecks = surfaceChecks;
  return {
    group,
    meshCount: group.children.length,
    pointCount,
    dispose: () => {
      const materials = new Set<THREE.Material>();
      group.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        materials.add(mesh.material as THREE.Material);
      });
      materials.forEach((current) => current.dispose());
      group.clear();
    },
  };
}
