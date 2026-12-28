import { describe, expect, it } from 'vitest';
import { briefToWizardInput, DEFAULT_ROOM_BRIEF } from '../src/ai/room-brief';
import { resolveWallSlots } from '../src/engine/layout-generator';
import { computeCountertopRuns } from '../src/generators/countertop';
import { buildCabinetFrameLocal } from '../src/production/cabinetFrameLocal';
import { DEFAULT_SETTINGS } from '../src/lib/constants';
import { placeOnWall } from '../src/engine/walls';
import { genCountertopRun } from '../src/generators/countertop';
import { MatCache } from '../src/generators/common';
import type { Item, Wall } from '../src/types';

describe('Wizard dan geometri Wave 6', () => {
  it('menonaktifkan appliance opsional secara default', () => {
    const input = briefToWizardInput(DEFAULT_ROOM_BRIEF);
    expect(input.options.magiccom).toBe(false);
    expect(input.options.microwave).toBe(false);
    expect(input.electronic.enabled).toBe(false);
  });

  it('mengemas appliance yang bertabrakan dan menjaga batas dinding', () => {
    const result = resolveWallSlots([
      { key: 'sink', offset: 300, w: 800 },
      { key: 'cooktop', offset: 350, w: 600 },
    ], 100, 1800);
    expect(result[0].offset).toBe(300);
    expect(result[1].offset).toBe(1100);
    expect(result[1].offset + result[1].w).toBeLessThanOrEqual(1800);
  });

  it('mempertahankan slot appliance yang sedang diseret dan menggeser appliance lain', () => {
    const result = resolveWallSlots([
      { key: 'sink', offset: 900, w: 800 },
      { key: 'cooktop', offset: 400, w: 600 },
    ], 100, 1800, 'sink');
    expect(result.find((slot) => slot.key === 'sink')?.offset).toBe(900);
    expect(result.find((slot) => slot.key === 'cooktop')?.offset).toBe(300);
  });

  it('memotong countertop di lokasi sink', () => {
    const wall: Wall = { id: 'back', name: 'Dinding belakang', start: { x: 0, z: 0 }, end: { x: 3000, z: 0 } };
    const item = (id: string, type: Item['type'], center: number, width: number): Item => {
      const position = placeOnWall(wall, center - width / 2, width, 600);
      return {
      id, type, dims: { w: width, h: 850, d: 600 }, name: id, wallId: wall.id, orderIndex: 0,
      position, rotationY: 0,
      materials: { doorMaterial: 'HPL', doorColor: '#ffffff', bodyColor: '#eeeeee', handleColor: '#111111', countertop: 'granit_hitam', handleType: 'gola' },
      config: {}, visible: true,
      };
    };
    const run = computeCountertopRuns([item('left', 'base', 500, 1000), item('sink', 'sink_base', 1500, 800), item('right', 'base', 2500, 1000)], [wall]).find((candidate) => candidate.cutouts?.length);
    expect(run.cutouts).toHaveLength(1);
    expect(run.cutouts?.[0].start).toBe(1160);
    expect(run.cutouts?.[0].end).toBe(1840);
    const mesh = genCountertopRun(run, DEFAULT_SETTINGS, new MatCache());
    const slabParts = mesh.children.filter((child) => child.userData.isSinkCutout !== true && child.userData.isBacksplash !== true);
    expect(slabParts.length).toBe(2);
    expect(mesh.children.some((child) => child.userData.isSinkCutout === true)).toBe(true);
  });

  it('membuat rangka kabinet sudut mengikuti dua kaki L', () => {
    const corner = {
      id: 'corner', type: 'corner_base', dims: { w: 900, h: 850, d: 900 }, name: 'Corner', wallId: 'back', orderIndex: 0,
      position: { x: 0, y: 0, z: 0 }, rotationY: 0,
      materials: { doorMaterial: 'HPL', doorColor: '#ffffff', bodyColor: '#eeeeee', handleColor: '#111111', countertop: 'granit_hitam', handleType: 'gola' },
      config: {}, visible: true,
    } as unknown as Item;
    const bars = buildCabinetFrameLocal([corner], DEFAULT_SETTINGS, undefined, { construction: 'hollow_acp' }).filter((part) => part.kind === 'bar');
    expect(bars.some((part) => part.role === 'cornerRail' && part.box.sx === 900)).toBe(true);
    expect(bars.some((part) => part.role === 'cornerRail' && part.box.sz === 900)).toBe(true);
  });
});
