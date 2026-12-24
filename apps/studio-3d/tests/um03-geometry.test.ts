import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/lib/constants';
import { genBase, genWall } from '../src/generators/cabinets';
import { genCorner } from '../src/generators/corner';
import { genGasRack } from '../src/generators/accessories';
import { MatCache, matsFor } from '../src/generators/common';
import type { Item, Materials } from '../src/types';

const materials = (toeKickFollowsDoor = true): Materials => ({
  doorMaterial: 'Duco', doorColor: '#C9A97A', bodyFollowsDoor: false, bodyColor: '#F2F2F0',
  sidesFollowDoor: true, toeKickFollowsDoor, toeKickColor: '#6B7280', handleColor: '#1A1A1A',
  handleType: 'bar', handleLength: 128, handlePosition: 'top', softClose: true,
});

function item(type: Item['type'], dims: Item['dims'], config: Item['config'] = {}, mats = materials()): Item {
  return {
    id: type, name: type, type, wallId: null, orderIndex: 0, position: { x: 0, y: 0, z: 0 }, rotationY: 0,
    dims, materials: mats, config, led: { underCabinet: false, insideUpper: false, insideBase: false, plinth: false, temperature: 4000, trigger: 'always', intensity: 70 },
    visible: true, locked: false, colorLabel: null, createdAt: new Date(0).toISOString(),
  };
}

function ctx(items: Item[] = []) {
  return { cache: new MatCache(), settings: DEFAULT_SETTINGS, items, walls: [] };
}

function bounds(group: THREE.Object3D) {
  group.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(group);
}

function assertFinite(group: THREE.Object3D) {
  group.traverse((object) => {
    expect(Number.isFinite(object.position.x)).toBe(true);
    expect(Number.isFinite(object.position.y)).toBe(true);
    expect(Number.isFinite(object.position.z)).toBe(true);
    expect(Number.isFinite(object.rotation.x)).toBe(true);
    expect(Number.isFinite(object.rotation.y)).toBe(true);
    expect(Number.isFinite(object.rotation.z)).toBe(true);
  });
}

describe('UM-03 cabinet geometry', () => {
  it('builds two wall tiers with total wall height and aligns the deeper tier to the back', () => {
    const built = genWall(item('wall', { w: 800, h: 930, d: 330 }, {
      wallTier1HeightMm: 580, wallTier2HeightMm: 350, wallTier2DepthMm: 400,
    }), ctx());
    const box = bounds(built.group);
    expect(box.min.y).toBeCloseTo(0, 6);
    expect(box.max.y).toBeCloseTo(930, 6);
    const backs: number[] = [];
    built.group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry.parameters?.depth === 5) {
        mesh.updateMatrixWorld(true);
        backs.push(new THREE.Box3().setFromObject(mesh).max.z);
      }
    });
    expect(backs).toHaveLength(2);
    expect(backs[0]).toBeCloseTo(-160, 6);
    expect(backs[1]).toBeCloseTo(-160, 6);
    assertFinite(built.group);
  });

  it('keeps legacy wall geometry unchanged when no tier override is supplied', () => {
    const built = genWall(item('wall', { w: 800, h: 930, d: 330 }), ctx());
    const box = bounds(built.group);
    expect(box.min.z).toBeCloseTo(-165, 6);
    expect(box.max.z).toBeCloseTo(210, 6);
    expect(built.animatables).toHaveLength(2);
  });

  it('supports all gas access styles without creating invalid coordinates', () => {
    const cache = new MatCache();
    const mats = matsFor(cache, materials());
    for (const style of ['pull_out', 'swing_door', 'open_niche'] as const) {
      const built = genGasRack({ w: 600, h: 700, d: 600, mats, cache, handle: null, gasAccessStyle: style });
      let hasDoor = false;
      built.group.traverse((object) => { if (object.userData.isDoor) hasDoor = true; });
      expect(hasDoor).toBe(style !== 'open_niche');
      if (style === 'swing_door') {
        expect(built.animatables).toHaveLength(2);
        const hinge = built.animatables.find((animation) => animation.prop === 'rotation');
        const pullout = built.animatables.find((animation) => animation.prop === 'position');
        expect(hinge).toMatchObject({ prop: 'rotation', axis: 'y', closed: 0 });
        expect(hinge?.open).not.toBe(0);
        expect(pullout).toMatchObject({ prop: 'position', axis: 'z', closed: 0, open: 380 });
        expect(hinge?.obj).not.toBe(pullout?.obj);
      } else {
        expect(built.animatables).toHaveLength(style === 'open_niche' ? 0 : 1);
      }
      assertFinite(built.group);
    }
  });

  it('uses toeKickColor when toe kick does not follow the door', () => {
    const built = genBase(item('base', { w: 600, h: 850, d: 600 }, {}, materials(false)), ctx());
    const box = built.group.children.find((child) => (child as THREE.Mesh).isMesh && child.position.y === 50) as THREE.Mesh | undefined;
    expect(box?.material).toBeInstanceOf(THREE.Material);
    expect((box?.material as THREE.MeshStandardMaterial).color.getHexString()).toBe('6b7280');
  });

  it('renders open_corner with no door meshes and remains finite', () => {
    const built = genCorner(item('corner_wall', { w: 900, h: 850, d: 900 }, { cornerDoorStyle: 'open_corner' }), ctx());
    let doors = 0;
    built.group.traverse((object) => { if (object.userData.isDoor) doors += 1; });
    expect(doors).toBe(0);
    assertFinite(built.group);
  });
});
