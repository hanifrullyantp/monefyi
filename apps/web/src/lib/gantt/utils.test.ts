import { describe, expect, it } from 'vitest';
import { addDays, formatPeriod, formatShortPeriod, toIsoDate } from './utils';

describe('Gantt date-only helpers', () => {
  it('formats and increments a local calendar date without converting through UTC', () => {
    const date = new Date(2026, 11, 23, 0, 30);

    expect(toIsoDate(date)).toBe('2026-12-23');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('formats date-only values at local noon to avoid midnight timezone shifts', () => {
    expect(formatPeriod('2026-12-23', '2026-12-24')).toBe('23 Des 2026 – 24 Des 2026');
    expect(formatShortPeriod('2026-12-23', '2026-12-24')).toBe('23 Des – 24 Des');
  });
});
