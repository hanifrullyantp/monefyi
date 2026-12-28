import { describe, expect, it } from 'vitest';
import { briefToWizardInput, DEFAULT_ROOM_BRIEF } from '../src/ai/room-brief';
import { commitGeneratedLayout } from '../src/engine/commit-layout';
import { generateLayout, planLayout } from '../src/engine/layout-generator';
import { offsetOnWall } from '../src/engine/walls';
import { DEFAULT_SETTINGS } from '../src/lib/constants';
import { useStore } from '../src/store';

describe('Wizard dapur Wave 5', () => {
  it('mempertahankan posisi manual Sink dan Kompor dari diagram sampai layout store', () => {
    const input = briefToWizardInput({ ...DEFAULT_ROOM_BRIEF, fridge: false });
    input.shape = 'L';
    input.lengths = { ...input.lengths, back: 510, left: 400 };
    input.sink = { enabled: true, wallId: 'back', fromCorner: 117.3 };
    input.cooktop = { enabled: true, wallId: 'back', fromCorner: 217.4 };
    input.manualAppliancePlacement = true;
    const plan = planLayout(input);
    const initial = useStore.getState();
    try {
      commitGeneratedLayout(input);
      for (const [type, expected] of [['sink_base', 1173], ['cooktop_base', 2174]] as const) {
        const slot = plan.slots.find((entry) => entry.type === type)!;
        const wall = plan.walls.find((entry) => entry.id === slot.wallId)!;
        const placed = useStore.getState().items.find((item) => item.type === type)!;
        expect(slot.offset).toBe(expected);
        expect(placed.wallId).toBe(wall.id);
        expect(offsetOnWall(wall, placed.position.x, placed.position.z) - placed.dims.w / 2).toBeCloseTo(expected);
      }
    } finally {
      useStore.setState(initial, true);
    }
  });

  it('menghormati toggle kulkas dan menempatkan microwave hanya sekali', () => {
    const input = briefToWizardInput({ ...DEFAULT_ROOM_BRIEF, fridge: false });
    input.options.microwave = true;
    const generate = () => generateLayout(input, DEFAULT_SETTINGS).items;
    const noTall = generate();
    expect(noTall.some((item) => item.type === 'fridge')).toBe(false);
    expect(noTall.filter((item) => item.config?.upperAppliance === 'microwave')).toHaveLength(1);
    input.electronic = { enabled: true, wallId: 'back', fromCorner: 100 };
    const withTall = generate();
    expect(withTall.filter((item) => item.type === 'electronic' && item.config?.slot2 === 'microwave')).toHaveLength(1);
    expect(withTall.some((item) => item.config?.upperAppliance === 'microwave')).toBe(false);
    input.options.microwave = false;
    expect(generate().some((item) => item.config?.slot2 === 'microwave')).toBe(false);
  });
});
