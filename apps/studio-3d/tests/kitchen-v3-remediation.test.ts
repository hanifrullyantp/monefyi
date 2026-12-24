import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { genGasRack } from '../src/generators/accessories';
import { genCorner } from '../src/generators/corner';
import { MatCache, matsFor } from '../src/generators/common';
import { DEFAULT_MATERIALS, DEFAULT_SETTINGS } from '../src/lib/constants';
import type { Item } from '../src/types';

function gasOptions() {
  const cache = new MatCache();
  return {
    w: 600, h: 850, d: 600, cache, mats: matsFor(cache, { ...DEFAULT_MATERIALS, doorMaterial: 'Duco' }), handle: null,
    gasAccessStyle: 'swing_door' as const,
  };
}

function cornerItem(): Item {
  return {
    id: 'corner-v3', type: 'corner_base', name: 'Corner V3', dims: { w: 900, h: 850, d: 900 },
    wallId: null, position: { x: 0, y: 0, z: 0 }, rotationY: 0, visible: true, locked: false, createdAt: '',
    orderIndex: 0, materials: { ...DEFAULT_MATERIALS, doorMaterial: 'Duco', interiorColor: '#123456' },
    config: { cornerDoorStyle: 'open_corner' }, led: { ...DEFAULT_SETTINGS.led },
  };
}

describe('Kitchen V3 remediation', () => {
  it('returns both swing door and gas pullout animatables', () => {
    const built = genGasRack(gasOptions());
    expect(built.ownFront).toBe(true);
    expect(built.animatables).toHaveLength(2);
    expect(built.animatables.map((a) => a.prop)).toEqual(['rotation', 'position']);
  });

  it('open corner defaults to exactly one interior shelf and uses interior material', () => {
    const cache = new MatCache();
    const settings = { ...DEFAULT_SETTINGS, countertop: { ...DEFAULT_SETTINGS.countertop, type: 'quartz_white' as const, backsplash: false } };
    const built = genCorner(cornerItem(), { cache, settings, items: [], walls: [] });
    const shelves: THREE.Object3D[] = [];
    built.group.traverse((object) => { if (object.userData.isInteriorShelf) shelves.push(object); });
    expect(shelves).toHaveLength(1);
    const interiorColor = new THREE.Color('#123456').getHex();
    const matching = new Set<number>();
    built.group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.material instanceof THREE.MeshStandardMaterial && mesh.material.color.getHex() === interiorColor) matching.add(mesh.id);
    });
    expect(matching.size).toBe(3);
  });
});
