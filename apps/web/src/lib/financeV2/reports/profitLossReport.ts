import { balanceDelta } from '../../financeV2Calc';
import { toRupiah } from '@domain/journal';
import {
  computeSingleSourceProfitLoss,
  normalizeCategoryForType,
} from '@domain/ledgerReportEngine';
import type { AccountCategory } from '../../../types/financeV2';
import type { JournalLineEnriched, ProfitLossReport, ReportFilters } from './types';
import { loadEnrichedJournalLinesWithDiagnostics } from './loadReportData';

/**
 * Menyusun laporan Laba/Rugi dari satu sumber kebenaran berbasis saldo akun per kategori
 * (`computeSingleSourceProfitLoss`). Bebas heuristik baris `referenceType`, bebas `'laba'` guessing,
 * dan seluruh nilai memakai bilangan bulat rupiah (`toRupiah`).
 */
export function buildProfitLossFromLines(
  lines: JournalLineEnriched[],
  projectNames: Record<string, string>,
  opexCategoryNames: Record<string, string>,
  _receivableProjectMap: Record<string, string | null>,
  opexRealizationCategory: Record<string, string> = {},
): ProfitLossReport {
  return computeSingleSourceProfitLoss({
    lines,
    projectNames,
    opexCategoryNames,
    opexRealizationCategory,
  });
}

export async function buildProfitLossReport(
  filters: ReportFilters,
  ctx: {
    projectNames: Record<string, string>;
    opexCategoryNames: Record<string, string>;
    receivableProjectMap: Record<string, string | null>;
    opexRealizationCategory: Record<string, string>;
  },
): Promise<ProfitLossReport> {
  const loaded = await loadEnrichedJournalLinesWithDiagnostics(filters);
  let lines = loaded.lines;
  if (filters.categoryId) {
    lines = lines.filter(line => {
      if (line.referenceType !== 'opex' || !line.referenceId) return true;
      return resolveOpexCategory(line, ctx.opexRealizationCategory) === filters.categoryId;
    });
  }
  const report = buildProfitLossFromLines(
    lines,
    ctx.projectNames,
    ctx.opexCategoryNames,
    ctx.receivableProjectMap,
    ctx.opexRealizationCategory,
  );
  return {
    ...report,
    integrityWarnings: [...loaded.integrityWarnings, ...(report.integrityWarnings ?? [])],
  };
}

function resolveOpexCategory(
  line: JournalLineEnriched,
  map: Record<string, string>,
): string | undefined {
  return line.referenceId ? map[line.referenceId] : undefined;
}

/** Replay account balances from journal lines for balance sheet as-of (integer rupiah). */
export function balancesFromLines(lines: JournalLineEnriched[]): Map<string, {
  name: string;
  type: string;
  category: AccountCategory;
  balance: number;
}> {
  const map = new Map<string, { name: string; type: string; category: AccountCategory; balance: number }>();
  for (const line of lines) {
    const category = normalizeCategoryForType(line.accountType, line.accountCategory) as AccountCategory;
    const existing = map.get(line.accountId) || {
      name: line.accountName,
      type: line.accountType,
      category,
      balance: 0,
    };
    existing.balance = toRupiah(existing.balance + balanceDelta(category, line.debit, line.credit));
    map.set(line.accountId, existing);
  }
  return map;
}
