import { describe, expect, it } from 'vitest';
import { buildPapanPanels } from '../src/production/engine-papan';
import { DEFAULT_LED, DEFAULT_MATERIALS, DEFAULT_SETTINGS } from '../src/lib/constants';
import type { Item } from '../src/types';

function corner(overrides: Partial<Item['config']> = {}): Item {
  return {
    id: 'corner-production',
    name: 'Corner production',
    type: 'corner_base',
    wallId: null,
    orderIndex: 0,
    position: { x: 0, y: 0, z: 0 },
    rotationY: 0,
    dims: { w: 900, h: 850, d: 900 },
    materials: DEFAULT_MATERIALS,
    config: { cornerDoorStyle: 'open_corner', ...overrides },
    led: DEFAULT_LED,
    visible: true,
    locked: false,
    colorLabel: null,
    createdAt: '',
  };
}

describe('Kitchen production parity', () => {
  it('keeps open corner doors absent and emits the configured L shelves', () => {
    const panels = buildPapanPanels(corner({ shelfCount: 2 }), DEFAULT_SETTINGS, 'corner');
    expect(panels.filter((panel) => panel.kind === 'door')).toHaveLength(0);
    expect(panels.filter((panel) => panel.kind === 'shelf')).toHaveLength(4);
  });
});
