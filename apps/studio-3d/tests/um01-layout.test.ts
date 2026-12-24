import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/lib/constants';
import { relayoutWallItems, resolveLayoutSettings, wallBottomOf, wallHeightOf } from '../src/lib/cabinetLayout';
import { useStore } from '../src/store';
import type { Item } from '../src/types';

const wallItem: Item = {
  id: 'wall-1', name: 'Wall', type: 'wall', wallId: null, orderIndex: 0,
  position: { x: 0, y: 850, z: 0 }, rotationY: 0, dims: { w: 600, h: 1000, d: 330 },
  materials: { doorMaterial: 'HPL', doorColor: '#000000', bodyFollowsDoor: false, bodyColor: '#FFFFFF', sidesFollowDoor: true, toeKickFollowsDoor: true, handleColor: '#000000', handleType: 'bar', handleLength: 128, handlePosition: 'top', softClose: true },
  config: {}, led: { underCabinet: false, insideUpper: false, insideBase: false, plinth: false, temperature: 4000, trigger: 'always', intensity: 70 },
  visible: true, locked: false, colorLabel: null, createdAt: new Date(0).toISOString(),
};

describe('UM-01 cabinet layout invariant', () => {
  it('uses 620 mm for new defaults', () => {
    expect(DEFAULT_SETTINGS.wallGap).toBe(620);
    expect(DEFAULT_SETTINGS.countertop.backsplashHeight).toBe(600);
    expect(wallBottomOf(DEFAULT_SETTINGS)).toBe(1470);
    expect(wallHeightOf(DEFAULT_SETTINGS)).toBe(930);
  });

  it('keeps legacy wallGap=500 when loading settings', () => {
    const legacy = { ...DEFAULT_SETTINGS, wallGap: 500, countertop: { ...DEFAULT_SETTINGS.countertop, backsplashAuto: true } };
    const resolved = resolveLayoutSettings(legacy, {});
    expect(resolved.wallGap).toBe(500);
    expect(resolved.countertop.backsplashHeight).toBe(600);
  });

  it('relayouts wall, corner_wall, and hood items consistently', () => {
    const settings = resolveLayoutSettings(DEFAULT_SETTINGS, { wallGap: 700 });
    const items = relayoutWallItems([
      wallItem,
      { ...wallItem, id: 'corner', type: 'corner_wall' },
      { ...wallItem, id: 'hood', type: 'hood' },
      { ...wallItem, id: 'base', type: 'base' },
    ], settings);
    expect(settings.countertop.backsplashHeight).toBe(680);
    expect(items.slice(0, 3).map((item) => [item.position.y, item.dims.h])).toEqual([[1550, 850], [1550, 850], [1550, 850]]);
    expect(items[3]).toEqual(expect.objectContaining({ position: wallItem.position, dims: wallItem.dims }));
  });

  it('countertop thickness keeps backsplash and derives the new gap', () => {
    const settings = resolveLayoutSettings(DEFAULT_SETTINGS, { countertop: { thickness: 30 } });
    expect(settings.wallGap).toBe(630);
    expect(settings.countertop.backsplashHeight).toBe(600);
  });

  it('store public actions make one undo step for a relayout', () => {
    useStore.getState().newProject();
    useStore.getState().addItem({ type: 'wall', dims: { w: 600, h: 700, d: 330 }, wallId: null });
    const before = useStore.getState();
    const pastBefore = before.past.length;
    useStore.getState().setCountertop({ thickness: 30 });
    const changed = useStore.getState();
    expect(changed.settings.wallGap).toBe(630);
    expect(changed.items[0].position.y).toBe(1480);
    expect(changed.past.length).toBe(pastBefore + 1);
    useStore.getState().undo();
    expect(useStore.getState().settings.wallGap).toBe(620);
    expect(useStore.getState().items[0].position.y).toBe(1470);
  });
});
