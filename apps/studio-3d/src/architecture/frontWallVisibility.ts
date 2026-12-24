import type { ArchWall } from './contract';
import type * as THREE from 'three';

export interface Direction2D { x: number; z: number }

export function wallNormal2D(wall: Pick<ArchWall, 'start' | 'end'>): Direction2D {
  const dx = wall.end.x - wall.start.x;
  const dz = wall.end.z - wall.start.z;
  const length = Math.hypot(dx, dz) || 1;
  return { x: -dz / length, z: dx / length };
}

export function wallFacesCamera(normal: Direction2D, cameraDirection: Direction2D): boolean {
  const cameraLength = Math.hypot(cameraDirection.x, cameraDirection.z) || 1;
  return normal.x * cameraDirection.x + normal.z * cameraDirection.z > 0.05 * cameraLength;
}

export function frontWallIdsForCamera(
  walls: readonly Pick<ArchWall, 'id' | 'interior' | 'start' | 'end'>[],
  cameraDirection: Direction2D,
): Set<string> {
  return new Set(walls.filter((wall) => !wall.interior && wallFacesCamera(wallNormal2D(wall), cameraDirection)).map((wall) => wall.id));
}

export function hideAndRemember(objects: readonly THREE.Object3D[], backup: Map<THREE.Object3D, boolean>): void {
  for (const object of objects) {
    if (!backup.has(object)) backup.set(object, object.visible);
    object.visible = false;
  }
}

export function restoreVisibility(backup: Map<THREE.Object3D, boolean>): void {
  for (const [object, visible] of backup) object.visible = visible;
  backup.clear();
}
