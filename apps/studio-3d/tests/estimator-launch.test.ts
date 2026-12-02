import { describe, expect, it } from 'vitest';
import { compressToEncodedURIComponent } from 'lz-string';
import { generateLayout } from '../src/engine/layout-generator';
import { parseEstimatorWizard } from '../src/lib/estimator-launch';
import { wizardFromLegacyHash } from '../src/lib/share-link';
import { DEFAULT_SETTINGS } from '../src/lib/constants';
import type { WizardInput } from '../src/types';

const input: WizardInput = {
  shape: 'L',
  lengths: { left: 180, back: 240, right: 180, front: 240 },
  island: false,
  islandDims: { w: 140, d: 75 },
  sink: { enabled: true, wallId: 'back', fromCorner: 0 },
  cooktop: { enabled: true, wallId: 'back', fromCorner: 160 },
  fridge: { enabled: true, wallId: 'left', fromCorner: 0 },
  electronic: { enabled: false, wallId: 'left', fromCorner: 0 },
  options: {
    magiccom: false, dispenser: false, microwave: false, bar: false,
    dishRack: false, spiceRack: false, gasRack: true, wallCabinets: true, hood: true,
  },
  style: null,
  material: {
    doorMaterial: 'HPL', doorColor: '#C9A97A', bodyFollowsDoor: false, bodyColor: '#F5F5F3',
    countertop: 'granit_hitam', handleType: 'gola', handleColor: '#1A1A1A', led: false,
  },
};

describe('muatan wizard estimator', () => {
  it('membaca hash wizard dan menolak proyek biasa', () => {
    const payload = {
      app: '3d-intero', kind: 'wizard', version: 1, projectName: 'Dapur Ibu Ani',
      clientName: 'Ani', notes: '', ceilingCm: 240, input,
    };
    const hash = `#s=edit.${compressToEncodedURIComponent(JSON.stringify(payload))}`;
    const launch = wizardFromLegacyHash(hash);
    expect(launch?.projectName).toBe('Dapur Ibu Ani');
    expect(launch?.input.sink.enabled).toBe(true);
    expect(parseEstimatorWizard({ projectName: 'Biasa', cabinets: [], walls: [] })).toBeNull();
  });

  it('mesin layout menaruh kabinet di dinding dan menghormati baris atas yang tidak dibeli', () => {
    const withWall = generateLayout(input, DEFAULT_SETTINGS);
    expect(withWall.walls.map((w) => w.id)).toEqual(['left', 'back']);
    expect(withWall.items.some((i) => i.type === 'sink_base')).toBe(true);
    expect(withWall.items.some((i) => i.type === 'wall' || i.type === 'corner_wall')).toBe(true);

    const baseOnly = generateLayout({ ...input, options: { ...input.options, wallCabinets: false, hood: false } }, DEFAULT_SETTINGS);
    expect(baseOnly.items.some((i) => i.type === 'wall' || i.type === 'corner_wall' || i.type === 'hood')).toBe(false);
    expect(baseOnly.items.some((i) => i.type === 'base' || i.type === 'sink_base' || i.type === 'corner_base')).toBe(true);
  });
});
