import { computeSingleSourceProjectReports } from '@domain/ledgerReportEngine';
import type { JournalLineEnriched, ProjectFinanceReport, ReportFilters } from './types';
import { loadEnrichedJournalLines } from './loadReportData';

/**
 * Menyusun profitabilitas proyek dari satu sumber kebenaran buku besar (`pendapatan_proyek` - `hpp_*`)
 * disertai `cashPosition` (DP/kas diterima - kas dibayar) dan penjelasan naratif.
 */
export function buildProjectReports(
  lines: JournalLineEnriched[],
  projectNames: Record<string, string>,
): ProjectFinanceReport[] {
  return computeSingleSourceProjectReports(lines, projectNames);
}

export async function buildProjectFinanceReports(
  filters: ReportFilters,
  projectNames: Record<string, string>,
): Promise<ProjectFinanceReport[]> {
  const lines = await loadEnrichedJournalLines(filters);
  const reports = buildProjectReports(lines, projectNames);
  if (filters.projectId) {
    return reports.filter(r => r.projectId === filters.projectId);
  }
  return reports;
}
