import { prevDayWib } from '@domain/dates';
import { toRupiah } from '@domain/journal';
import type { CashFlowReport, JournalLineEnriched, ReportFilters } from './types';
import { loadAllJournalLinesUpTo, loadEnrichedJournalLines } from './loadReportData';

export function buildCashFlowFromLines(
  periodLines: JournalLineEnriched[],
  linesBefore: JournalLineEnriched[],
): CashFlowReport {
  const kasBefore = sumKasBalance(linesBefore);
  const byAccount: Record<string, { name: string; inflow: number; outflow: number }> = {};

  let inflows = 0;
  let outflows = 0;

  for (const line of periodLines) {
    if (line.accountType !== 'kas') continue;
    const dr = toRupiah(line.debit);
    const cr = toRupiah(line.credit);
    if (!byAccount[line.accountId]) {
      byAccount[line.accountId] = { name: line.accountName, inflow: 0, outflow: 0 };
    }
    byAccount[line.accountId].inflow = toRupiah(byAccount[line.accountId].inflow + dr);
    byAccount[line.accountId].outflow = toRupiah(byAccount[line.accountId].outflow + cr);
    inflows = toRupiah(inflows + dr);
    outflows = toRupiah(outflows + cr);
  }

  const netChange = toRupiah(inflows - outflows);
  const openingBalance = toRupiah(kasBefore);

  return {
    openingBalance,
    inflows,
    outflows,
    netChange,
    closingBalance: toRupiah(openingBalance + netChange),
    byAccount: Object.entries(byAccount).map(([, v]) => ({
      name: v.name,
      inflow: toRupiah(v.inflow),
      outflow: toRupiah(v.outflow),
      net: toRupiah(v.inflow - v.outflow),
    })).sort((a, b) => b.net - a.net),
  };
}

export async function buildCashFlowReport(
  filters: ReportFilters,
  preloaded?: { periodLines?: JournalLineEnriched[]; linesBefore?: JournalLineEnriched[] },
): Promise<CashFlowReport> {
  const beforeStr = prevDayWib(filters.dateFrom);

  const [periodLines, linesBefore] = await Promise.all([
    preloaded?.periodLines ? Promise.resolve(preloaded.periodLines) : loadEnrichedJournalLines(filters),
    preloaded?.linesBefore ? Promise.resolve(preloaded.linesBefore) : loadAllJournalLinesUpTo(filters.orgId, beforeStr),
  ]);

  const filteredBefore = filters.projectId
    ? linesBefore.filter(l => l.projectId === filters.projectId)
    : linesBefore;
  const filteredPeriod = periodLines.filter(l => {
    if (filters.accountId && l.accountId !== filters.accountId) return l.accountType === 'kas';
    return true;
  });

  return buildCashFlowFromLines(
    filteredPeriod.filter(l => l.accountType === 'kas'),
    filteredBefore,
  );
}

export function sumKasBalance(lines: JournalLineEnriched[]): number {
  const map: Record<string, number> = {};
  for (const line of lines) {
    if (line.accountType !== 'kas') continue;
    map[line.accountId] = toRupiah((map[line.accountId] || 0) + toRupiah(line.debit) - toRupiah(line.credit));
  }
  return toRupiah(Object.values(map).reduce((s, v) => s + v, 0));
}
