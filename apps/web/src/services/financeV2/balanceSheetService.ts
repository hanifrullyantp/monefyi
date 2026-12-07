import { accountRouteForType, calcQuickRatio, isBalanceSheetBalanced } from '../../lib/financeV2Calc';
import { toRupiah } from '@domain/journal';
import { computePeriodProfitFromAccounts, ensureChartOfAccounts, loadAccounts } from './accountService';
import type { BalanceSheetData, FinanceKpis } from '../../types/financeV2';

export async function getFinanceV2Snapshot(orgId: string): Promise<{
  accounts: Awaited<ReturnType<typeof loadAccounts>>;
  balanceSheet: BalanceSheetData;
  kpis: FinanceKpis;
}> {
  await ensureChartOfAccounts(orgId);
  const accounts = await loadAccounts(orgId);

  const aktivaRows = accounts
    .filter(a => a.category === 'aktiva' && toRupiah(a.current_balance) !== 0)
    .map(a => ({
      accountId: a.id,
      name: a.name,
      type: a.type,
      balance: toRupiah(a.current_balance),
      route: accountRouteForType(a.type),
    }))
    .sort((a, b) => b.balance - a.balance);

  const pasivaRows = accounts
    .filter(a => a.category === 'pasiva' && a.type !== 'laba' && toRupiah(a.current_balance) !== 0)
    .map(a => ({
      accountId: a.id,
      name: a.name,
      type: a.type,
      balance: toRupiah(a.current_balance),
      route: accountRouteForType(a.type),
    }));

  const pendapatanTotal = toRupiah(
    accounts
      .filter(a => a.category === 'pendapatan')
      .reduce((s, a) => s + toRupiah(a.current_balance), 0),
  );
  const bebanTotal = toRupiah(
    accounts
      .filter(a => a.category === 'beban')
      .reduce((s, a) => s + toRupiah(a.current_balance), 0),
  );
  const computedCurrentProfit = toRupiah(pendapatanTotal - bebanTotal);

  const legacyLabaAccounts = accounts.filter(a => a.category === 'pasiva' && a.type === 'laba');
  const legacyLaba = toRupiah(legacyLabaAccounts.reduce((s, a) => s + toRupiah(a.current_balance), 0));
  const combinedCurrentProfit = toRupiah(legacyLaba + computedCurrentProfit);

  if (combinedCurrentProfit !== 0) {
    pasivaRows.push({
      accountId: legacyLabaAccounts[0]?.id || 'computed-current-profit',
      name:
        computedCurrentProfit !== 0
          ? 'Laba Periode Berjalan (Dari Buku Besar)'
          : (legacyLabaAccounts[0]?.name || 'Laba Periode Berjalan'),
      type: 'laba',
      balance: combinedCurrentProfit,
      route: undefined,
    });
  }

  pasivaRows.sort((a, b) => b.balance - a.balance);

  const totalAktiva = toRupiah(aktivaRows.reduce((s, r) => s + r.balance, 0));
  const totalPasiva = toRupiah(pasivaRows.reduce((s, r) => s + r.balance, 0));
  const variance = toRupiah(totalAktiva - totalPasiva);

  const balanceSheet: BalanceSheetData = {
    aktiva: aktivaRows,
    pasiva: pasivaRows,
    totalAktiva,
    totalPasiva,
    isBalanced: isBalanceSheetBalanced(totalAktiva, totalPasiva),
    variance,
  };

  const labaPeriode = toRupiah(computePeriodProfitFromAccounts(accounts));

  const cashFlow = toRupiah(
    accounts
      .filter(a => a.type === 'kas')
      .reduce((s, a) => s + toRupiah(a.current_balance), 0),
  );

  const kpis: FinanceKpis = {
    totalAktiva,
    totalPasiva,
    netWorth: variance,
    labaPeriode,
    cashFlow,
    quickRatio: calcQuickRatio(accounts),
  };

  return { accounts, balanceSheet, kpis };
}
