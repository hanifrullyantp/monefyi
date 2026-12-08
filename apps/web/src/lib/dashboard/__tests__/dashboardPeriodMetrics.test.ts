import { describe, expect, it } from 'vitest';
import {
  computePeriodBusinessSnapshot,
  getDashboardPeriodOptions,
} from '../dashboardPeriodMetrics';
import type { CashflowPoint, FuturisticDashboardData, ProjectItem } from '../futuristicAdapter';
import type { ReceivableLite } from '../../../services/hqAgentOfficeService';

const SAMPLE_HERO_METRICS: FuturisticDashboardData['heroMetrics'] = {
  activeProjects: 4,
  totalProjects: 18,
  avgProgress: 12,
  inflowRp: 487_000_000,
  outflowRp: 466_000_000,
  inflowJt: 487,
  outflowJt: 466,
  cashflow30dInflowRp: 64_000_000,
  cashflow30dOutflowRp: 204_000_000,
  cashflow30dNetRp: -140_000_000,
  receivablesUnpaidTotalRp: 15_000_000,
  receivablesUnpaidCount: 3,
  receivablesNeedsReviewCount: 1,
  attendancePresent: 0,
  attendanceTotal: 12,
  hasAttendanceRecordsToday: false,
  lastAttendanceAt: null,
  fetchedAtIso: '2026-12-08T01:00:00.000Z',
  pendingDecisions: 5,
  sopPendingCount: 5,
  financePendingCount: 0,
};

function pt(isoDate: string, inflowRp: number, outflowRp: number): CashflowPoint {
  return {
    day: 1,
    isoDate,
    label: isoDate.slice(5),
    inflow: inflowRp / 1_000_000,
    outflow: outflowRp / 1_000_000,
    net: (inflowRp - outflowRp) / 1_000_000,
    inflowRp,
    outflowRp,
    netRp: inflowRp - outflowRp,
  };
}

const SAMPLE_CASHFLOW: CashflowPoint[] = [
  pt('2026-11-10', 20_000_000, 12_000_000),
  pt('2026-11-25', 30_000_000, 50_000_000),
  pt('2026-12-02', 14_000_000, 40_000_000),
  pt('2026-12-08', 2_000_000, 500_000),
];

const SAMPLE_RECEIVABLES: ReceivableLite[] = [
  {
    id: 'r1',
    debtor_name: 'Ibu Sari',
    amount: 5_000_000,
    paid_amount: 0,
    remaining_amount: 5_000_000,
    due_date: '2026-12-05',
    status: 'open',
    debtor_project_id: 'p1',
  },
  {
    id: 'r2',
    debtor_name: 'WORKSHOP : Galvanis',
    amount: 1_504_000,
    paid_amount: 0,
    remaining_amount: 1_504_000,
    due_date: '2026-06-26',
    status: 'open',
    debtor_project_id: null,
    needsReviewReason: 'Internal',
  },
];

const SAMPLE_PROJECTS: ProjectItem[] = [
  {
    id: 'p1',
    name: 'Kanopi Rumah Ibu Sari',
    code: 'P-101',
    agent: 'proyek',
    type: 'Proyek Aktif',
    isActive: true,
    rawStatus: 'active',
    progress: 35,
    budget: 'Rp 10 jt',
    spent: 'Rp 4 jt',
    deviation: 0,
    status: 'aman',
    milestone: 'Target 2026-12-20',
    crew: '2 kru',
    term: 'Progres 35%',
    risk: 10,
    action: 'Lanjutkan',
    dataAccuracy: { pct: 75, completed: 3, total: 4, checks: [], missing: ['Absensi'] },
  },
];

describe('dashboardPeriodMetrics', () => {
  const now = new Date(2026, 11, 8, 9, 0, 0); // 8 Desember 2026

  it('builds dynamic Indonesian dropdown period labels', () => {
    const opts = getDashboardPeriodOptions(now);
    expect(opts.map((o) => o.key)).toEqual([
      'this_month',
      'last_month',
      'today',
      'last_30d',
      'all_time',
    ]);
    expect(opts[0].label).toBe('Bulan ini (Desember 2026)');
    expect(opts[1].label).toBe('Bulan lalu (November 2026)');
    expect(opts[2].label).toBe('Hari ini (8 Desember)');
  });

  it('computes exact inflow/outflow/net for Bulan ini vs Bulan lalu vs Hari ini vs Semua waktu', () => {
    const thisMonth = computePeriodBusinessSnapshot({
      period: 'this_month',
      now,
      cashflow90d: SAMPLE_CASHFLOW,
      heroMetrics: SAMPLE_HERO_METRICS,
      projects: SAMPLE_PROJECTS,
      receivables: SAMPLE_RECEIVABLES,
    });
    expect(thisMonth.inflowRp).toBe(16_000_000);
    expect(thisMonth.outflowRp).toBe(40_500_000);
    expect(thisMonth.netRp).toBe(-24_500_000);
    expect(thisMonth.unpaidDueInPeriodCount).toBe(1);
    expect(thisMonth.unpaidDueInPeriodRp).toBe(5_000_000);

    const lastMonth = computePeriodBusinessSnapshot({
      period: 'last_month',
      now,
      cashflow90d: SAMPLE_CASHFLOW,
      heroMetrics: SAMPLE_HERO_METRICS,
      projects: SAMPLE_PROJECTS,
      receivables: SAMPLE_RECEIVABLES,
    });
    expect(lastMonth.inflowRp).toBe(50_000_000);
    expect(lastMonth.outflowRp).toBe(62_000_000);
    expect(lastMonth.netRp).toBe(-12_000_000);

    const today = computePeriodBusinessSnapshot({
      period: 'today',
      now,
      cashflow90d: SAMPLE_CASHFLOW,
      heroMetrics: SAMPLE_HERO_METRICS,
      projects: SAMPLE_PROJECTS,
      receivables: SAMPLE_RECEIVABLES,
    });
    expect(today.inflowRp).toBe(2_000_000);
    expect(today.outflowRp).toBe(500_000);
    expect(today.netRp).toBe(1_500_000);

    const allTime = computePeriodBusinessSnapshot({
      period: 'all_time',
      now,
      cashflow90d: SAMPLE_CASHFLOW,
      heroMetrics: SAMPLE_HERO_METRICS,
      projects: SAMPLE_PROJECTS,
      receivables: SAMPLE_RECEIVABLES,
    });
    expect(allTime.inflowRp).toBe(487_000_000);
    expect(allTime.outflowRp).toBe(466_000_000);
    expect(allTime.netRp).toBe(21_000_000);
  });
});
