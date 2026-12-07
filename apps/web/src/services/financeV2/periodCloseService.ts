import { supabase } from '../../lib/supabase';
import { monthRangeWib, prevMonthWib, todayWib } from '@domain/dates';
import { toRupiah } from '@domain/journal';
import { aggregateAccountBalancesFromLines } from '@domain/ledgerReportEngine';
import {
  buildMonthlyFinanceReport,
  type MonthlyFinanceReport,
} from '@domain/monthlyFinanceReport';
import {
  evaluateMonthCloseChecklist,
  type MonthCloseChecklistResult,
  type MonthCloseWalletStatus,
} from '@domain/proactiveFinance';
import { canonicalStringify } from '@domain/cfoAnalytics';
import { computeDeterministicSha256 } from '@domain/receiptExtraction';
import { buildFinanceReportBundle, type FinanceReportBundle } from '../../lib/financeV2/reports';
import {
  loadAllJournalLinesUpToWithDiagnostics,
  loadEnrichedJournalLinesWithDiagnostics,
} from '../../lib/financeV2/reports/loadReportData';
import { createJournalEntry } from './journalService';
import { findSystemAccount } from './accountService';

export interface MonthCloseGatePreview {
  periodMonth: string;
  periodEnd: string;
  priorPeriodMonth: string;
  isAlreadyClosed: boolean;
  hasPriorPeriodEntries: boolean;
  priorMonthClosed: boolean;
  priorMonthOk: boolean;
  checklist: MonthCloseChecklistResult;
  bundle: FinanceReportBundle;
  monthlyReport: MonthlyFinanceReport;
  asOfBalances: {
    totalKas: number;
    totalPiutang: number;
    totalHutang: number;
  };
  blockingReasons: string[];
  readyToClose: boolean;
}

function isRpcMissing(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST202'
    || error.code === '42883'
    || /does not exist|not found|unknown rpc/i.test(error.message || '')
  );
}

async function safeCountQuery(queryPromise: PromiseLike<{ count?: number | null; error: unknown }>): Promise<number> {
  try {
    const res = await queryPromise;
    if (res.error) return 0;
    return Number(res.count) || 0;
  } catch {
    return 0;
  }
}

/**
 * Mengevaluasi seluruh gerbang sebelum tutup bulan:
 * 1. Idempoten (belum ditutup sebelumnya)
 * 2. Wajib bulan sebelumnya ditutup (bila ada transaksi sebelum bulan target)
 * 3. Checklist 6 butir G2 (`evaluateMonthCloseChecklist`)
 * 4. Invarian akuntansi K1 (`bundle.invariants.ok`)
 * 5. Menghitung saldo Kas/Piutang/Hutang secara as-of akhir bulan (bukan saldo live)
 */
export async function previewMonthCloseGate(
  orgId: string,
  periodMonth?: string,
  opts?: { bankReconciliationOverrideReason?: string },
): Promise<MonthCloseGatePreview> {
  const range = monthRangeWib(periodMonth || todayWib());
  const priorPeriodMonth = prevMonthWib(range.periodMonth);

  const [
    existingSnapRes,
    priorEntriesRes,
    priorSnapRes,
    bundle,
    upToLoaded,
    periodLoaded,
    bankRecRes,
    revSchedRes,
    fixedAssetsRes,
    opexBudgetsRes,
  ] = await Promise.all([
    supabase
      .from('planner_finance_period_snapshots')
      .select('id')
      .eq('org_id', orgId)
      .eq('period_month', range.periodMonth)
      .maybeSingle(),
    supabase
      .from('planner_journal_entries')
      .select('id')
      .eq('org_id', orgId)
      .lt('entry_date', range.dateFrom)
      .limit(1),
    supabase
      .from('planner_finance_period_snapshots')
      .select('id')
      .eq('org_id', orgId)
      .eq('period_month', priorPeriodMonth)
      .maybeSingle(),
    buildFinanceReportBundle({
      orgId,
      dateFrom: range.dateFrom,
      dateTo: range.dateTo,
    }),
    loadAllJournalLinesUpToWithDiagnostics(orgId, range.dateTo),
    loadEnrichedJournalLinesWithDiagnostics({
      orgId,
      dateFrom: range.dateFrom,
      dateTo: range.dateTo,
    }),
    Promise.resolve(
      supabase
        .from('planner_bank_reconciliations')
        .select('wallet_account_id, status, unexplained_diff_rupiah')
        .eq('org_id', orgId)
        .eq('period_month', range.periodMonth),
    ).catch(() => ({ data: null, error: null })),
    Promise.resolve(
      supabase
        .from('planner_revenue_recognition_schedules')
        .select('id, status')
        .eq('org_id', orgId)
        .eq('period_month', range.periodMonth)
        .eq('status', 'scheduled'),
    ).catch(() => ({ data: null, error: null })),
    Promise.resolve(
      supabase
        .from('planner_fixed_assets')
        .select('id')
        .eq('org_id', orgId)
        .eq('status', 'active'),
    ).catch(() => ({ data: null, error: null })),
    Promise.resolve(
      supabase
        .from('planner_opex_budgets')
        .select('planned_amount')
        .eq('org_id', orgId)
        .eq('month', range.month)
        .eq('year', range.year),
    ).catch(() => ({ data: null, error: null })),
  ]);

  const isAlreadyClosed = Boolean(existingSnapRes.data?.id);
  const hasPriorPeriodEntries = (priorEntriesRes.data?.length ?? 0) > 0;
  const priorMonthClosed = Boolean(priorSnapRes.data?.id);
  const priorMonthOk = !hasPriorPeriodEntries || priorMonthClosed;

  // Hitung needs_review baris jurnal pada periode target secara best-effort
  const periodJournalIds = Array.from(new Set(periodLoaded.lines.map((l) => l.journalId)));
  let needsReviewCount = 0;
  if (periodJournalIds.length > 0) {
    needsReviewCount = await safeCountQuery(
      supabase
        .from('planner_journal_lines')
        .select('id', { count: 'exact', head: true })
        .in('journal_id', periodJournalIds.slice(0, 500))
        .eq('needs_review', true),
    );
  }

  const bankRecRows = ((bankRecRes as { data?: Array<Record<string, unknown>> | null })?.data ?? []) as Array<Record<string, unknown>>;
  const bankWallets: MonthCloseWalletStatus[] = bankRecRows.map((r) => ({
    walletId: String(r.wallet_account_id ?? ''),
    walletName: String(r.wallet_account_id ?? 'Kas/Bank'),
    status: String(r.status ?? 'needs_review'),
    unexplainedDifference: toRupiah(Number(r.unexplained_diff_rupiah) || 0),
  }));

  const scheduledDpCount = ((revSchedRes as { data?: unknown[] | null })?.data ?? []).length;
  const activeAssetRows = ((fixedAssetsRes as { data?: Array<{ id: string }> | null })?.data ?? []) as Array<{ id: string }>;
  const deprJournalsInPeriod = periodLoaded.lines.filter(
    (l) => l.referenceType === 'depreciation' || l.accountType === 'beban_penyusutan',
  );
  const postedDeprJournals = new Set(deprJournalsInPeriod.map((l) => l.journalId)).size;

  const opexPlanned = (((opexBudgetsRes as { data?: Array<{ planned_amount?: number }> | null })?.data ?? []) as Array<{ planned_amount?: number }>)
    .reduce((sum, r) => toRupiah(sum + Number(r.planned_amount || 0)), 0);

  const checklist = evaluateMonthCloseChecklist({
    periodMonth: range.periodMonth,
    asOfDate: range.dateTo,
    receipts: {
      requiredCount: 0,
      attachedCount: 0,
    },
    bankWallets,
    accruals: {
      reviewed: scheduledDpCount === 0,
      pendingAccrualCount: 0,
      unrecognizedEligibleDpCount: scheduledDpCount,
    },
    depreciation: {
      activeAssetCount: activeAssetRows.length,
      postedAssetCount: Math.min(activeAssetRows.length, postedDeprJournals),
      postedJournalCount: postedDeprJournals,
    },
    opexVsPlan: {
      planAmount: opexPlanned,
      realizedAmount: bundle.profitLoss.opex,
      reviewed: true,
    },
    needsReviewCount,
  });

  // Saldo as-of akhir bulan dari replay jurnal kumulatif <= periodEnd (TIDAK pernah memakai saldo live)
  const asOfAgg = aggregateAccountBalancesFromLines(upToLoaded.lines, { excludeEquityTransfers: false });
  let totalKas = 0;
  let totalPiutang = 0;
  let totalHutang = 0;
  for (const acc of asOfAgg.values()) {
    if (acc.accountType === 'kas') totalKas = toRupiah(totalKas + acc.balance);
    if (acc.accountType === 'piutang' || acc.accountType === 'piutang_retensi') totalPiutang = toRupiah(totalPiutang + acc.balance);
    if (acc.accountType === 'hutang_dagang' || acc.accountType === 'hutang_gaji') totalHutang = toRupiah(totalHutang + acc.balance);
  }

  const monthlyReport = buildMonthlyFinanceReport({
    orgName: 'Organisasi',
    periodMonth: range.periodMonth,
    periodLines: periodLoaded.lines,
    allLinesUpToMonthEnd: upToLoaded.lines,
    closedPeriods: isAlreadyClosed ? [range.monthYm] : [],
    loaderWarnings: [
      ...periodLoaded.integrityWarnings,
      ...upToLoaded.integrityWarnings,
    ],
  });

  const blockingReasons: string[] = [];
  if (isAlreadyClosed) {
    blockingReasons.push('Periode ini sudah ditutup.');
  }
  if (!priorMonthOk) {
    blockingReasons.push(`Bulan sebelumnya (${priorPeriodMonth.slice(0, 7)}) harus ditutup terlebih dahulu.`);
  }
  if (bundle.invariants && !bundle.invariants.ok) {
    blockingReasons.push(bundle.invariants.bannerMessage || 'Invarian akuntansi periode gagal.');
  }

  const overrideReason = String(opts?.bankReconciliationOverrideReason ?? '').trim();
  for (const item of checklist.items) {
    if (item.status !== 'block') continue;
    if (item.code === 'bank_reconciled' && overrideReason.length >= 5) continue;
    blockingReasons.push(`${item.label}: ${item.detail}`);
  }

  return {
    periodMonth: range.periodMonth,
    periodEnd: range.dateTo,
    priorPeriodMonth,
    isAlreadyClosed,
    hasPriorPeriodEntries,
    priorMonthClosed,
    priorMonthOk,
    checklist,
    bundle,
    monthlyReport,
    asOfBalances: {
      totalKas,
      totalPiutang,
      totalHutang,
    },
    blockingReasons,
    readyToClose: blockingReasons.length === 0,
  };
}

export async function closeFinancePeriod(input: {
  orgId: string;
  periodMonth?: string;
  closedBy?: string;
  bankReconciliationOverrideReason?: string;
}): Promise<{ snapshotId: string; atomicRpcUsed: boolean; deterministicHash: string }> {
  const gate = await previewMonthCloseGate(input.orgId, input.periodMonth, {
    bankReconciliationOverrideReason: input.bankReconciliationOverrideReason,
  });

  if (gate.isAlreadyClosed) {
    throw new Error('Periode ini sudah ditutup.');
  }
  if (!gate.readyToClose) {
    throw new Error(`Tutup periode ditolak: ${gate.blockingReasons.join(' | ')}`);
  }

  const period = gate.periodMonth;
  const periodEnd = gate.periodEnd;

  const snapshotBody = {
    period,
    asOfDate: periodEnd,
    profitLoss: gate.bundle.profitLoss,
    balanceSheet: gate.bundle.balanceSheet,
    cashFlow: gate.bundle.cashFlow,
    totalKas: gate.asOfBalances.totalKas,
    totalPiutang: gate.asOfBalances.totalPiutang,
    totalHutang: gate.asOfBalances.totalHutang,
    checklistSummary: gate.checklist.summary,
    bankReconciliationOverrideReason: input.bankReconciliationOverrideReason?.trim() || null,
    monthlyReportHash: gate.monthlyReport.deterministicHash,
  };
  const deterministicHash = computeDeterministicSha256(canonicalStringify(snapshotBody));
  const snapshotJson = {
    ...snapshotBody,
    deterministicHash,
    closedAt: new Date().toISOString(),
  };

  // Jalur utama: RPC SQL atomik satu transaksi (K2)
  const rpcRes = await supabase.rpc('planner_finance_close_period_atomic', {
    p_org_id: input.orgId,
    p_period_month: period,
    p_closed_by: input.closedBy || null,
    p_snapshot_json: snapshotJson,
    p_require_prior_closed: true,
  });

  if (!rpcRes.error && rpcRes.data) {
    const out = rpcRes.data as { snapshot_id?: string };
    if (out.snapshot_id) {
      return { snapshotId: out.snapshot_id, atomicRpcUsed: true, deterministicHash };
    }
  } else if (rpcRes.error && !isRpcMissing(rpcRes.error)) {
    throw new Error(rpcRes.error.message);
  }

  // Fallback kompensasi hanya bila RPC K2 belum terpasang (mis. tes unit atau sebelum SQL K2 di-apply manual)
  const { data: row, error } = await supabase
    .from('planner_finance_period_snapshots')
    .insert({
      org_id: input.orgId,
      period_month: period,
      snapshot_json: snapshotJson,
      closed_by: input.closedBy || null,
    })
    .select('id')
    .single();

  if (error || !row) throw new Error(error?.message || 'Gagal menyimpan snapshot periode.');
  const snapshotId = row.id as string;

  try {
    const runRes = await supabase.from('planner_finance_report_runs').insert({
      org_id: input.orgId,
      period_from: period,
      period_to: periodEnd,
      report_kind: 'period_close',
      generated_by: input.closedBy || null,
      metadata: { snapshot_id: snapshotId, deterministicHash },
    });
    if (runRes.error) {
      throw new Error(runRes.error.message);
    }

    const labaPeriode = await findSystemAccount(input.orgId, 'laba', 'periode');
    const labaDitahan = await findSystemAccount(input.orgId, 'laba_ditahan');
    if (labaPeriode && labaDitahan) {
      const periodLines = await loadEnrichedJournalLinesWithDiagnostics({
        orgId: input.orgId,
        dateFrom: period,
        dateTo: periodEnd,
      });
      const alreadyClosedByProjectClose = periodLines.lines
        .filter(l => l.accountType === 'laba' && l.referenceType === 'project_close')
        .reduce((sum, l) => toRupiah(sum + toRupiah(l.debit) - toRupiah(l.credit)), 0);

      const remainingProfit = toRupiah(gate.bundle.profitLoss.netProfit - alreadyClosedByProjectClose);
      if (remainingProfit !== 0) {
        const abs = Math.abs(remainingProfit);
        await createJournalEntry({
          orgId: input.orgId,
          entryDate: periodEnd,
          description: `Tutup periode ${period.slice(0, 7)}`,
          referenceType: 'period_close',
          referenceId: snapshotId,
          createdBy: input.closedBy,
          lines: remainingProfit >= 0
            ? [
                { accountId: labaPeriode.id, debit: abs, credit: 0 },
                { accountId: labaDitahan.id, debit: 0, credit: abs },
              ]
            : [
                { accountId: labaDitahan.id, debit: abs, credit: 0 },
                { accountId: labaPeriode.id, debit: 0, credit: abs },
              ],
        });
      }
    }
  } catch (err) {
    // Kompensasi rollback snapshot & log bila posting jurnal/run gagal di jalur non-RPC
    await supabase.from('planner_finance_report_runs').delete().eq('org_id', input.orgId).eq('period_from', period).eq('report_kind', 'period_close');
    await supabase.from('planner_finance_period_snapshots').delete().eq('id', snapshotId);
    throw err;
  }

  return { snapshotId, atomicRpcUsed: false, deterministicHash };
}

export async function listPeriodSnapshots(orgId: string, limit = 12) {
  const { data, error } = await supabase
    .from('planner_finance_period_snapshots')
    .select('*')
    .eq('org_id', orgId)
    .order('period_month', { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);
  return data || [];
}
