import * as XLSX from 'xlsx';
import type { MonthlyFinanceReport } from '@domain/monthlyFinanceReport';
import type { FinanceReportBundle, ReportKind } from './types';

export function downloadFinanceReportXlsx(
  bundle: FinanceReportBundle,
  kind: ReportKind,
  monthlyReport?: MonthlyFinanceReport | null,
): void {
  const wb = XLSX.utils.book_new();
  const pl = bundle.profitLoss;

  if (kind === 'monthly' && monthlyReport) {
    const wsSummary = XLSX.utils.aoa_to_sheet([
      ['Organisasi', monthlyReport.orgName],
      ['Periode', monthlyReport.periodLabel],
      ['Status', monthlyReport.statusLabel],
      ['Kesehatan', monthlyReport.health.status],
      ['Alasan', monthlyReport.health.reasons.join(' ')],
      ['SHA-256', monthlyReport.deterministicHash],
      ['Invarian K1', monthlyReport.invariants.ok ? 'LOLOS' : 'GAGAL'],
      [],
      ['Laba Rugi', 'Nominal'],
      ['Pendapatan', monthlyReport.profitLoss.revenue],
      ['HPP', monthlyReport.profitLoss.hpp],
      ['Laba Kotor', monthlyReport.profitLoss.grossProfit],
      ['Beban Operasional', monthlyReport.profitLoss.opex],
      ['Laba Bersih', monthlyReport.profitLoss.netProfit],
      [],
      ['Arus Kas', 'Nominal'],
      ['Saldo Awal', monthlyReport.cashFlow.openingBalance],
      ['Penerimaan', monthlyReport.cashFlow.inflows],
      ['Pengeluaran', monthlyReport.cashFlow.outflows],
      ['Saldo Akhir', monthlyReport.cashFlow.closingBalance],
      [],
      ['Neraca as-of', monthlyReport.balanceSheet.asOfDate],
      ['Total Aktiva', monthlyReport.balanceSheet.totalAktiva],
      ['Total Pasiva', monthlyReport.balanceSheet.totalPasiva],
    ]);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan Bulanan');

    const wsProjects = XLSX.utils.aoa_to_sheet([
      ['Proyek', 'RAP', 'Realisasi', 'Sisa RAP', 'Pendapatan', 'Laba Akuntansi', 'Posisi Kas', 'DP Belum Diakui', 'Penjelasan'],
      ...monthlyReport.projects.map(p => [
        p.projectName,
        p.rapPlanned,
        p.rapActual,
        p.rapRemaining,
        p.revenue,
        p.accountingProfit,
        p.cashPosition,
        p.unrecognizedDp,
        p.profitExplanation,
      ]),
    ]);
    XLSX.utils.book_append_sheet(wb, wsProjects, 'RAP & Proyek');
  }

  if (kind === 'pl' || kind === 'project') {
    const ws = XLSX.utils.aoa_to_sheet([
      ['Item', 'Nominal'],
      ['Pendapatan', pl.revenue],
      ...pl.revenueByProject.map(r => [`Omzet: ${r.projectName}`, r.amount]),
      ['HPP', pl.hpp],
      ...pl.hppBreakdown.map(r => [r.label, r.amount]),
      ['Laba Kotor', pl.grossProfit],
      ['Opex', pl.opex],
      ...pl.opexBreakdown.map(r => [r.categoryName, r.amount]),
      ['Beban Lainnya', pl.otherExpense],
      ['Laba Bersih', pl.netProfit],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'P&L');
  }

  if (kind === 'neraca') {
    const bs = bundle.balanceSheet;
    const ws = XLSX.utils.aoa_to_sheet([
      ['Sisi', 'Akun', 'Saldo'],
      ...bs.aktiva.map(r => ['Aktiva', r.name, r.balance]),
      ['', 'Total Aktiva', bs.totalAktiva],
      ...bs.pasiva.map(r => ['Pasiva', r.name, r.balance]),
      ['', 'Total Pasiva', bs.totalPasiva],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Neraca');
  }

  if (kind === 'cashflow') {
    const cf = bundle.cashFlow;
    const ws = XLSX.utils.aoa_to_sheet([
      ['Item', 'Nominal'],
      ['Saldo Awal', cf.openingBalance],
      ['Penerimaan', cf.inflows],
      ['Pengeluaran', cf.outflows],
      ['Perubahan Bersih', cf.netChange],
      ['Saldo Akhir', cf.closingBalance],
      [],
      ...cf.byAccount.map(a => [`Kas: ${a.name}`, a.net]),
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Arus Kas');
  }

  if (kind === 'project') {
    const ws = XLSX.utils.aoa_to_sheet([
      ['Proyek', 'Pendapatan', 'Biaya (HPP)', 'Laba Akuntansi', 'Posisi Kas', 'DP Tertahan', 'Penjelasan'],
      ...bundle.projects.map(r => [
        r.projectName,
        r.revenue,
        r.expense,
        r.accountingProfit,
        r.cashPosition,
        r.unrecognizedDp,
        r.profitExplanation,
      ]),
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Proyek');
  }

  if (kind === 'investor') {
    const ws = XLSX.utils.aoa_to_sheet([
      ['Nama', 'Investasi', 'Tarik', 'Dividen', 'Share%', 'Saran Dividen'],
      ...bundle.investors.map(r => [
        r.investorName, r.invested, r.withdrawn, r.dividends, r.sharePct ?? '', r.suggestedDividend,
      ]),
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Investor');
  }

  const label = {
    monthly: 'Bulanan',
    pl: 'Laba-Rugi',
    neraca: 'Neraca',
    cashflow: 'Arus-Kas',
    project: 'Proyek',
    investor: 'Investor',
  }[kind];
  XLSX.writeFile(wb, `Laporan-${label}-${bundle.filters.dateFrom}_${bundle.filters.dateTo}.xlsx`);
}
