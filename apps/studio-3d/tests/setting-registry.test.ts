import { describe, expect, it } from 'vitest';
import { cabinetHeightParts, cabinetTotalHeight, filterSettings } from '../src/lib/settingRegistry';
import { DEFAULT_SETTINGS } from '../src/lib/constants';
import { resolveLayoutSettings } from '../src/lib/cabinetLayout';

describe('pengaturan tinggi kabinet dan pencarian', () => {
  it('mempertahankan relasi tinggi dan membatasi tinggi kabinet atas', () => {
    expect(cabinetTotalHeight(900, 850, 600)).toBe(2350);
    expect(cabinetHeightParts(1800, 850, 600)).toEqual({ upper: 350, total: 1800 });
    expect(cabinetHeightParts(1700, 850, 600)).toEqual({ upper: 300, total: 1750 });
  });

  it('menyinkronkan backsplash dan jarak kabinet dalam satu pengaturan', () => {
    const settings = resolveLayoutSettings(DEFAULT_SETTINGS, { wallGap: 640 });
    expect(settings.countertop.backsplashHeight).toBe(640);
    const backsplash = resolveLayoutSettings(settings, { countertop: { backsplashHeight: 610 } });
    expect(backsplash.wallGap).toBe(610);
  });

  it('memfilter kontrol lintas kategori berdasarkan label dan kata kunci', () => {
    expect(filterSettings('toe kick')[0]?.id).toBe('toe-kick');
    expect(filterSettings('warna material').map((setting) => setting.id)).toContain('material-color');
    expect(filterSettings('tak dikenal')).toEqual([]);
  });
});
