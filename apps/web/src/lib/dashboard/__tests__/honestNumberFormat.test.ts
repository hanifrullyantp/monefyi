import { describe, expect, it } from 'vitest';
import {
  checkMetricSanity,
  formatFriendlyUserName,
  formatHonestIdr,
  formatUpdatedAgo,
  isMetricStale,
} from '../honestNumberFormat';

describe('honestNumberFormat (B3)', () => {
  it('displays full rupiah below Rp 1 jt and 1 honest decimal for >= Rp 1 jt (never inflating 1.504.000 to 2 jt)', () => {
    expect(formatHonestIdr(50_000)).toBe('Rp 50.000');
    expect(formatHonestIdr(450_000)).toBe('Rp 450.000');
    expect(formatHonestIdr(999_999)).toBe('Rp 999.999');
    expect(formatHonestIdr(1_504_000)).toBe('Rp 1,5 jt');
    expect(formatHonestIdr(1_500_000)).toBe('Rp 1,5 jt');
    expect(formatHonestIdr(1_504_000, { exact: true })).toBe('Rp 1.504.000');
    expect(formatHonestIdr(-140_287_806)).toBe('-Rp 140,3 jt');
    expect(formatHonestIdr(1_800_000_000)).toBe('Rp 1,80 M');
  });

  it('formats updated timestamps and flags stale metrics after threshold', () => {
    const now = Date.parse('2026-12-07T12:00:00Z');
    expect(formatUpdatedAgo('2026-12-07T11:59:45Z', now)).toBe('Diperbarui baru saja');
    expect(formatUpdatedAgo('2026-12-07T11:45:00Z', now)).toBe('Diperbarui 15 menit lalu');
    expect(isMetricStale('2026-12-07T11:45:00Z', 60, now)).toBe(false);
    expect(isMetricStale('2026-12-07T10:30:00Z', 60, now)).toBe(true);
  });

  it('flags derived metrics that exceed their parent metric', () => {
    expect(checkMetricSanity(150_000_000, 487_087_000, 'Dampak').ok).toBe(true);
    const bad = checkMetricSanity(924_303_701, 487_087_000, 'Dampak');
    expect(bad.ok).toBe(false);
    expect(bad.warning).toContain('melebihi total induknya');
  });

  it('cleans truncated email-like names for greeting', () => {
    expect(formatFriendlyUserName('hanif.rullyant.', 'hanif.rullyant@gmail.com')).toBe('Hanif');
    expect(formatFriendlyUserName('Budi Santoso')).toBe('Budi Santoso');
    expect(formatFriendlyUserName('', 'rina.workshop@gmail.com')).toBe('Rina');
  });
});
