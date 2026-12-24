import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyExplodeParts, explodedPartPosition, explodeHouseOffset, withTemporaryVisibility } from '../src/engine/animation';

describe('explode transforms', () => {
  it.each([0, 90, 180, 270])('moves cabinet parts in local axes at %d degrees and restores base', (rotation) => {
    const position = new THREE.Vector3(0, 0, 0);
    const parts = [{ position, localAxis: new THREE.Vector3(0, 0, 1), amount: 10 }];
    applyExplodeParts(parts, 1, rotation);
    expect(position.distanceTo(explodedPartPosition(new THREE.Vector3(), new THREE.Vector3(0, 0, 1), 10, rotation))).toBeLessThan(1e-6);
    applyExplodeParts(parts, 0, rotation);
    expect(position.length()).toBe(0);
  });

  it('separates house floors and roof only vertically', () => {
    expect(explodeHouseOffset(0, 0, 800)).toBe(0);
    expect(explodeHouseOffset(1, 0, 800)).toBe(800);
    expect(explodeHouseOffset(2, 1, 800)).toBe(800);
    expect(explodeHouseOffset(1, 1, 800, true)).toBe(1600);
    const floorPosition = new THREE.Vector3(120, 0, -80);
    const base = floorPosition.clone();
    floorPosition.y += explodeHouseOffset(1, 0, 800);
    expect(floorPosition.x).toBe(base.x);
    expect(floorPosition.z).toBe(base.z);
    expect(floorPosition.y).toBe(base.y + 800);
  });

  it('restores visibility after a presentation capture succeeds or throws', () => {
    const grid = new THREE.Object3D(); grid.visible = true;
    const highlight = new THREE.Object3D(); highlight.visible = false;
    expect(withTemporaryVisibility([grid, highlight], false, () => [grid.visible, highlight.visible])).toEqual([false, false]);
    expect(grid.visible).toBe(true);
    expect(highlight.visible).toBe(false);
    expect(() => withTemporaryVisibility([grid, highlight], false, () => { throw new Error('capture'); })).toThrow('capture');
    expect(grid.visible).toBe(true);
    expect(highlight.visible).toBe(false);
  });
});
