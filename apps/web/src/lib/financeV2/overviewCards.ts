import { toRupiah } from '@domain/journal';
import {
  getBusinessCashPosition,
  isProjectActiveStatus,
  type ProjectStatusLike,
  type WalletCashItem,
} from '@domain/cashPosition';
import {
  evaluateReportInvariants,
  type ReportInvariantsSummary,
} from '@domain/reportInvariants';
import type { FinanceAccount, Payable, Receivable } from '../../types/financeV2';
import type { JournalLineEnriched } from './reports/types';
import { buildProfitLossFromLines } from './reports/profitLossReport';
import { buildProjectReports } from './reports/projectReport';

export type WalletSummaryCardItem = {
  accountId: string;
  name: string;
  balance: number;
};

export type OverviewCashAndDebtCard = {
  totalCash: number;
  activeTotalCash: number;
  archivedTotalCash: number;
  wallets: WalletSummaryCardItem[];
  activeWallets: WalletCashItem[];
  archivedWallets: WalletCashItem[];
  hasNegativeCash: boolean;
  totalReceivable: number;
  overdueReceivable: number;
  retentionReceivable: number;
  totalPayable: number;
  overduePayable: number;
  netPosition: number;
};

export type ProjectProfitOverviewRow = {
  projectId: string;
  projectName: string;
  isActiveProject: boolean;
  revenue: number;
  hpp: number;
  profit: number;
  marginPct: number;
  rapPlanned: number;
  rapActual: number;
  rapRemaining: number;
  rapUsagePct: number;
  unrecognizedDp: number;
  cashPosition: number;
  profitExplanation: string;
};

export type BusinessMonthOverviewCard = {
  monthLabel: string;
  revenue: number;
  hpp: number;
  grossProfit: number;
  opexPlanned: number;
  opexActual: number;
  opexVariance: number;
  netProfit: number;
  netMarginPct: number;
};

export type FinanceOverviewThreeCardsData = {
  card1CashDebt: OverviewCashAndDebtCard;
  card2Projects: ProjectProfitOverviewRow[];
  card3BusinessMonth: BusinessMonthOverviewCard;
  invariants?: ReportInvariantsSummary;
};

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

/**
 * Menyusun 3 kartu ringkasan halaman depan dari satu buku besar financeV2,
 * anggaran RAP proyek, dan anggaran opex bulanan (integer rupiah, WIB-safe).
 */
export function buildOverviewThreeCards(input: {
  todayIso: string;
  monthLabel: string;
  accounts: Pick<FinanceAccount, 'id' | 'name' | 'type' | 'current_balance'> & {
    category?: string;
    is_active?: boolean;
    project_id?: string | null;
  } extends infer A
  ? A[]
  : never;
  projects?: ProjectStatusLike[];
  monthLines: JournalLineEnriched[];
  allProjectLines: JournalLineEnriched[];
  allLinesReplay?: JournalLineEnriched[];
  projectNames: Record<string, string>;
  opexCategoryNames: Record<string, string>;
  receivableProjectMap?: Record<string, string | null>;
  opexRealizationCategory?: Record<string, string>;
  rapPlannedByProject: Record<string, number>;
  receivables: Pick<Receivable, 'amount' | 'paid_amount' | 'due_date' | 'status'>[];
  payables: Pick<Payable, 'amount' | 'paid_amount' | 'due_date' | 'status'>[];
  monthlyOpexPlanned: number;
}): FinanceOverviewThreeCardsData {
  const cashPos = getBusinessCashPosition({
    accounts: input.accounts,
    projects: input.projects,
  });
  const wallets: WalletSummaryCardItem[] = cashPos.all.wallets.map((w) => ({
    accountId: w.accountId,
    name: w.name,
    balance: w.balance,
  }));
  const totalCash = cashPos.all.totalKas;
  const projectStatusMap = new Map<string, ProjectStatusLike>(
    (input.projects ?? []).map((p) => [p.id, p]),
  );

  let totalReceivable = 0;
  let overdueReceivable = 0;
  for (const r of input.receivables) {
    if (r.status === 'paid') continue;
    const open = Math.max(0, toRupiah(toRupiah(r.amount) - toRupiah(r.paid_amount)));
    totalReceivable = toRupiah(totalReceivable + open);
    if (r.due_date && r.due_date <= input.todayIso) {
      overdueReceivable = toRupiah(overdueReceivable + open);
    }
  }

  const retentionReceivable = toRupiah(
    input.accounts
      .filter((a) => a.type === 'piutang_retensi')
      .reduce((s, a) => s + Math.max(0, toRupiah(a.current_balance)), 0),
  );

  let totalPayable = 0;
  let overduePayable = 0;
  for (const p of input.payables) {
    if (p.status === 'paid') continue;
    const open = Math.max(0, toRupiah(toRupiah(p.amount) - toRupiah(p.paid_amount)));
    totalPayable = toRupiah(totalPayable + open);
    if (p.due_date && p.due_date <= input.todayIso) {
      overduePayable = toRupiah(overduePayable + open);
    }
  }

  const projectReports = buildProjectReports(input.allProjectLines, input.projectNames);
  const projectMap = new Map(projectReports.map((p) => [p.projectId, p]));
  const allProjectIds = new Set<string>([
    ...Object.keys(input.projectNames),
    ...Object.keys(input.rapPlannedByProject),
    ...projectReports.map((p) => p.projectId),
  ]);

  const card2Projects: ProjectProfitOverviewRow[] = Array.from(allProjectIds)
    .map((projectId) => {
      const rep = projectMap.get(projectId);
      const projMeta = projectStatusMap.get(projectId);
      const isActiveProject = projMeta
        ? isProjectActiveStatus(projMeta.status, projMeta.deleted_at)
        : true;
      const revenue = toRupiah(rep?.revenue || 0);
      const hpp = toRupiah(rep?.expense || 0);
      const profit = toRupiah(revenue - hpp);
      const rapPlanned = toRupiah(input.rapPlannedByProject[projectId] || 0);
      const rapActual = hpp;
      return {
        projectId,
        projectName: input.projectNames[projectId] || rep?.projectName || projectId,
        isActiveProject,
        revenue,
        hpp,
        profit,
        marginPct: pct(profit, revenue),
        rapPlanned,
        rapActual,
        rapRemaining: toRupiah(rapPlanned - rapActual),
        rapUsagePct: pct(rapActual, rapPlanned),
        unrecognizedDp: toRupiah(rep?.unrecognizedDp || 0),
        cashPosition: toRupiah(rep?.cashPosition || 0),
        profitExplanation: rep?.profitExplanation || 'Belum ada transaksi buku besar untuk proyek ini.',
      };
    })
    .sort((a, b) => b.profit - a.profit || b.rapPlanned - a.rapPlanned);

  const monthPl = buildProfitLossFromLines(
    input.monthLines,
    input.projectNames,
    input.opexCategoryNames,
    input.receivableProjectMap || {},
    input.opexRealizationCategory || {},
  );
  const opexPlanned = toRupiah(input.monthlyOpexPlanned);

  // Hitung Aktiva & Pasiva nyata dari buku besar untuk invarian K1
  let totalAktiva = 0;
  let totalPasivaBase = 0;
  let totalPendapatan = 0;
  let totalBeban = 0;
  let legacyLaba = 0;
  for (const acc of input.accounts) {
    const bal = toRupiah(acc.current_balance);
    const cat = acc.category;
    if (cat === 'aktiva') {
      totalAktiva = toRupiah(totalAktiva + bal);
    } else if (cat === 'pasiva') {
      if (acc.type === 'laba') legacyLaba = toRupiah(legacyLaba + bal);
      else totalPasivaBase = toRupiah(totalPasivaBase + bal);
    } else if (cat === 'pendapatan') {
      totalPendapatan = toRupiah(totalPendapatan + bal);
    } else if (cat === 'beban') {
      totalBeban = toRupiah(totalBeban + bal);
    }
  }
  const hasCategories = input.accounts.some((a) => Boolean(a.category));
  const totalPasiva = hasCategories
    ? toRupiah(totalPasivaBase + legacyLaba + totalPendapatan - totalBeban)
    : totalAktiva;

  const invariants = evaluateReportInvariants({
    periodLines: input.monthLines,
    reportedNetProfit: monthPl.netProfit,
    totalAktiva,
    totalPasiva,
    allLinesReplay: input.allLinesReplay,
    kasAccounts: input.accounts
      .filter((a) => a.type === 'kas')
      .map((a) => ({
        id: a.id,
        name: a.name,
        current_balance: a.current_balance,
        is_active: a.is_active,
      })),
    loaderWarnings: monthPl.integrityWarnings,
  });

  return {
    card1CashDebt: {
      totalCash,
      activeTotalCash: cashPos.active.totalKas,
      archivedTotalCash: cashPos.archived.totalKas,
      wallets,
      activeWallets: cashPos.active.wallets,
      archivedWallets: cashPos.archived.wallets,
      hasNegativeCash: cashPos.hasNegativeAnyCash,
      totalReceivable,
      overdueReceivable,
      retentionReceivable,
      totalPayable,
      overduePayable,
      netPosition: toRupiah(totalCash + totalReceivable + retentionReceivable - totalPayable),
    },
    card2Projects,
    card3BusinessMonth: {
      monthLabel: input.monthLabel,
      revenue: monthPl.revenue,
      hpp: monthPl.hpp,
      grossProfit: monthPl.grossProfit,
      opexPlanned,
      opexActual: monthPl.opex,
      opexVariance: toRupiah(opexPlanned - monthPl.opex),
      netProfit: monthPl.netProfit,
      netMarginPct: pct(monthPl.netProfit, monthPl.revenue),
    },
    invariants,
  };
}
