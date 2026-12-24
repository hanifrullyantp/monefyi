import { supabase } from '../../supabase';
import { prevDayWib, todayWib } from '@domain/dates';
import { evaluateReportInvariants } from '@domain/reportInvariants';
import type { FinanceReportBundle, JournalLineEnriched, ReportFilters } from './types';
import { buildProfitLossFromLines } from './profitLossReport';
import { buildBalanceSheetReport } from './balanceSheetReport';
import { buildCashFlowFromLines, sumKasBalance } from './cashFlowReport';
import { buildProjectReports } from './projectReport';
import { buildInvestorReport } from './investorReport';
import {
  loadAllJournalLinesUpToWithDiagnostics,
  loadEnrichedJournalLinesWithDiagnostics,
} from './loadReportData';
import { filterEligibleProjectIds } from '../../financeReportEligibility';

async function loadReportContext(orgId: string, dateFrom: string, dateTo: string, projectId?: string) {
  const [projectsRes, opexRes, recvRes, opexRealRes, accountsRes] = await Promise.all([
    supabase
      .from('planner_projects')
      .select('id, name, finance_report_month')
      .eq('org_id', orgId)
      .is('deleted_at', null),
    supabase.from('planner_opex_categories').select('id, name').eq('org_id', orgId),
    supabase.from('planner_receivables').select('id, debtor_project_id').eq('org_id', orgId),
    supabase.from('planner_opex_realizations').select('id, category_id').eq('org_id', orgId),
    supabase
      .from('planner_finance_accounts')
      .select('id, name, current_balance')
      .eq('org_id', orgId)
      .eq('is_active', true),
  ]);

  const projectNames: Record<string, string> = {};
  const projectRows = (projectsRes.data || []) as { id: string; name: string; finance_report_month?: string | null }[];
  for (const p of projectRows) {
    projectNames[p.id] = p.name;
  }

  const allowedProjectIds = filterEligibleProjectIds(projectRows, dateFrom, dateTo, projectId);

  const opexCategoryNames: Record<string, string> = {};
  for (const c of opexRes.data || []) {
    opexCategoryNames[c.id as string] = c.name as string;
  }

  const receivableProjectMap: Record<string, string | null> = {};
  for (const r of recvRes.data || []) {
    receivableProjectMap[r.id as string] = (r.debtor_project_id as string) || null;
  }

  const opexRealizationCategory: Record<string, string> = {};
  for (const r of opexRealRes.data || []) {
    opexRealizationCategory[r.id as string] = r.category_id as string;
  }

  const accountsLive = ((accountsRes.data || []) as Array<Record<string, unknown>>).map((a) => ({
    id: a.id as string,
    name: (a.name as string) || '',
    current_balance: Number(a.current_balance) || 0,
  }));

  return {
    projectNames,
    opexCategoryNames,
    receivableProjectMap,
    opexRealizationCategory,
    allowedProjectIds,
    accountsLive,
  };
}

export async function buildFinanceReportBundle(filters: ReportFilters): Promise<FinanceReportBundle> {
  const ctx = await loadReportContext(filters.orgId, filters.dateFrom, filters.dateTo, filters.projectId);
  const enrichedFilters: ReportFilters = {
    ...filters,
    allowedProjectIds: ctx.allowedProjectIds,
  };

  const beforeStr = prevDayWib(filters.dateFrom);
  const today = todayWib();

  const [periodLoaded, upToLoaded, beforeLoaded] = await Promise.all([
    loadEnrichedJournalLinesWithDiagnostics(enrichedFilters),
    loadAllJournalLinesUpToWithDiagnostics(filters.orgId, filters.dateTo || today),
    loadAllJournalLinesUpToWithDiagnostics(filters.orgId, beforeStr),
  ]);

  let plLines: JournalLineEnriched[] = periodLoaded.lines;
  if (filters.categoryId) {
    plLines = plLines.filter(line => {
      if (line.referenceType !== 'opex' || !line.referenceId) return true;
      return (line.referenceId ? ctx.opexRealizationCategory[line.referenceId] : undefined) === filters.categoryId;
    });
  }

  const profitLoss = buildProfitLossFromLines(
    plLines,
    ctx.projectNames,
    ctx.opexCategoryNames,
    ctx.receivableProjectMap,
    ctx.opexRealizationCategory,
  );

  const filteredBefore = filters.projectId
    ? beforeLoaded.lines.filter(l => l.projectId === filters.projectId)
    : beforeLoaded.lines;
  const filteredPeriodForCash = periodLoaded.lines.filter(l => {
    if (filters.accountId && l.accountId !== filters.accountId) return l.accountType === 'kas';
    return true;
  });

  const cashFlow = buildCashFlowFromLines(
    filteredPeriodForCash.filter(l => l.accountType === 'kas'),
    filteredBefore,
  );

  const balanceSheet = await buildBalanceSheetReport(enrichedFilters, upToLoaded.lines);
  const projects = filters.projectId
    ? buildProjectReports(periodLoaded.lines, ctx.projectNames).filter(r => r.projectId === filters.projectId)
    : buildProjectReports(periodLoaded.lines, ctx.projectNames);

  const investors = await buildInvestorReport(enrichedFilters, profitLoss.netProfit);

  // Jika filter melihat seluruh transaksi penuh (tanpa filter proyek/akun/kategori) sampai hari ini,
  // evaluasi juga invarian (e) keselarasan accounts.current_balance vs replay penuh.
  const canCheckLiveDrift =
    !filters.projectId
    && !filters.accountId
    && !filters.categoryId
    && filters.dateTo >= today
    && ctx.accountsLive.length > 0;

  let allLinesReplay = upToLoaded.lines;
  if (canCheckLiveDrift && filters.dateTo < today) {
    const full = await loadAllJournalLinesUpToWithDiagnostics(filters.orgId, '2099-12-31');
    allLinesReplay = full.lines;
  }

  const combinedWarnings = [
    ...periodLoaded.integrityWarnings,
    ...upToLoaded.integrityWarnings,
    ...beforeLoaded.integrityWarnings,
    ...(profitLoss.integrityWarnings ?? []),
  ];

  const isMonthStart = /^\d{4}-\d{2}-01$/.test(filters.dateFrom);
  const priorClosingCash = isMonthStart ? sumKasBalance(filteredBefore) : undefined;
  const invariants = evaluateReportInvariants({
    periodLines: plLines,
    reportedNetProfit: profitLoss.netProfit,
    totalAktiva: balanceSheet.totalAktiva,
    totalPasiva: balanceSheet.totalPasiva,
    openingCash: cashFlow.openingBalance,
    priorClosingCash,
    accountsLive: canCheckLiveDrift ? ctx.accountsLive : undefined,
    allLinesReplay: canCheckLiveDrift ? allLinesReplay : undefined,
    loaderWarnings: combinedWarnings,
  });

  return {
    filters,
    profitLoss: {
      ...profitLoss,
      integrityWarnings: combinedWarnings,
    },
    balanceSheet,
    cashFlow,
    projects,
    investors,
    invariants,
    integrityWarnings: combinedWarnings,
  };
}

export * from './types';
export { buildProfitLossReport, buildProfitLossFromLines } from './profitLossReport';
export { buildBalanceSheetReport, buildBalanceSheetFromBalances } from './balanceSheetReport';
export { buildCashFlowReport, buildCashFlowFromLines } from './cashFlowReport';
export { buildProjectReports } from './projectReport';
