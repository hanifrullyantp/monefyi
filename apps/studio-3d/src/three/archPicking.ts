import * as THREE from 'three';

export interface ArchPickHit {
  id: string;
  kind: string;
  label: string;
  point: THREE.Vector3;
  distance: number;
}

export interface PickFilterOptions {
  clippingPlanes?: THREE.Plane[];
  glassIds?: ReadonlySet<string>;
  glassOpacity?: number;
}

/** Clipping distances must use the same world units as Raycaster intersection points. */
export function clippingPlanesInWorld(planes: THREE.Plane[], worldMatrix: THREE.Matrix4): THREE.Plane[] {
  return planes.map((plane) => plane.clone().applyMatrix4(worldMatrix));
}

function ancestorVisible(object: THREE.Object3D): boolean {
  for (let node: THREE.Object3D | null = object; node; node = node.parent) if (!node.visible) return false;
  return true;
}

function materialOpacity(object: THREE.Object3D): number {
  const material = (object as THREE.Mesh).material;
  if (!material) return 1;
  const list = Array.isArray(material) ? material : [material];
  return Math.min(...list.map((m) => m.opacity ?? 1));
}

function clipped(point: THREE.Vector3, planes: THREE.Plane[]): boolean {
  return planes.some((plane) => plane.distanceToPoint(point) < 0);
}

const COPLANAR_PRIORITY_DISTANCE = 0.3;

function archNode(object: THREE.Object3D): THREE.Object3D | null {
  let node: THREE.Object3D | null = object;
  while (node && !node.userData.archId) node = node.parent;
  return node;
}

function isOpeningOnWall(opening: THREE.Object3D, wall: THREE.Object3D): boolean {
  if (opening.userData.parentWallId === wall.userData.archId) return true;
  for (let node: THREE.Object3D | null = opening; node; node = node.parent) {
    if (node.userData.parentWallId === wall.userData.archId) return true;
  }
  for (let node = opening.parent; node; node = node.parent) {
    if (node === wall) return true;
    if (node.userData.archKind === 'wall' && node.userData.archId === wall.userData.archId) return true;
  }
  return false;
}

export function filterArchHits(
  hits: THREE.Intersection[],
  options: PickFilterOptions = {},
): ArchPickHit[] {
  const result: ArchPickHit[] = [];
  const seen = new Set<string>();
  const orderedHits = [...hits].sort((a, b) => a.distance - b.distance);
  for (let index = 0; index < orderedHits.length; index += 1) {
    const hit = orderedHits[index];
    const node = archNode(hit.object);
    if (node?.userData.archKind !== 'opening') continue;
    const wallIndex = orderedHits.findIndex((candidate) => {
      const candidateNode = archNode(candidate.object);
      return candidateNode?.userData.archKind === 'wall' && isOpeningOnWall(node, candidateNode);
    });
    if (wallIndex >= 0 && Math.abs(hit.distance - orderedHits[wallIndex].distance) <= COPLANAR_PRIORITY_DISTANCE && wallIndex < index) {
      const [openingHit] = orderedHits.splice(index, 1);
      orderedHits.splice(wallIndex, 0, openingHit);
    }
  }
  for (const hit of orderedHits) {
    const node = archNode(hit.object);
    const id = node?.userData.archId as string | undefined;
    const kind = node?.userData.archKind as string | undefined;
    if (!node || !id || !kind || seen.has(id) || !ancestorVisible(hit.object)) continue;
    const opacity = materialOpacity(hit.object);
    const isGlass = options.glassIds?.has(id) || kind === 'opening' && /kaca|jendela/i.test(String(node.userData.archLabel));
    if (opacity < 0.35 && !(isGlass && opacity >= (options.glassOpacity ?? 0.12))) continue;
    if (options.clippingPlanes?.length && clipped(hit.point, options.clippingPlanes)) continue;
    seen.add(id);
    result.push({ id, kind, label: String(node.userData.archLabel ?? id), point: hit.point.clone(), distance: hit.distance });
  }
  return result;
}

export function cyclePick<T extends { id: string }>(hits: T[], previousId: string | null): T | null {
  if (!hits.length) return null;
  const index = previousId ? hits.findIndex((hit) => hit.id === previousId) : -1;
  return hits[(index + 1 + hits.length) % hits.length] ?? null;
}

export function samePickPoint(a: { x: number; y: number } | null, b: { x: number; y: number }, radius = 6): boolean {
  return !!a && Math.hypot(a.x - b.x, a.y - b.y) <= radius;
}
