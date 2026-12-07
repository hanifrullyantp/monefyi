import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockLoadAllIncomes = vi.fn();
const mockLoadAllCosts = vi.fn();
const mockSupabaseFrom = vi.fn();

vi.mock('../../../services/incomeService', () => ({
  loadAllIncomes: (...args: unknown[]) => mockLoadAllIncomes(...args),
}));

vi.mock('../../../services/costService', () => ({
  loadAllCosts: (...args: unknown[]) => mockLoadAllCosts(...args),
  aggregateByProject: vi.fn(),
}));

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => mockSupabaseFrom(...args),
  },
}));

import {
  aggregateNetCashflow,
  buildDailyCashflowSeries,
} from '../../../services/projectFinanceService';

describe('buildDailyCashflowSeries', () => {
  const now = new Date('2026-12-07T10:15:00Z');

  it('converts exact Rupiah and million (jt) values without double division', () => {
    const series = buildDailyCashflowSeries({
      incomes: [{ date: '2026-12-07', amount: 487_000_000 }],
      costs: [{ date: '2026-12-07', total_amount: 120_000_000 }],
      days: 7,
      now,
    });

    const dec7 = series.find((p) => p.isoDate === '2026-12-07');
    expect(dec7).toBeDefined();
    expect(dec7).toMatchObject({
      isoDate: '2026-12-07',
      date: '7 Des',
      inflowRp: 487_000_000,
      outflowRp: 120_000_000,
      netRp: 367_000_000,
      inflow: 487,
      outflow: 120,
      net: 367,
    });
  });

  it('preserves sub-million transactions without rounding them to zero', () => {
    const series = buildDailyCashflowSeries({
      incomes: [{ date: '2026-12-06', amount: 450_000 }],
      costs: [{ date: '2026-12-06', amount: 150_000 }],
      days: 7,
      now,
    });

    const dec6 = series.find((p) => p.isoDate === '2026-12-06');
    expect(dec6).toBeDefined();
    expect(dec6?.inflowRp).toBe(450_000);
    expect(dec6?.outflowRp).toBe(150_000);
    expect(dec6?.netRp).toBe(300_000);
    expect(dec6?.inflow).toBeCloseTo(0.45, 6);
    expect(dec6?.outflow).toBeCloseTo(0.15, 6);
    expect(dec6?.net).toBeCloseTo(0.3, 6);
  });

  it('buckets ISO timestamp dates cleanly into YYYY-MM-DD without timezone shifts', () => {
    const series = buildDailyCashflowSeries({
      incomes: [
        { date: '2026-12-05T14:30:00Z', amount: 10_000_000 },
        { date: '2026-12-05T23:59:59Z', amount: 5_000_000 },
      ],
      costs: [{ date: '2026-12-05T00:05:00Z', total_amount: 4_000_000 }],
      days: 7,
      now,
    });

    const dec5 = series.find((p) => p.isoDate === '2026-12-05');
    expect(dec5).toBeDefined();
    expect(dec5?.inflowRp).toBe(15_000_000);
    expect(dec5?.outflowRp).toBe(4_000_000);
    expect(dec5?.netRp).toBe(11_000_000);
    expect(dec5?.inflow).toBe(15);
    expect(dec5?.outflow).toBe(4);
    expect(dec5?.net).toBe(11);
    expect(series).toHaveLength(7);
  });

  it('includes opex (paid_date, amount) in outflowRp and netRp', () => {
    const series = buildDailyCashflowSeries({
      incomes: [{ date: '2026-12-04', amount: 20_000_000 }],
      costs: [{ date: '2026-12-04', total_amount: 5_000_000 }],
      opex: [
        { paid_date: '2026-12-04', amount: 2_500_000 },
        { paid_date: '2026-12-03T08:00:00Z', amount: 750_000 },
      ],
      days: 7,
      now,
    });

    const dec4 = series.find((p) => p.isoDate === '2026-12-04');
    expect(dec4?.inflowRp).toBe(20_000_000);
    expect(dec4?.outflowRp).toBe(7_500_000);
    expect(dec4?.netRp).toBe(12_500_000);
    expect(dec4?.outflow).toBe(7.5);
    expect(dec4?.net).toBe(12.5);

    const dec3 = series.find((p) => p.isoDate === '2026-12-03');
    expect(dec3?.outflowRp).toBe(750_000);
    expect(dec3?.netRp).toBe(-750_000);
    expect(dec3?.outflow).toBeCloseTo(0.75, 6);
    expect(dec3?.net).toBeCloseTo(-0.75, 6);
  });

  it('excludes entries older than the days window or after now, and ignores invalid dates', () => {
    const series = buildDailyCashflowSeries({
      incomes: [
        { date: '2026-11-30', amount: 99_000_000 }, // 8 days before 2026-12-07 -> outside 7d window [Dec 1..Dec 7]
        { date: '2026-12-08', amount: 50_000_000 }, // future
        { date: null, amount: 12_000_000 },
        { date: '2026-12-01', amount: 10_000_000 }, // inclusive start boundary
      ],
      costs: [{ date: '2026-11-29T23:59:59Z', total_amount: 88_000_000 }],
      opex: [{ paid_date: '2026-11-25', amount: 15_000_000 }],
      days: 7,
      now,
    });

    expect(series).toHaveLength(7);
    expect(series[0].isoDate).toBe('2026-12-01');
    expect(series[6].isoDate).toBe('2026-12-07');
    const totalInflowRp = series.reduce((s, p) => s + p.inflowRp, 0);
    const totalOutflowRp = series.reduce((s, p) => s + p.outflowRp, 0);
    expect(totalInflowRp).toBe(10_000_000);
    expect(totalOutflowRp).toBe(0);
  });

  it('returns contiguous zeroed points sorted chronologically for empty arrays', () => {
    const series = buildDailyCashflowSeries({
      incomes: [],
      costs: [],
      opex: [],
      days: 30,
      now,
    });

    expect(series).toHaveLength(30);
    expect(series[0].isoDate).toBe('2026-11-08');
    expect(series[29].isoDate).toBe('2026-12-07');
    for (let i = 1; i < series.length; i++) {
      expect(series[i].isoDate > series[i - 1].isoDate).toBe(true);
    }
    for (const point of series) {
      expect(point.inflow).toBe(0);
      expect(point.outflow).toBe(0);
      expect(point.net).toBe(0);
      expect(point.inflowRp).toBe(0);
      expect(point.outflowRp).toBe(0);
      expect(point.netRp).toBe(0);
    }
  });
});

describe('aggregateNetCashflow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-07T08:00:00Z'));
    mockLoadAllIncomes.mockReset();
    mockLoadAllCosts.mockReset();
    mockSupabaseFrom.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('queries planner_opex_realizations (paid_date, amount) and includes opex in outflowRp and netRp', async () => {
    mockLoadAllIncomes.mockResolvedValue([{ date: '2026-12-07', amount: 12_000_000 }]);
    mockLoadAllCosts.mockResolvedValue([{ date: '2026-12-07', total_amount: 4_000_000 }]);

    const eqSpy = vi.fn().mockResolvedValue({
      data: [{ paid_date: '2026-12-07', amount: 1_500_000 }],
      error: null,
    });
    const selectSpy = vi.fn().mockReturnValue({ eq: eqSpy });
    mockSupabaseFrom.mockReturnValue({ select: selectSpy });

    const series = await aggregateNetCashflow('org-123', 7);

    expect(mockSupabaseFrom).toHaveBeenCalledWith('planner_opex_realizations');
    expect(selectSpy).toHaveBeenCalledWith('paid_date, amount');
    expect(eqSpy).toHaveBeenCalledWith('org_id', 'org-123');

    const today = series.find((p) => p.isoDate === '2026-12-07');
    expect(today).toMatchObject({
      inflowRp: 12_000_000,
      outflowRp: 5_500_000,
      netRp: 6_500_000,
      inflow: 12,
      outflow: 5.5,
      net: 6.5,
    });
  });

  it('is fault-tolerant when planner_opex_realizations query fails or throws', async () => {
    mockLoadAllIncomes.mockResolvedValue([{ date: '2026-12-07', amount: 8_000_000 }]);
    mockLoadAllCosts.mockResolvedValue([{ date: '2026-12-07', total_amount: 3_000_000 }]);

    const eqSpy = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'RLS denied' },
    });
    mockSupabaseFrom.mockReturnValue({ select: vi.fn().mockReturnValue({ eq: eqSpy }) });

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const series = await aggregateNetCashflow('org-123', 7);
    warnSpy.mockRestore();

    const today = series.find((p) => p.isoDate === '2026-12-07');
    expect(today?.inflowRp).toBe(8_000_000);
    expect(today?.outflowRp).toBe(3_000_000);
    expect(today?.netRp).toBe(5_000_000);
  });

  it('still throws when incomes or costs fail', async () => {
    mockLoadAllIncomes.mockRejectedValue(new Error('incomes failed'));
    mockLoadAllCosts.mockResolvedValue([]);
    mockSupabaseFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ data: [], error: null }),
      }),
    });

    await expect(aggregateNetCashflow('org-123', 7)).rejects.toThrow('incomes failed');
  });
});
