import { describe, expect, it } from 'vitest';
import { frontWallIdsForCamera, hideAndRemember, restoreVisibility, wallFacesCamera, wallNormal2D } from '../src/architecture/frontWallVisibility';
import * as THREE from 'three';

describe('front wall visibility', () => {
  it('classifies walls from their normal and camera direction', () => {
    const wall = { id: 'south', interior: false, start: { x: 0, z: 0 }, end: { x: 4, z: 0 } };
    expect(wallNormal2D(wall)).toEqual({ x: -0, z: 1 });
    expect(wallFacesCamera(wallNormal2D(wall), { x: 0, z: 1 })).toBe(true);
    expect(wallFacesCamera(wallNormal2D(wall), { x: 0, z: -1 })).toBe(false);
    expect(frontWallIdsForCamera([wall, { ...wall, id: 'inside', interior: true }], { x: 0, z: 1 })).toEqual(new Set(['south']));
  });

  it('restores every visibility value after a temporary hide', () => {
    const first = new THREE.Object3D();
    const second = new THREE.Object3D();
    first.visible = true;
    second.visible = false;
    const backup = new Map<THREE.Object3D, boolean>();
    hideAndRemember([first, second], backup);
    expect(first.visible).toBe(false);
    expect(second.visible).toBe(false);
    restoreVisibility(backup);
    expect(first.visible).toBe(true);
    expect(second.visible).toBe(false);
    expect(backup.size).toBe(0);
  });
});
