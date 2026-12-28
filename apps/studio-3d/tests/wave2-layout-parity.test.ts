import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/lib/constants';
import { generateLayout, planLayout } from '../src/engine/layout-generator';
import { offsetOnWall } from '../src/engine/walls';
import type { KitchenShape, WizardInput } from '../src/types';

function input(shape: KitchenShape): WizardInput {
  const wallId = shape === 'I' || shape === 'G' ? 'back' : 'back';
  return {
    shape, structurePreset: 'full-plafon',
    lengths: { left: 280, back: 420, right: 280, front: 420 },
    island: false, islandDims: { w: 150, d: 90 }, islandPos: null,
    sink: { enabled: true, wallId, fromCorner: 120 },
    cooktop: { enabled: true, wallId, fromCorner: 240 },
    fridge: { enabled: true, wallId, fromCorner: 0 },
    electronic: { enabled: false, wallId, fromCorner: 300 },
    options: { magiccom: true, dispenser: false, microwave: true, bar: false, dishRack: true, spiceRack: true, gasRack: true },
    style: 'scandi', material: { doorMaterial: 'HPL', doorColor: '#C9A97A', bodyFollowsDoor: false, bodyColor: '#F5F5F3', countertop: 'marble_putih', handleType: 'gola', handleColor: '#1A1A1A', led: true },
  };
}

describe('Wave 2 layout planning parity', () => {
  it.each(['I', 'L', 'U', 'G'] as const)('matches planned offsets in generated 3D for shape %s', (shape) => {
    const wizard = input(shape);
    const plan = planLayout(wizard);
    const generated = generateLayout(wizard, DEFAULT_SETTINGS);
    for (const slot of plan.slots.filter((entry) => ['sink', 'cooktop', 'fridge'].includes(entry.key))) {
      const item = generated.items.find((entry) => entry.name === (slot.key === 'sink' ? 'Sink Cabinet 80cm' : slot.key === 'cooktop' ? 'Cooktop Cabinet' : 'Kulkas Side-by-Side'));
      expect(item, slot.key).toBeDefined();
      const wall = plan.walls.find((entry) => entry.id === slot.wallId)!;
      const projected = offsetOnWall(wall, item!.position!.x, item!.position!.z) - slot.w / 2;
      expect(projected).toBeCloseTo(slot.offset, 0);
    }
    expect(plan.slots.some((slot) => slot.key.startsWith('corner-base-'))).toBe(shape === 'L' || shape === 'U');
  });

  it('preserves zero and reports lengths too short for the requested appliance', () => {
    const wizard = input('I');
    wizard.lengths.back = 0;
    wizard.fridge.fromCorner = 0;
    const plan = planLayout(wizard);
    expect(plan.warnings.length).toBeGreaterThan(0);
    expect(wizard.fridge.fromCorner).toBe(0);
  });
});
