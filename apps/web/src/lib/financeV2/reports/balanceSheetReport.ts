import { isBalanceSheetBalanced } from '../../financeV2Calc';
import { todayWib } from '@domain/dates';
import { toRupiah } from '@domain/journal';
import { normalizeCategoryForType } from '@domain/ledgerReportEngine';
import type { AccountCategory, AccountType } from '../../../types/financeV2';
import type { BalanceSheetReport, JournalLineEnriched, ReportFilters } from './types';
import { loadAllJournalLinesUpTo } from './loadReportData';
import { balancesFromLines } from './profitLossReport';

export type AccountBalanceEntry = {
  name: string;
  type: string;
  category: AccountCategory;
  balance: number;
};

/**
 * Menyusun Neraca secara deterministik dari peta saldo akun (integer rupiah via `toRupiah`).
 * Akun berkategori 'pendapatan' dan 'beban' tidak pernah masuk ke aktiva[] maupun pasiva[],
 * melainkan digulung menjadi Laba Periode Berjalan (SUM(pendapatan) - SUM(beban)) pada sisi pasiva
 * (digabung dengan akun 'laba' penutup bila ada tanpa double-counting).
 */
export function buildBalanceSheetFromBalances(
  balanceMap: Map<string, AccountBalanceEntry>,
  asOfDate: string,
): BalanceSheetReport {
  const aktiva: BalanceSheetReport['aktiva'] = [];
  const pasiva: BalanceSheetReport['pasiva'] = [];

  let totalPendapatan = 0;
  let totalBeban = 0;
  let legacyLaba = 0;
  let legacyLabaName: string | null = null;

  for (const [, acc] of balanceMap) {
    const category = normalizeCategoryForType(acc.type, acc.category) as AccountCategory;
    const bal = toRupiah(acc.balance);
    if (category === 'pendapatan') {
      totalPendapatan = toRupiah(totalPendapatan + bal);
      continue;
    }
    if (category === 'beban') {
      totalBeban = toRupiah(totalBeban + bal);
      continue;
    }
    if (category === 'pasiva' && acc.type === 'laba') {
      legacyLaba = toRupiah(legacyLaba + bal);
      if (!legacyLabaName) legacyLabaName = acc.name;
      continue;
    }
    if (bal === 0) continue;
    const row = { name: acc.name, type: acc.type as AccountType, balance: bal };
    if (category === 'aktiva') aktiva.push(row);
    else pasiva.push(row);
  }

  const computedCurrentProfit = toRupiah(totalPendapatan - totalBeban);
  const combinedCurrentProfit = toRupiah(legacyLaba + computedCurrentProfit);
  if (combinedCurrentProfit !== 0) {
    pasiva.push({
      name:
        computedCurrentProfit !== 0
          ? 'Laba Periode Berjalan (Dari Buku Besar)'
          : (legacyLabaName || 'Laba Periode Berjalan'),
      type: 'laba',
      balance: combinedCurrentProfit,
    });
  }

  aktiva.sort((a, b) => b.balance - a.balance);
  pasiva.sort((a, b) => b.balance - a.balance);

  const totalAktiva = toRupiah(aktiva.reduce((s, r) => s + r.balance, 0));
  const totalPasiva = toRupiah(pasiva.reduce((s, r) => s + r.balance, 0));

  return {
    aktiva,
    pasiva,
    totalAktiva,
    totalPasiva,
    isBalanced: isBalanceSheetBalanced(totalAktiva, totalPasiva),
    asOfDate,
  };
}

/**
 * Selalu mereplay buku besar sampai `asOfDate` (WIB) agar sumber saldo Neraca tunggal
 * dan bebas selisih tersembunyi terhadap `current_balance`.
 */
export async function buildBalanceSheetReport(
  filters: ReportFilters,
  preloadedLinesUpTo?: JournalLineEnriched[],
): Promise<BalanceSheetReport> {
  const asOf = filters.dateTo || todayWib();
  const lines = preloadedLinesUpTo ?? await loadAllJournalLinesUpTo(filters.orgId, asOf);
  const filtered = lines.filter(l => {
    if (filters.projectId && l.projectId !== filters.projectId) return false;
    if (filters.accountId && l.accountId !== filters.accountId) return false;
    return true;
  });
  const balanceMap = balancesFromLines(filtered);
  return buildBalanceSheetFromBalances(balanceMap, asOf);
}
