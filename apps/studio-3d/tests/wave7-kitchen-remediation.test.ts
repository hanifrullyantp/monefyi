import { describe, expect, it } from 'vitest';
import { briefToWizardInput, DEFAULT_ROOM_BRIEF } from '../src/ai/room-brief';
import { planLayout } from '../src/engine/layout-generator';
import { buildCabinetFrameLocal } from '../src/production/cabinetFrameLocal';
import { DEFAULT_SETTINGS } from '../src/lib/constants';
import type { Item } from '../src/types';

describe('WAVE 7 kitchen remediation', () => {
  it('menghabiskan celah layout dengan filler tanpa menyisakan ruang kecil', () => {
    const input = briefToWizardInput({ ...DEFAULT_ROOM_BRIEF, fridge: false });
    input.shape = 'I';
    input.lengths = { ...input.lengths, back: 503 };
    input.sink = { enabled: true, wallId: 'back', fromCorner: 0 };
    const plan = planLayout(input);
    const slots = plan.slots.filter((slot) => slot.wallId === 'back' && slot.row === 'base');
    const end = Math.max(...slots.map((slot) => slot.offset + slot.w));
    expect(end).toBe(5030);
    expect(slots.every((slot) => slot.w > 0)).toBe(true);
  });

  it('mempertahankan posisi appliance manual dari sisi kiri dinding', () => {
    const input = briefToWizardInput({ ...DEFAULT_ROOM_BRIEF, fridge: true });
    input.shape = 'I';
    input.manualAppliancePlacement = true;
    input.fridge = { enabled: true, wallId: 'back', fromCorner: 87 };
    const fridge = planLayout(input).slots.find((slot) => slot.type === 'fridge');
    expect(fridge?.offset).toBe(870);
  });

  it('membuat rangka corner hollow dengan rel luar dua kaki L dan ACP', () => {
    const item = {
      id: 'wave7-corner', type: 'corner_base', dims: { w: 900, h: 850, d: 900 },
      name: 'Corner', wallId: 'back', orderIndex: 0, position: { x: 0, y: 0, z: 0 }, rotationY: 0,
      materials: { doorMaterial: 'HPL', doorColor: '#fff', bodyColor: '#eee', handleColor: '#111', countertop: 'granit_hitam', handleType: 'gola' },
      config: {}, visible: true,
    } as unknown as Item;
    const parts = buildCabinetFrameLocal([item], DEFAULT_SETTINGS, undefined, { construction: 'hollow_acp' });
    expect(parts.some((part) => part.role === 'cornerRail' && part.box.sx === 900)).toBe(true);
    expect(parts.some((part) => part.role === 'cornerRail' && part.box.sz === 900)).toBe(true);
    expect(parts.some((part) => part.material === 'hollow_acp')).toBe(true);
  });
});
