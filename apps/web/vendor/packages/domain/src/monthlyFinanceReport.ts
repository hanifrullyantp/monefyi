import { canonicalStringify } from './cfoAnalytics';
import { monthRangeWib, prevMonthWib } from './dates';
import { toRupiah } from './journal';
import {
  aggregateAccountBalancesFromLines,
  computeSingleSourceProfitLoss,
  computeSingleSourceProjectReports,
  type LedgerIntegrityWarning,
  type LedgerReportLine,
  type SingleSourceProfitLoss,
  type SingleSourceProjectProfitRow,
} from './ledgerReportEngine';
import {
  computeAgingSchedule,
  type AgingItemInput,
  type AgingScheduleResult,
} from './proactiveFinance';
import { computeDeterministicSha256 } from './receiptExtraction';
import {
  evaluateReportInvariants,
  type ReportInvariantsSummary,
} from './reportInvariants';

export type MonthlyReportStatus = 'sementara' | 'final';
export type MonthlyHealthStatus = 'SEHAT' | 'WASPADA' | 'KRITIS';

export type MonthlyReportAnomaly = {
  id: string;
  kind: 'duplicate_entry' | 'outlier_amount' | 'expense_without_project' | 'hpp_uncategorized';
  severity: 'high' | 'medium';
  title: string;
  detail: string;
  amountRupiah: number;
};

export type MonthlyProjectRapRow = SingleSourceProjectProfitRow & {
  rapPlanned: number;
  rapActual: number;
  rapRemaining: number;
  rapUsagePct: number;
  overBudget: boolean;
};

export type MonthlyBalanceSheetSection = {
  aktiva: { name: string; type: string; balance: number }[];
  pasiva: { name: string; type: string; balance: number }[];
  totalAktiva: number;
  totalPasiva: number;
  isBalanced: boolean;
  asOfDate: string;
};

export type MonthlyCashFlowSection = {
  openingBalance: number;
  inflows: number;
  outflows: number;
  netChange: number;
  closingBalance: number;
  byAccount: { name: string; inflow: number; outflow: number; net: number }[];
};

export type MonthlyAgingItemInput = Omit<AgingItemInput, 'kind'> & {
  issuedDate?: string;
};

export type BuildMonthlyFinanceReportInput = {
  orgName: string;
  /** Target bulan format 'YYYY-MM' atau 'YYYY-MM-DD' */
  periodMonth: string;
  /** Seluruh baris jurnal periode bulan ini (entryDate dalam bulan target) */
  periodLines: LedgerReportLine[];
  /** Seluruh baris jurnal kumulatif s.d. akhir bulan target (untuk Neraca as-of & Arus Kas) */
  allLinesUpToMonthEnd: LedgerReportLine[];
  projectNames?: Record<string, string>;
  opexCategoryNames?: Record<string, string>;
  opexRealizationCategory?: Record<string, string>;
  rapPlannedByProject?: Record<string, number>;
  receivables?: MonthlyAgingItemInput[];
  payables?: MonthlyAgingItemInput[];
  /** Daftar bulan tertutup (YYYY-MM atau YYYY-MM-01) */
  closedPeriods?: string[];
  closedAt?: string | null;
  priorClosingCash?: number | null;
  loaderWarnings?: LedgerIntegrityWarning[];
  anomalies?: MonthlyReportAnomaly[];
};

export type MonthlyFinanceReport = {
  orgName: string;
  periodMonth: string;
  monthYm: string;
  periodLabel: string;
  dateFrom: string;
  dateTo: string;
  status: MonthlyReportStatus;
  statusLabel: 'Final (Periode Ditutup)' | 'Sementara (Periode Berjalan)';
  closedAt: string | null;
  priorPeriodMonth: string;
  profitLoss: SingleSourceProfitLoss;
  cashFlow: MonthlyCashFlowSection;
  balanceSheet: MonthlyBalanceSheetSection;
  projects: MonthlyProjectRapRow[];
  aging: {
    receivables: AgingScheduleResult;
    payables: AgingScheduleResult;
  };
  anomalies: MonthlyReportAnomaly[];
  health: {
    status: MonthlyHealthStatus;
    reasons: string[];
  };
  invariants: ReportInvariantsSummary;
  deterministicHash: string;
};

function normalizeMonthKey(raw: string): string {
  return String(raw ?? '').trim().slice(0, 7);
}

/**
 * Deteksi anomali ringan berbasis buku besar bulan berjalan (nominal duplikat,
 * outlier statistik, biaya HPP tanpa proyek, dan HPP belum dikategorikan).
 */
export function detectMonthlyLedgerAnomalies(
  periodLines: LedgerReportLine[],
): MonthlyReportAnomaly[] {
  const anomalies: MonthlyReportAnomaly[] = [];
  const expenseAmounts: number[] = [];
  const expenseItems: Array<{
    journalId: string;
    entryDate: string;
    accountType: string;
    projectId: string | null;
    amount: number;
    description: string | null;
  }> = [];

  for (const line of periodLines) {
    if (line.referenceType === 'reversal' || line.referenceType === 'period_close' || line.referenceType === 'project_close') continue;
    const isHpp = line.accountType.startsWith('hpp_');
    const isOpex = line.accountType === 'beban_opex';
    if (!isHpp && !isOpex) continue;
    const amt = toRupiah(toRupiah(line.debit) - toRupiah(line.credit));
    if (amt <= 0) continue;

    if (isHpp && !line.projectId) {
      anomalies.push({
        id: `no-proj-${line.journalId}-${line.accountId}`,
        kind: 'expense_without_project',
        severity: 'high',
        title: 'Biaya HPP tanpa proyek',
        detail: `${line.description || line.accountName} (Rp ${amt.toLocaleString('id-ID')}) memakai akun ${line.accountType} tanpa project_id.`,
        amountRupiah: amt,
      });
    }

    if (line.accountType === 'hpp_uncategorized') {
      anomalies.push({
        id: `uncat-${line.journalId}`,
        kind: 'hpp_uncategorized',
        severity: 'medium',
        title: 'HPP belum dikategorikan ke pos RAP',
        detail: `${line.description || 'Biaya proyek'} senilai Rp ${amt.toLocaleString('id-ID')} masuk hpp_uncategorized (perlu kategorisasi).`,
        amountRupiah: amt,
      });
    }

    expenseAmounts.push(amt);
    expenseItems.push({
      journalId: line.journalId,
      entryDate: line.entryDate,
      accountType: line.accountType,
      projectId: line.projectId,
      amount: amt,
      description: line.description,
    });
  }

  // Deteksi potensi duplikat nominal + akun + proyek + selisih tanggal <= 1 hari
  const seenKeys = new Map<string, { journalId: string; entryDate: string; amount: number }>();
  for (const item of expenseItems) {
    const key = `${item.accountType}|${item.projectId || 'umum'}|${item.amount}`;
    const prev = seenKeys.get(key);
    if (prev && prev.journalId !== item.journalId) {
      anomalies.push({
        id: `dup-${prev.journalId}-${item.journalId}`,
        kind: 'duplicate_entry',
        severity: 'high',
        title: 'Indikasi transaksi duplikat',
        detail: `Dua transaksi bernominal sama Rp ${item.amount.toLocaleString('id-ID')} pada akun ${item.accountType} (${prev.entryDate} & ${item.entryDate}).`,
        amountRupiah: item.amount,
      });
    } else {
      seenKeys.set(key, { journalId: item.journalId, entryDate: item.entryDate, amount: item.amount });
    }
  }

  // Deteksi outlier nominal (>= 4x median dari >= 4 transaksi)
  if (expenseAmounts.length >= 4) {
    const sorted = [...expenseAmounts].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    if (median > 0) {
      for (const item of expenseItems) {
        if (item.amount >= median * 4 && item.amount >= 5_000_000) {
          anomalies.push({
            id: `outlier-${item.journalId}`,
            kind: 'outlier_amount',
            severity: 'medium',
            title: 'Nominal janggal jauh di atas median',
            detail: `${item.description || item.accountType} Rp ${item.amount.toLocaleString('id-ID')} >= 4x median bulan ini (Rp ${toRupiah(median).toLocaleString('id-ID')}).`,
            amountRupiah: item.amount,
          });
        }
      }
    }
  }

  return anomalies.slice(0, 15);
}

/**
 * Laporan Bulanan Satu Halaman deterministik (per YYYY-MM) dengan SHA-256 hash,
 * status Final/Sementara, kesehatan + alasan, RAP vs Realisasi, dan cek invarian K1.
 */
export function buildMonthlyFinanceReport(
  input: BuildMonthlyFinanceReportInput,
): MonthlyFinanceReport {
  const orgName = String(input.orgName ?? '').trim() || 'Organisasi';
  const range = monthRangeWib(input.periodMonth);
  const priorPeriodMonth = prevMonthWib(range.periodMonth);

  const closedSet = new Set((input.closedPeriods ?? []).map(normalizeMonthKey));
  const isClosed = closedSet.has(range.monthYm);
  const status: MonthlyReportStatus = isClosed ? 'final' : 'sementara';
  const statusLabel: MonthlyFinanceReport['statusLabel'] = isClosed
    ? 'Final (Periode Ditutup)'
    : 'Sementara (Periode Berjalan)';

  const projectNames = input.projectNames ?? {};
  const rapPlannedByProject = input.rapPlannedByProject ?? {};

  // 1. Laba Rugi bulan ini (single source)
  const profitLoss = computeSingleSourceProfitLoss({
    lines: input.periodLines,
    projectNames,
    opexCategoryNames: input.opexCategoryNames,
    opexRealizationCategory: input.opexRealizationCategory,
  });

  // 2. Arus Kas bulan ini & saldo awal dari lines sebelum dateFrom
  const linesBefore = input.allLinesUpToMonthEnd.filter((l) => l.entryDate < range.dateFrom);
  let openingBalance = 0;
  for (const line of linesBefore) {
    if (line.accountType !== 'kas') continue;
    openingBalance = toRupiah(openingBalance + toRupiah(line.debit) - toRupiah(line.credit));
  }

  let inflows = 0;
  let outflows = 0;
  const byAcc: Record<string, { name: string; inflow: number; outflow: number }> = {};
  for (const line of input.periodLines) {
    if (line.accountType !== 'kas') continue;
    const dr = toRupiah(line.debit);
    const cr = toRupiah(line.credit);
    if (!byAcc[line.accountId]) {
      byAcc[line.accountId] = { name: line.accountName, inflow: 0, outflow: 0 };
    }
    byAcc[line.accountId].inflow = toRupiah(byAcc[line.accountId].inflow + dr);
    byAcc[line.accountId].outflow = toRupiah(byAcc[line.accountId].outflow + cr);
    inflows = toRupiah(inflows + dr);
    outflows = toRupiah(outflows + cr);
  }
  const netChange = toRupiah(inflows - outflows);
  const cashFlow: MonthlyCashFlowSection = {
    openingBalance,
    inflows,
    outflows,
    netChange,
    closingBalance: toRupiah(openingBalance + netChange),
    byAccount: Object.values(byAcc)
      .map((v) => ({
        name: v.name,
        inflow: v.inflow,
        outflow: v.outflow,
        net: toRupiah(v.inflow - v.outflow),
      }))
      .sort((a, b) => b.net - a.net),
  };

  // 3. Neraca as-of akhir bulan
  const balAgg = aggregateAccountBalancesFromLines(input.allLinesUpToMonthEnd, {
    excludeEquityTransfers: false,
  });
  const aktiva: MonthlyBalanceSheetSection['aktiva'] = [];
  const pasiva: MonthlyBalanceSheetSection['pasiva'] = [];
  let totalPendapatanYtd = 0;
  let totalBebanYtd = 0;
  let labaOffsetYtd = 0;

  for (const acc of balAgg.values()) {
    if (acc.accountCategory === 'pendapatan') {
      totalPendapatanYtd = toRupiah(totalPendapatanYtd + acc.balance);
      continue;
    }
    if (acc.accountCategory === 'beban') {
      totalBebanYtd = toRupiah(totalBebanYtd + acc.balance);
      continue;
    }
    if (acc.accountCategory === 'pasiva' && acc.accountType === 'laba') {
      labaOffsetYtd = toRupiah(labaOffsetYtd + acc.balance);
      continue;
    }
    if (acc.balance === 0) continue;
    const row = { name: acc.accountName, type: acc.accountType, balance: acc.balance };
    if (acc.accountCategory === 'aktiva') aktiva.push(row);
    else pasiva.push(row);
  }

  const combinedPeriodProfit = toRupiah(totalPendapatanYtd - totalBebanYtd + labaOffsetYtd);
  if (combinedPeriodProfit !== 0) {
    pasiva.push({
      name: 'Laba Periode Berjalan (Dari Buku Besar)',
      type: 'laba',
      balance: combinedPeriodProfit,
    });
  }
  aktiva.sort((a, b) => b.balance - a.balance);
  pasiva.sort((a, b) => b.balance - a.balance);

  const totalAktiva = toRupiah(aktiva.reduce((s, r) => s + r.balance, 0));
  const totalPasiva = toRupiah(pasiva.reduce((s, r) => s + r.balance, 0));
  const balanceSheet: MonthlyBalanceSheetSection = {
    aktiva,
    pasiva,
    totalAktiva,
    totalPasiva,
    isBalanced: Math.abs(totalAktiva - totalPasiva) === 0,
    asOfDate: range.dateTo,
  };

  // 4. RAP vs Realisasi & Profitabilitas Proyek (akuntansi + posisi kas)
  const rawProjectRows = computeSingleSourceProjectReports(input.periodLines, projectNames);
  const projectMap = new Map(rawProjectRows.map((p) => [p.projectId, p]));
  const allProjectIds = new Set([
    ...rawProjectRows.map((p) => p.projectId),
    ...Object.keys(rapPlannedByProject),
  ]);

  const projects: MonthlyProjectRapRow[] = Array.from(allProjectIds)
    .map((pid) => {
      const base = projectMap.get(pid) ?? {
        projectId: pid,
        projectName: projectNames[pid] || pid.slice(0, 8),
        revenue: 0,
        expense: 0,
        net: 0,
        accountingProfit: 0,
        unrecognizedDp: 0,
        cashInflow: 0,
        cashOutflow: 0,
        cashPosition: 0,
        profitExplanation: 'Belum ada transaksi buku besar pada bulan ini.',
      };
      const rapPlanned = toRupiah(rapPlannedByProject[pid] || 0);
      const rapActual = base.expense;
      const rapRemaining = toRupiah(rapPlanned - rapActual);
      const rapUsagePct = rapPlanned > 0 ? Math.round((rapActual / rapPlanned) * 1000) / 10 : 0;
      const overBudget = rapPlanned > 0 && rapActual > rapPlanned;
      return {
        ...base,
        rapPlanned,
        rapActual,
        rapRemaining,
        rapUsagePct,
        overBudget,
      };
    })
    .sort((a, b) => a.accountingProfit - b.accountingProfit);

  // 5. Aging Piutang & Hutang as-of akhir bulan (filter issuedDate <= range.dateTo)
  const recItems: AgingItemInput[] = (input.receivables ?? [])
    .filter((r) => !r.issuedDate || r.issuedDate <= range.dateTo)
    .map((r) => ({ ...r, kind: 'receivable' as const }));
  const payItems: AgingItemInput[] = (input.payables ?? [])
    .filter((p) => !p.issuedDate || p.issuedDate <= range.dateTo)
    .map((p) => ({ ...p, kind: 'payable' as const }));

  const aging = {
    receivables: computeAgingSchedule(recItems, range.dateTo, { kind: 'receivable' }),
    payables: computeAgingSchedule(payItems, range.dateTo, { kind: 'payable' }),
  };

  // 6. Anomali
  const detectedAnomalies = input.anomalies ?? detectMonthlyLedgerAnomalies(input.periodLines);

  // 7. Invarian K1
  const combinedWarnings = [
    ...(input.loaderWarnings ?? []),
    ...profitLoss.integrityWarnings,
  ];
  const invariants = evaluateReportInvariants({
    periodLines: input.periodLines,
    reportedNetProfit: profitLoss.netProfit,
    totalAktiva: balanceSheet.totalAktiva,
    totalPasiva: balanceSheet.totalPasiva,
    openingCash: cashFlow.openingBalance,
    priorClosingCash: input.priorClosingCash,
    loaderWarnings: combinedWarnings,
  });

  // 8. Status Kesehatan & Alasan Eksplisit
  const reasons: string[] = [];
  let healthStatus: MonthlyHealthStatus = 'SEHAT';

  if (!invariants.ok) {
    healthStatus = 'KRITIS';
    reasons.push(`Gagal ${invariants.failedChecks.length} cek invarian akuntansi (${invariants.failedChecks.map((c) => c.label).join(', ')}).`);
  }
  if (cashFlow.closingBalance < 0) {
    healthStatus = 'KRITIS';
    reasons.push(`Saldo kas akhir bulan negatif (-Rp ${Math.abs(cashFlow.closingBalance).toLocaleString('id-ID')}).`);
  }
  if (profitLoss.netProfit < 0) {
    const unrecognizedTotal = projects.reduce((s, p) => s + p.unrecognizedDp, 0);
    if (healthStatus !== 'KRITIS') healthStatus = 'WASPADA';
    if (unrecognizedTotal > 0 && cashFlow.closingBalance >= 0) {
      reasons.push(
        `Laba bersih akuntansi negatif (-Rp ${Math.abs(profitLoss.netProfit).toLocaleString('id-ID')}), sebagian karena DP Rp ${unrecognizedTotal.toLocaleString('id-ID')} masih di Uang Muka Klien sementara kas akhir Rp ${cashFlow.closingBalance.toLocaleString('id-ID')}.`,
      );
    } else {
      reasons.push(`Defisit bersih bulan ini sebesar -Rp ${Math.abs(profitLoss.netProfit).toLocaleString('id-ID')} (HPP + Opex melebihi pendapatan diakui).`);
    }
  }
  if (aging.receivables.totalOverdue > 0) {
    if (healthStatus === 'SEHAT') healthStatus = 'WASPADA';
    reasons.push(`Terdapat piutang jatuh tempo Rp ${aging.receivables.totalOverdue.toLocaleString('id-ID')}.`);
  }
  if (projects.some((p) => p.overBudget)) {
    if (healthStatus === 'SEHAT') healthStatus = 'WASPADA';
    const names = projects.filter((p) => p.overBudget).map((p) => p.projectName).slice(0, 2).join(', ');
    reasons.push(`Realisasi biaya melampaui RAP pada proyek: ${names}.`);
  }
  if (detectedAnomalies.some((a) => a.severity === 'high')) {
    if (healthStatus === 'SEHAT') healthStatus = 'WASPADA';
    reasons.push(`Terdeteksi ${detectedAnomalies.filter((a) => a.severity === 'high').length} anomali prioritas tinggi pada jurnal bulan ini.`);
  }
  if (reasons.length === 0) {
    reasons.push(
      `Seluruh invarian K1 lulus, laba bersih Rp ${profitLoss.netProfit.toLocaleString('id-ID')}, dan kas akhir positif Rp ${cashFlow.closingBalance.toLocaleString('id-ID')}.`,
    );
  }

  const bodyWithoutHash = {
    orgName,
    periodMonth: range.periodMonth,
    monthYm: range.monthYm,
    periodLabel: range.monthLabel,
    dateFrom: range.dateFrom,
    dateTo: range.dateTo,
    status,
    statusLabel,
    closedAt: isClosed ? (input.closedAt ?? null) : null,
    priorPeriodMonth,
    profitLoss,
    cashFlow,
    balanceSheet,
    projects,
    aging,
    anomalies: detectedAnomalies,
    health: {
      status: healthStatus,
      reasons,
    },
    invariants,
  };

  const deterministicHash = computeDeterministicSha256(canonicalStringify(bodyWithoutHash));

  return {
    ...bodyWithoutHash,
    deterministicHash,
  };
}
