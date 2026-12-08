import type { ReceivableLite } from '../../services/hqAgentOfficeService';
import type { CashflowPoint, FuturisticDashboardData, ProjectItem } from './futuristicAdapter';

export type DashboardPeriodKey =
  | 'this_month'
  | 'last_month'
  | 'today'
  | 'last_30d'
  | 'all_time';

export interface DashboardPeriodOption {
  key: DashboardPeriodKey;
  label: string;
  shortLabel: string;
}

export interface PeriodBusinessSnapshot {
  period: DashboardPeriodKey;
  periodLabel: string;
  shortPeriodLabel: string;
  inflowRp: number;
  outflowRp: number;
  netRp: number;
  cashflowHasTransactionsInPeriod: boolean;
  allTimeInflowRp: number;
  allTimeOutflowRp: number;
  allTimeNetRp: number;
  activeProjects: number;
  totalProjects: number;
  completedProjects: number;
  atRiskProjects: number;
  avgProgress: number;
  avgDataCompletenessPct: number;
  unpaidTotalRp: number;
  unpaidCount: number;
  unpaidDueInPeriodCount: number;
  unpaidDueInPeriodRp: number;
  unpaidNeedsReviewCount: number;
  attendancePresent: number;
  attendanceTotal: number;
  hasAttendanceRecordsToday: boolean;
  lastAttendanceAt: string | null;
  fetchedAtIso: string;
}

const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function formatMonthYearId(year: number, monthIndex0: number): string {
  const safeIdx = ((monthIndex0 % 12) + 12) % 12;
  return `${MONTHS_ID[safeIdx]} ${year}`;
}

function getPreviousMonthYear(now: Date): { year: number; monthIndex0: number; ymPrefix: string } {
  const curMonth = now.getMonth();
  const curYear = now.getFullYear();
  if (curMonth === 0) {
    return { year: curYear - 1, monthIndex0: 11, ymPrefix: `${curYear - 1}-12` };
  }
  const prevMonth = curMonth - 1;
  return {
    year: curYear,
    monthIndex0: prevMonth,
    ymPrefix: `${curYear}-${String(prevMonth + 1).padStart(2, '0')}`,
  };
}

function toLocalIsoDate(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDashboardPeriodOptions(now: Date = new Date()): DashboardPeriodOption[] {
  const curYear = now.getFullYear();
  const curMonth = now.getMonth();
  const prev = getPreviousMonthYear(now);
  const todayFormatted = `${now.getDate()} ${MONTHS_ID[curMonth]}`;

  return [
    {
      key: 'this_month',
      label: `Bulan ini (${formatMonthYearId(curYear, curMonth)})`,
      shortLabel: `Bulan ini (${MONTHS_ID[curMonth]})`,
    },
    {
      key: 'last_month',
      label: `Bulan lalu (${formatMonthYearId(prev.year, prev.monthIndex0)})`,
      shortLabel: `Bulan lalu (${MONTHS_ID[prev.monthIndex0]})`,
    },
    {
      key: 'today',
      label: `Hari ini (${todayFormatted})`,
      shortLabel: 'Hari ini',
    },
    {
      key: 'last_30d',
      label: '30 hari terakhir',
      shortLabel: '30 hari terakhir',
    },
    {
      key: 'all_time',
      label: 'Semua waktu',
      shortLabel: 'Semua waktu',
    },
  ];
}

function matchIsoDateToPeriod(
  isoDate: string | null | undefined,
  period: DashboardPeriodKey,
  now: Date,
  last30StartIso: string,
): boolean {
  if (period === 'all_time') return true;
  const clean = String(isoDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return false;

  const todayIso = toLocalIsoDate(now);
  const thisMonthPrefix = todayIso.slice(0, 7);
  const prevMonthPrefix = getPreviousMonthYear(now).ymPrefix;

  switch (period) {
    case 'today':
      return clean === todayIso;
    case 'this_month':
      return clean.startsWith(thisMonthPrefix);
    case 'last_month':
      return clean.startsWith(prevMonthPrefix);
    case 'last_30d':
      return clean >= last30StartIso && clean <= todayIso;
    default:
      return true;
  }
}

export function computePeriodBusinessSnapshot(params: {
  period: DashboardPeriodKey;
  now?: Date;
  cashflow90d: CashflowPoint[];
  heroMetrics: FuturisticDashboardData['heroMetrics'];
  projects: ProjectItem[];
  receivables: ReceivableLite[];
}): PeriodBusinessSnapshot {
  const now =
    params.now instanceof Date && !Number.isNaN(params.now.getTime())
      ? params.now
      : new Date();
  const options = getDashboardPeriodOptions(now);
  const meta = options.find((o) => o.key === params.period) ?? options[0];

  const start30Date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
  const last30StartIso = toLocalIsoDate(start30Date);

  const series = params.cashflow90d ?? [];
  let inflowRp = 0;
  let outflowRp = 0;

  if (params.period === 'all_time') {
    inflowRp = Number(params.heroMetrics.inflowRp) || 0;
    outflowRp = Number(params.heroMetrics.outflowRp) || 0;
  } else {
    const matchingDays = series.filter((pt) =>
      matchIsoDateToPeriod(pt.isoDate, params.period, now, last30StartIso),
    );
    inflowRp = matchingDays.reduce((sum, pt) => sum + (Number(pt.inflowRp) || 0), 0);
    outflowRp = matchingDays.reduce((sum, pt) => sum + (Number(pt.outflowRp) || 0), 0);
  }

  const netRp = inflowRp - outflowRp;
  const allTimeInflowRp = Number(params.heroMetrics.inflowRp) || 0;
  const allTimeOutflowRp = Number(params.heroMetrics.outflowRp) || 0;
  const allTimeNetRp = allTimeInflowRp - allTimeOutflowRp;

  const projectsList = params.projects ?? [];
  const completedProjects = projectsList.filter(
    (p) => ['completed', 'selesai'].includes(String(p.rawStatus || '').toLowerCase()),
  ).length;
  const atRiskProjects = projectsList.filter(
    (p) => p.isActive && (p.status === 'kritis' || p.status === 'waspada'),
  ).length;
  const avgDataCompletenessPct = projectsList.length
    ? Math.round(
        projectsList.reduce((sum, p) => sum + (Number(p.dataAccuracy?.pct) || 0), 0) /
          projectsList.length,
      )
    : 0;

  const receivablesList = params.receivables ?? [];
  const dueInPeriod = receivablesList.filter((r) =>
    params.period === 'all_time'
      ? true
      : matchIsoDateToPeriod(r.due_date, params.period, now, last30StartIso),
  );
  const unpaidDueInPeriodRp = dueInPeriod.reduce(
    (sum, r) => sum + Math.max(0, Number(r.remaining_amount) || 0),
    0,
  );

  return {
    period: params.period,
    periodLabel: meta.label,
    shortPeriodLabel: meta.shortLabel,
    inflowRp,
    outflowRp,
    netRp,
    cashflowHasTransactionsInPeriod: inflowRp > 0 || outflowRp > 0,
    allTimeInflowRp,
    allTimeOutflowRp,
    allTimeNetRp,
    activeProjects: params.heroMetrics.activeProjects,
    totalProjects: params.heroMetrics.totalProjects,
    completedProjects,
    atRiskProjects,
    avgProgress: params.heroMetrics.avgProgress,
    avgDataCompletenessPct,
    unpaidTotalRp: params.heroMetrics.receivablesUnpaidTotalRp,
    unpaidCount: params.heroMetrics.receivablesUnpaidCount,
    unpaidDueInPeriodCount: dueInPeriod.length,
    unpaidDueInPeriodRp,
    unpaidNeedsReviewCount: params.heroMetrics.receivablesNeedsReviewCount,
    attendancePresent: params.heroMetrics.attendancePresent,
    attendanceTotal: params.heroMetrics.attendanceTotal,
    hasAttendanceRecordsToday: params.heroMetrics.hasAttendanceRecordsToday,
    lastAttendanceAt: params.heroMetrics.lastAttendanceAt,
    fetchedAtIso: params.heroMetrics.fetchedAtIso,
  };
}
