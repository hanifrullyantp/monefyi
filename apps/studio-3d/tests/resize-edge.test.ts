import { describe, expect, it } from 'vitest';
import { resizeEdge, wallVec } from '../src/engine/walls';
import type { Item, Wall } from '../src/types';

const wall: Wall = { id: 'left', name: 'Dinding Kiri', start: { x: 0, z: 0 }, end: { x: 3000, z: 0 } };

function item(id: string, offset: number, width: number): Item {
  return {
    id, name: id, type: 'base', wallId: wall.id, orderIndex: offset,
    position: { x: offset + width / 2, y: 0, z: 300 }, rotationY: 0,
    dims: { w: width, h: 800, d: 600 }, visible: true, locked: false,
    config: { doorCount: 1 }, materials: {} as Item['materials'], led: {} as Item['led'],
  } as Item;
}

function interval(entry: Item) {
  const center = wallVec(wall).dir.x * entry.position.x + wallVec(wall).dir.z * entry.position.z;
  return [center - entry.dims.w / 2, center + entry.dims.w / 2];
}

describe('resizeEdge', () => {
  it('resizes to the adjacent cabinet while preserving the neighbor and other gaps', () => {
    const left = item('left', 0, 600);
    const target = item('target', 700, 600);
    const right = item('right', 1500, 600);
    const items = [left, target, right];
    const patch = resizeEdge(items, wall, target.id, 'start', -95);
    const resized = { ...target, ...patch, dims: { ...target.dims, ...patch.dims }, position: { ...target.position, ...patch.position } } as Item;
    expect(interval(left)).toEqual([0, 600]);
    expect(interval(right)).toEqual([1500, 2100]);
    expect(interval(resized)).toEqual([610, 1300]);
    expect(interval(resized)[1]).toBeLessThan(interval(right)[0]);
    expect(interval(right)[0] - interval(resized)[1]).toBe(200);
  });

  it('keeps the unedited edge fixed and clamps to minimum width', () => {
    const target = item('target', 500, 600);
    const before = interval(target);
    const patch = resizeEdge([target], wall, target.id, 'end', -2000);
    const resized = { ...target, ...patch, dims: { ...target.dims, ...patch.dims }, position: { ...target.position, ...patch.position } } as Item;
    expect(interval(resized)[0]).toBe(before[0]);
    expect(resized.dims.w).toBe(150);
  });
});
