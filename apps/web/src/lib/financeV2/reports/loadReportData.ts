import { supabase } from '../../supabase';
import { toRupiah } from '@domain/journal';
import type { LedgerIntegrityWarning } from '@domain/ledgerReportEngine';
import type { JournalLineEnriched, LoadedJournalLinesResult, ReportFilters } from './types';
import type { AccountCategory, AccountType } from '../../../types/financeV2';

export const JOURNAL_PAGE_SIZE = 1000;
const MAX_PAGINATION_PAGES = 200; // batas aman 200.000 entri jurnal tanpa infinite loop

export interface EnrichedJournalEntry {
  id: string;
  entry_date: string;
  description: string | null;
  reference_type: string | null;
  reference_id: string | null;
  lines: JournalLineEnriched[];
}

function enrichJoinedEntries(
  entries: Array<Record<string, unknown>>,
  opts?: {
    projectId?: string;
    allowedProjectIds?: Set<string>;
    accountId?: string;
  },
): { lines: JournalLineEnriched[]; missingAccountCount: number; missingAccountAmount: number } {
  const rows: JournalLineEnriched[] = [];
  let missingAccountCount = 0;
  let missingAccountAmount = 0;

  for (const entry of entries) {
    const rawLines = (entry.lines as Record<string, unknown>[]) || [];
    for (const line of rawLines) {
      const acc = line.account as Record<string, unknown> | null;
      const dr = toRupiah(Number(line.debit) || 0);
      const cr = toRupiah(Number(line.credit) || 0);
      if (!acc) {
        missingAccountCount += 1;
        missingAccountAmount = toRupiah(missingAccountAmount + Math.max(dr, cr));
        continue;
      }
      const projectId = (line.project_id as string) || (acc.project_id as string) || null;
      const partyId = (line.party_id as string) || null;
      if (opts?.projectId && projectId !== opts.projectId) continue;
      if (opts?.allowedProjectIds && projectId && !opts.allowedProjectIds.has(projectId)) continue;
      if (opts?.accountId && acc.id !== opts.accountId) continue;

      rows.push({
        journalId: entry.id as string,
        entryDate: entry.entry_date as string,
        description: (entry.description as string) || null,
        referenceType: (entry.reference_type as string) || null,
        referenceId: (entry.reference_id as string) || null,
        accountId: acc.id as string,
        accountName: acc.name as string,
        accountType: acc.type as AccountType,
        accountCategory: acc.category as AccountCategory,
        projectId,
        partyId,
        debit: dr,
        credit: cr,
      });
    }
  }

  return { lines: rows, missingAccountCount, missingAccountAmount };
}

/**
 * Memuat seluruh entri jurnal dalam rentang tanggal dengan pagination `.range()` sampai habis
 * (mengatasi batas default 1.000 baris PostgREST) serta melaporkan baris yatim tanpa akun COA.
 */
export async function loadEnrichedJournalLinesWithDiagnostics(
  filters: ReportFilters,
): Promise<LoadedJournalLinesResult> {
  const allEntries: Array<Record<string, unknown>> = [];
  let offset = 0;
  let truncatedBySafetyCap = false;

  for (let page = 0; page < MAX_PAGINATION_PAGES; page++) {
    const baseQuery = supabase
      .from('planner_journal_entries')
      .select(`
        id,
        entry_date,
        description,
        reference_type,
        reference_id,
        lines:planner_journal_lines (
          account_id,
          debit,
          credit,
          project_id,
          party_id,
          account:planner_finance_accounts (
            id, name, type, category, project_id
          )
        )
      `)
      .eq('org_id', filters.orgId)
      .gte('entry_date', filters.dateFrom)
      .lte('entry_date', filters.dateTo)
      .order('entry_date', { ascending: true })
      .order('id', { ascending: true });

    const q = baseQuery as unknown as {
      range?: (from: number, to: number) => typeof baseQuery;
    };
    const supportsRange = typeof q.range === 'function';
    const { data, error } = await (supportsRange
      ? q.range!(offset, offset + JOURNAL_PAGE_SIZE - 1)
      : baseQuery);

    if (error) throw new Error(error.message);

    const batch = (data as Array<Record<string, unknown>> | null) ?? [];
    allEntries.push(...batch);
    if (!supportsRange || batch.length < JOURNAL_PAGE_SIZE) {
      break;
    }
    offset += JOURNAL_PAGE_SIZE;
    if (page === MAX_PAGINATION_PAGES - 1) {
      truncatedBySafetyCap = true;
    }
  }

  const enriched = enrichJoinedEntries(allEntries, {
    projectId: filters.projectId,
    allowedProjectIds: filters.allowedProjectIds,
    accountId: filters.accountId,
  });

  const integrityWarnings: LedgerIntegrityWarning[] = [];
  if (enriched.missingAccountCount > 0) {
    integrityWarnings.push({
      code: 'missing_account_join',
      severity: 'error',
      count: enriched.missingAccountCount,
      amountRupiah: enriched.missingAccountAmount,
      message: `Ditemukan ${enriched.missingAccountCount} baris jurnal tanpa akun COA valid (total nominal Rp ${enriched.missingAccountAmount.toLocaleString('id-ID')}); baris tidak boleh diabaikan diam-diam.`,
    });
  }
  if (truncatedBySafetyCap) {
    integrityWarnings.push({
      code: 'truncated_query',
      severity: 'error',
      count: allEntries.length,
      message: `Jumlah entri melebihi batas halaman maksimum (${MAX_PAGINATION_PAGES * JOURNAL_PAGE_SIZE} entri). Gunakan agregasi RPC SQL.`,
    });
  }

  return {
    lines: enriched.lines,
    integrityWarnings,
    entriesFetched: allEntries.length,
  };
}

export async function loadEnrichedJournalLines(filters: ReportFilters): Promise<JournalLineEnriched[]> {
  const res = await loadEnrichedJournalLinesWithDiagnostics(filters);
  return res.lines;
}

/**
 * Memuat seluruh baris jurnal sampai tanggal `asOfDate` dengan pagination penuh `.range()`
 * dan menyertakan `project_id` & `party_id` dari `planner_journal_lines`.
 */
export async function loadAllJournalLinesUpToWithDiagnostics(
  orgId: string,
  asOfDate: string,
): Promise<LoadedJournalLinesResult> {
  const allEntries: Array<Record<string, unknown>> = [];
  let offset = 0;
  let truncatedBySafetyCap = false;

  for (let page = 0; page < MAX_PAGINATION_PAGES; page++) {
    const baseQuery = supabase
      .from('planner_journal_entries')
      .select(`
        id,
        entry_date,
        description,
        reference_type,
        reference_id,
        lines:planner_journal_lines (
          account_id,
          debit,
          credit,
          project_id,
          party_id,
          account:planner_finance_accounts (
            id, name, type, category, project_id
          )
        )
      `)
      .eq('org_id', orgId)
      .lte('entry_date', asOfDate)
      .order('entry_date', { ascending: true })
      .order('id', { ascending: true });

    const q = baseQuery as unknown as {
      range?: (from: number, to: number) => typeof baseQuery;
    };
    const supportsRange = typeof q.range === 'function';
    const { data, error } = await (supportsRange
      ? q.range!(offset, offset + JOURNAL_PAGE_SIZE - 1)
      : baseQuery);

    if (error) throw new Error(error.message);

    const batch = (data as Array<Record<string, unknown>> | null) ?? [];
    allEntries.push(...batch);
    if (!supportsRange || batch.length < JOURNAL_PAGE_SIZE) {
      break;
    }
    offset += JOURNAL_PAGE_SIZE;
    if (page === MAX_PAGINATION_PAGES - 1) {
      truncatedBySafetyCap = true;
    }
  }

  const enriched = enrichJoinedEntries(allEntries);
  const integrityWarnings: LedgerIntegrityWarning[] = [];
  if (enriched.missingAccountCount > 0) {
    integrityWarnings.push({
      code: 'missing_account_join',
      severity: 'error',
      count: enriched.missingAccountCount,
      amountRupiah: enriched.missingAccountAmount,
      message: `Ditemukan ${enriched.missingAccountCount} baris jurnal historis tanpa akun COA valid (nominal Rp ${enriched.missingAccountAmount.toLocaleString('id-ID')}).`,
    });
  }
  if (truncatedBySafetyCap) {
    integrityWarnings.push({
      code: 'truncated_query',
      severity: 'error',
      count: allEntries.length,
      message: `Jumlah entri historis melebihi batas halaman maksimum (${MAX_PAGINATION_PAGES * JOURNAL_PAGE_SIZE} entri).`,
    });
  }

  return {
    lines: enriched.lines,
    integrityWarnings,
    entriesFetched: allEntries.length,
  };
}

export async function loadAllJournalLinesUpTo(
  orgId: string,
  asOfDate: string,
): Promise<JournalLineEnriched[]> {
  const res = await loadAllJournalLinesUpToWithDiagnostics(orgId, asOfDate);
  return res.lines;
}
