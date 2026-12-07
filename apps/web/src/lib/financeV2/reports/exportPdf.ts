import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { MonthlyFinanceReport } from '@domain/monthlyFinanceReport';
import { formatDateId, formatRupiahFull } from '../../estimatorFormat';
import { initPdfMake, pdfToBlob, downloadBlob } from '../../pdf/pdfMakeSetup';
import type { FinanceReportBundle, ReportKind } from './types';

function money(n: number): string {
  return formatRupiahFull(n);
}

function sectionTitle(text: string): Content {
  return { text, style: 'sectionHeader', margin: [0, 10, 0, 4] };
}

function tableRow(label: string, value: string, bold = false): Content[] {
  return [
    { text: label, bold },
    { text: value, alignment: 'right', bold },
  ];
}

function buildPlSection(bundle: FinanceReportBundle): Content[] {
  const pl = bundle.profitLoss;
  const body: Content[][] = [
    tableRow('Pendapatan', money(pl.revenue), true),
    ...pl.revenueByProject.map(r => tableRow(`  ${r.projectName}`, money(r.amount))),
    tableRow('HPP', money(pl.hpp)),
    ...pl.hppBreakdown.map(r => tableRow(`  ${r.label}`, money(r.amount))),
    tableRow('Laba Kotor', money(pl.grossProfit), true),
    tableRow('Beban Operasional', money(pl.opex)),
    ...pl.opexBreakdown.map(r => tableRow(`  ${r.categoryName}`, money(r.amount))),
    tableRow('Beban Lainnya', money(pl.otherExpense)),
    tableRow('Laba Bersih', money(pl.netProfit), true),
  ];
  return [
    sectionTitle('Laporan Laba Rugi'),
    { table: { widths: ['*', 'auto'], body }, layout: 'lightHorizontalLines' },
  ];
}

function buildNeracaSection(bundle: FinanceReportBundle): Content[] {
  const bs = bundle.balanceSheet;
  const body: Content[][] = [
    [{ text: 'AKTIVA', bold: true }, { text: '' }],
    ...bs.aktiva.map(r => tableRow(r.name, money(r.balance))),
    tableRow('Total Aktiva', money(bs.totalAktiva), true),
    [{ text: 'PASIVA & EKUITAS', bold: true, margin: [0, 8, 0, 0] }, { text: '' }],
    ...bs.pasiva.map(r => tableRow(r.name, money(r.balance))),
    tableRow('Total Pasiva', money(bs.totalPasiva), true),
  ];
  return [
    sectionTitle(`Neraca per ${formatDateId(bs.asOfDate)}`),
    { table: { widths: ['*', 'auto'], body }, layout: 'lightHorizontalLines' },
  ];
}

function buildCashFlowSection(bundle: FinanceReportBundle): Content[] {
  const cf = bundle.cashFlow;
  const body: Content[][] = [
    tableRow('Saldo Awal Kas', money(cf.openingBalance)),
    tableRow('Penerimaan', money(cf.inflows)),
    tableRow('Pengeluaran', money(cf.outflows)),
    tableRow('Perubahan Bersih', money(cf.netChange), true),
    tableRow('Saldo Akhir Kas', money(cf.closingBalance), true),
  ];
  return [
    sectionTitle('Arus Kas'),
    { table: { widths: ['*', 'auto'], body }, layout: 'lightHorizontalLines' },
  ];
}

function buildMonthlyOnePageSection(report: MonthlyFinanceReport): Content[] {
  const sections: Content[] = [
    {
      text: `Status: ${report.statusLabel} | Kesehatan: ${report.health.status}`,
      bold: true,
      color: report.status === 'final' ? '#059669' : '#d97706',
      margin: [0, 0, 0, 4],
    },
    {
      text: `Alasan: ${report.health.reasons.join(' ')}`,
      fontSize: 8.5,
      color: '#334155',
      margin: [0, 0, 0, 6],
    },
    sectionTitle('Ringkasan Eksekutif Bulanan (L/R, Kas & Neraca)'),
    {
      table: {
        widths: ['*', 'auto', '*', 'auto'],
        body: [
          ['Pendapatan', money(report.profitLoss.revenue), 'Saldo Awal Kas', money(report.cashFlow.openingBalance)],
          ['HPP Proyek', money(report.profitLoss.hpp), 'Penerimaan Kas', money(report.cashFlow.inflows)],
          ['Laba Kotor', money(report.profitLoss.grossProfit), 'Pengeluaran Kas', money(report.cashFlow.outflows)],
          ['Beban Operasional', money(report.profitLoss.opex), 'Saldo Akhir Kas', money(report.cashFlow.closingBalance)],
          ['Laba Bersih', money(report.profitLoss.netProfit), 'Aktiva / Pasiva', `${money(report.balanceSheet.totalAktiva)} / ${money(report.balanceSheet.totalPasiva)}`],
        ],
      },
      layout: 'lightHorizontalLines',
    },
    sectionTitle('RAP vs Realisasi & Profitabilitas per Proyek'),
    {
      table: {
        widths: ['*', 'auto', 'auto', 'auto', 'auto'],
        body: [
          ['Proyek', 'RAP', 'Realisasi', 'Laba Akuntansi', 'Posisi Kas'],
          ...(report.projects.length === 0
            ? [['Tidak ada transaksi proyek bulan ini', '-', '-', '-', '-']]
            : report.projects.map(p => [
                p.projectName,
                money(p.rapPlanned),
                money(p.rapActual),
                money(p.accountingProfit),
                money(p.cashPosition),
              ])),
        ],
      },
      layout: 'lightHorizontalLines',
    },
    sectionTitle('Aging Piutang & Hutang'),
    {
      table: {
        widths: ['*', 'auto', 'auto', 'auto', 'auto', 'auto'],
        body: [
          ['Jenis', 'Lancar', '1-30 Hari', '31-60 Hari', '> 60 Hari', 'Total'],
          [
            'Piutang',
            money(report.aging.receivables.buckets.current),
            money(report.aging.receivables.buckets.days_1_30),
            money(report.aging.receivables.buckets.days_31_60),
            money(report.aging.receivables.buckets.days_61_90 + report.aging.receivables.buckets.over_90),
            money(report.aging.receivables.totalOutstanding),
          ],
          [
            'Hutang',
            money(report.aging.payables.buckets.current),
            money(report.aging.payables.buckets.days_1_30),
            money(report.aging.payables.buckets.days_31_60),
            money(report.aging.payables.buckets.days_61_90 + report.aging.payables.buckets.over_90),
            money(report.aging.payables.totalOutstanding),
          ],
        ],
      },
      layout: 'lightHorizontalLines',
    },
    {
      text: `Invarian K1: ${report.invariants.ok ? 'LOLOS SEMUA' : 'GAGAL'} | SHA-256: ${report.deterministicHash}`,
      style: 'muted',
      margin: [0, 8, 0, 0],
    },
  ];
  return sections;
}

function buildDocDef(
  bundle: FinanceReportBundle,
  kind: ReportKind,
  orgName: string,
  monthlyReport?: MonthlyFinanceReport | null,
): TDocumentDefinitions {
  const { dateFrom, dateTo } = bundle.filters;
  const sections: Content[] = [
    { text: kind === 'monthly' ? `Laporan Keuangan Bulanan (${monthlyReport?.periodLabel || ''})` : 'Laporan Keuangan V2', style: 'title' },
    { text: orgName, style: 'subtitle' },
    { text: `Periode: ${formatDateId(dateFrom)} – ${formatDateId(dateTo)}`, style: 'muted', margin: [0, 0, 0, 8] },
  ];

  if (kind === 'monthly' && monthlyReport) {
    sections.push(...buildMonthlyOnePageSection(monthlyReport));
  } else {
    if (kind === 'pl' || kind === 'project') sections.push(...buildPlSection(bundle));
    if (kind === 'neraca') sections.push(...buildNeracaSection(bundle));
    if (kind === 'cashflow') sections.push(...buildCashFlowSection(bundle));
    if (kind === 'investor') {
      sections.push(sectionTitle('Laporan Investor'));
      sections.push({
        table: {
          widths: ['*', 'auto', 'auto', 'auto', 'auto'],
          body: [
            ['Investor', 'Investasi', 'Tarik', 'Dividen', 'Saran Dividen'],
            ...bundle.investors.map(r => [
              r.investorName,
              money(r.invested),
              money(r.withdrawn),
              money(r.dividends),
              money(r.suggestedDividend),
            ]),
          ],
        },
        layout: 'lightHorizontalLines',
      });
    }
    if (kind === 'project') {
      sections.push(sectionTitle('Per Proyek (Laba Akuntansi vs Posisi Kas)'));
      sections.push({
        table: {
          widths: ['*', 'auto', 'auto', 'auto', 'auto'],
          body: [
            ['Proyek', 'Pendapatan', 'HPP', 'Laba Akuntansi', 'Posisi Kas'],
            ...bundle.projects.map(r => [
              r.projectName,
              money(r.revenue),
              money(r.expense),
              money(r.accountingProfit),
              money(r.cashPosition),
            ]),
          ],
        },
        layout: 'lightHorizontalLines',
      });
    }
  }

  return {
    content: sections,
    styles: {
      title: { fontSize: 15, bold: true },
      subtitle: { fontSize: 11, color: '#475569' },
      muted: { fontSize: 8.5, color: '#64748b' },
      sectionHeader: { fontSize: 11, bold: true, color: '#059669' },
    },
    defaultStyle: { fontSize: 8.5 },
    pageMargins: [32, 32, 32, 32],
  };
}

export async function downloadFinanceReportPdf(
  bundle: FinanceReportBundle,
  kind: ReportKind,
  orgName: string,
  monthlyReport?: MonthlyFinanceReport | null,
): Promise<void> {
  const pdfMake = initPdfMake();
  const doc = buildDocDef(bundle, kind, orgName, monthlyReport);
  const blob = await pdfToBlob(pdfMake.createPdf(doc));
  const label = {
    monthly: 'Bulanan',
    pl: 'Laba-Rugi',
    neraca: 'Neraca',
    cashflow: 'Arus-Kas',
    project: 'Proyek',
    investor: 'Investor',
  }[kind];
  downloadBlob(blob, `Laporan-${label}-${bundle.filters.dateFrom}_${bundle.filters.dateTo}.pdf`);
}
