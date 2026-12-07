import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JournalLineEnriched } from '../reports/types';

type MockTableRow = Record<string, unknown>;

const { mockState, fromMock, rpcMock } = vi.hoisted(() => {
  const state = {
    postgrestMaxRows: 1000,
    projects: [] as MockTableRow[],
    journalEntries: [] as MockTableRow[],
    journalLines: [] as MockTableRow[],
    accounts: [] as MockTableRow[],
    receivables: [] as MockTableRow[],
    payables: [] as MockTableRow[],
    opexCategories: [] as MockTableRow[],
    opexBudgets: [] as MockTableRow[],
    opexRealizations: [] as MockTableRow[],
    investors: [] as MockTableRow[],
    investorTransactions: [] as MockTableRow[],
    periodSnapshots: [] as MockTableRow[],
    reportRuns: [] as MockTableRow[],
    rangeCalls: [] as Array<{ table: string; from: number; to: number }>,
    journalQueries: [] as Array<{
      gteEntryDate?: string;
      lteEntryDate?: string;
      usedRange: boolean;
      returnedCount: number;
      totalMatchedCount: number;
    }>,
  };

  function rowsForTable(table: string): MockTableRow[] {
    switch (table) {
      case 'planner_projects':
        return state.projects;
      case 'planner_journal_entries':
        return state.journalEntries;
      case 'planner_journal_lines':
        return state.journalLines;
      case 'planner_finance_accounts':
        return state.accounts;
      case 'planner_receivables':
        return state.receivables;
      case 'planner_payables':
        return state.payables;
      case 'planner_opex_categories':
        return state.opexCategories;
      case 'planner_opex_budgets':
        return state.opexBudgets;
      case 'planner_opex_realizations':
        return state.opexRealizations;
      case 'planner_investors':
        return state.investors;
      case 'planner_investor_transactions':
        return state.investorTransactions;
      case 'planner_finance_period_snapshots':
        return state.periodSnapshots;
      case 'planner_finance_report_runs':
        return state.reportRuns;
      default:
        return [];
    }
  }

  function createBuilder(table: string) {
    const predicates: Array<(row: MockTableRow) => boolean> = [];
    let gteEntryDate: string | undefined;
    let lteEntryDate: string | undefined;
    let rangeFrom: number | undefined;
    let rangeTo: number | undefined;
    let limitCount: number | undefined;
    let mode: 'select' | 'insert' = 'select';
    let insertPayload: MockTableRow | MockTableRow[] | null = null;
    let singleMode: 'none' | 'single' | 'maybeSingle' = 'none';

    const execute = async () => {
      if (mode === 'insert' && insertPayload) {
        const items = Array.isArray(insertPayload) ? insertPayload : [insertPayload];
        const inserted = items.map((item, idx) => ({
          id: (item.id as string) || `${table}-row-${rowsForTable(table).length + idx + 1}`,
          ...item,
        }));
        rowsForTable(table).push(...inserted);
        if (singleMode === 'single') return { data: inserted[0], error: null };
        if (singleMode === 'maybeSingle') return { data: inserted[0] ?? null, error: null };
        return { data: inserted, error: null };
      }

      const matched = rowsForTable(table).filter((row) => predicates.every((fn) => fn(row)));
      const usedRange = rangeFrom !== undefined && rangeTo !== undefined;
      let sliced = usedRange
        ? matched.slice(rangeFrom, rangeTo! + 1)
        : matched.slice(0, state.postgrestMaxRows);

      if (limitCount !== undefined) {
        sliced = sliced.slice(0, limitCount);
      }

      if (table === 'planner_journal_entries') {
        state.journalQueries.push({
          gteEntryDate,
          lteEntryDate,
          usedRange,
          returnedCount: sliced.length,
          totalMatchedCount: matched.length,
        });
      }

      if (singleMode === 'single') {
        return { data: sliced[0] ?? null, error: sliced[0] ? null : { message: 'Row not found' } };
      }
      if (singleMode === 'maybeSingle') {
        return { data: sliced[0] ?? null, error: null };
      }
      return { data: sliced, count: matched.length, error: null };
    };

    const builder: Record<string, unknown> = {
      select() {
        return builder;
      },
      insert(payload: MockTableRow | MockTableRow[]) {
        mode = 'insert';
        insertPayload = payload;
        return builder;
      },
      eq(col: string, val: unknown) {
        predicates.push((row) => row[col] === val);
        return builder;
      },
      neq(col: string, val: unknown) {
        predicates.push((row) => row[col] !== val);
        return builder;
      },
      in(col: string, vals: unknown[]) {
        predicates.push((row) => vals.includes(row[col]));
        return builder;
      },
      is(col: string, val: unknown) {
        predicates.push((row) => (val === null ? row[col] == null : row[col] === val));
        return builder;
      },
      gt(col: string, val: string) {
        predicates.push((row) => String(row[col] ?? '') > val);
        return builder;
      },
      lt(col: string, val: string) {
        predicates.push((row) => String(row[col] ?? '') < val);
        return builder;
      },
      gte(col: string, val: string) {
        if (col === 'entry_date') gteEntryDate = val;
        predicates.push((row) => String(row[col] ?? '') >= val);
        return builder;
      },
      lte(col: string, val: string) {
        if (col === 'entry_date') lteEntryDate = val;
        predicates.push((row) => String(row[col] ?? '') <= val);
        return builder;
      },
      order() {
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      range(from: number, to: number) {
        rangeFrom = from;
        rangeTo = to;
        state.rangeCalls.push({ table, from, to });
        return builder;
      },
      single() {
        singleMode = 'single';
        return builder;
      },
      maybeSingle() {
        singleMode = 'maybeSingle';
        return builder;
      },
      then(onFulfilled?: (val: unknown) => unknown, onRejected?: (err: unknown) => unknown) {
        return execute().then(onFulfilled, onRejected);
      },
    };

    return builder;
  }

  return {
    mockState: state,
    fromMock: vi.fn((table: string) => createBuilder(table)),
    rpcMock: vi.fn(async () => ({ data: 'je-rpc-1', error: null })),
  };
});

vi.mock('../../supabase', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
  },
}));

import {
  monthRangeWib,
  orgToday,
  prevDayWib,
  prevMonthWib,
  toWibDateString,
  todayWib,
} from '@domain/dates';
import {
  aggregateAccountBalancesFromLines,
  computeSingleSourceProfitLoss,
  computeSingleSourceProjectReports,
} from '@domain/ledgerReportEngine';
import { evaluateReportInvariants, type InvariantCheckCode } from '@domain/reportInvariants';
import {
  computeRecognizableRevenue,
  resolveEffectiveRevenueRecognitionMethod,
} from '@domain/revenueRecognition';
import { linesAreBalanced, toRupiah } from '@domain/journal';
import { buildScheduledDepreciationPlan } from '@domain/cfoTaxAndCapital';
import {
  buildBalanceSheetFromBalances,
  buildCashFlowFromLines,
  buildCashFlowReport,
  buildFinanceReportBundle,
  buildProfitLossFromLines,
} from '../reports';
import {
  loadAllJournalLinesUpTo,
  loadEnrichedJournalLinesWithDiagnostics,
} from '../reports/loadReportData';
import { balancesFromLines } from '../reports/profitLossReport';
import {
  assertJournalOperationAllowed,
  JournalImmutabilityError,
} from '../immutabilityGuard';
import {
  assertPeriodNotLocked,
  createJournalEntry,
} from '../../../services/financeV2/journalService';
import { closeFinancePeriod } from '../../../services/financeV2/periodCloseService';
import {
  clearEntryEngineStateForTests,
  commitEntry,
  prepareEntry,
} from '@agent-core/financeEntryEngine';

const ORG_ID = 'org-k1-truth';
const PROJECT_ID = 'p1';
const REPO_ROOT = resolve(fileURLToPath(new URL('../../../../../..', import.meta.url)));

type AccountMeta = {
  id: string;
  name: string;
  type: JournalLineEnriched['accountType'];
  category: JournalLineEnriched['accountCategory'];
  projectId: string | null;
};

const COA: Record<string, AccountMeta> = {
  kas: { id: 'acc-kas', name: 'Kas Utama', type: 'kas', category: 'aktiva', projectId: null },
  kasP1: { id: 'acc-kas-p1', name: 'Kas Proyek P1', type: 'kas', category: 'aktiva', projectId: PROJECT_ID },
  piutang: { id: 'acc-piutang', name: 'Piutang Usaha', type: 'piutang', category: 'aktiva', projectId: null },
  hutang: { id: 'acc-hutang', name: 'Hutang Dagang', type: 'hutang_dagang', category: 'pasiva', projectId: null },
  uangMuka: { id: 'acc-um', name: 'Uang Muka Klien', type: 'uang_muka_klien', category: 'pasiva', projectId: null },
  modal: { id: 'acc-modal', name: 'Modal Disetor', type: 'modal_disetor', category: 'pasiva', projectId: null },
  labaDitahan: { id: 'acc-ld', name: 'Laba Ditahan', type: 'laba_ditahan', category: 'pasiva', projectId: null },
  labaLegacy: { id: 'acc-laba', name: 'Laba Periode (Legacy)', type: 'laba', category: 'pasiva', projectId: null },
  pendapatan: { id: 'acc-pend', name: 'Pendapatan Proyek', type: 'pendapatan_proyek', category: 'pendapatan', projectId: null },
  hppMaterial: { id: 'acc-hpp-mat', name: 'HPP Material', type: 'hpp_material', category: 'beban', projectId: null },
  hppLabor: { id: 'acc-hpp-lab', name: 'HPP Tenaga Kerja', type: 'hpp_labor', category: 'beban', projectId: null },
  opex: { id: 'acc-opex', name: 'Beban Operasional', type: 'beban_opex', category: 'beban', projectId: null },
};

function makeLine(params: {
  journalId: string;
  entryDate: string;
  description?: string;
  referenceType?: string | null;
  referenceId?: string | null;
  account: AccountMeta;
  projectId?: string | null;
  debit?: number;
  credit?: number;
}): JournalLineEnriched {
  return {
    journalId: params.journalId,
    entryDate: params.entryDate,
    description: params.description ?? null,
    referenceType: params.referenceType ?? 'manual',
    referenceId: params.referenceId ?? null,
    accountId: params.account.id,
    accountName: params.account.name,
    accountType: params.account.type,
    accountCategory: params.account.category,
    projectId: params.projectId !== undefined ? params.projectId : params.account.projectId,
    partyId: null,
    debit: toRupiah(params.debit ?? 0),
    credit: toRupiah(params.credit ?? 0),
  };
}

function toMockDbEntries(lines: JournalLineEnriched[]): MockTableRow[] {
  const byJournal = new Map<string, MockTableRow>();
  for (const l of lines) {
    let entry = byJournal.get(l.journalId);
    if (!entry) {
      entry = {
        id: l.journalId,
        org_id: ORG_ID,
        entry_date: l.entryDate,
        description: l.description,
        reference_type: l.referenceType,
        reference_id: l.referenceId,
        lines: [] as MockTableRow[],
      };
      byJournal.set(l.journalId, entry);
    }
    (entry.lines as MockTableRow[]).push({
      account_id: l.accountId,
      debit: l.debit,
      credit: l.credit,
      project_id: l.projectId,
      party_id: l.partyId ?? null,
      account: {
        id: l.accountId,
        name: l.accountName,
        type: l.accountType,
        category: l.accountCategory,
        project_id: l.projectId,
      },
    });
  }
  return [...byJournal.values()];
}

function stripSqlComments(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ');
}

function resetMockState() {
  mockState.postgrestMaxRows = 1000;
  mockState.projects = [];
  mockState.journalEntries = [];
  mockState.journalLines = [];
  mockState.accounts = [];
  mockState.receivables = [];
  mockState.payables = [];
  mockState.opexCategories = [];
  mockState.opexBudgets = [];
  mockState.opexRealizations = [];
  mockState.investors = [];
  mockState.investorTransactions = [];
  mockState.periodSnapshots = [];
  mockState.reportRuns = [];
  mockState.rangeCalls = [];
  mockState.journalQueries = [];
  fromMock.mockClear();
  rpcMock.mockClear();
}

describe('Fase K1 — Pengujian Independen Kebenaran Buku Besar (S1–S10, WIB, >5.000 entri, & SQL)', () => {
  beforeEach(() => {
    resetMockState();
    clearEntryEngineStateForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('S1 — Proyek normal untung: DP 30jt, progress_pct 80% mengakui 24jt + termin 50jt, biaya HPP material/labor 45jt -> laba positif 29jt & seluruh invarian K1 ok === true', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-31T10:00:00Z')); // 17:00 WIB -> todayWib = 2026-03-31

    const method = resolveEffectiveRevenueRecognitionMethod({
      configuredMethod: null,
      hasRap: true,
      progressPct: 80,
    });
    expect(method).toBe('progress_pct');

    const recognition = computeRecognizableRevenue({
      method,
      contractValue: 100_000_000,
      dpReceivedTotal: 30_000_000,
      dpAlreadyRecognized: 0,
      progressPct: 80,
    });
    expect(recognition.recognizableAmount).toBe(24_000_000);
    expect(recognition.remainingDpLiability).toBe(6_000_000);
    expect(linesAreBalanced(recognition.journalLines)).toBe(true);

    const lines: JournalLineEnriched[] = [
      // 1. Terima DP Rp 30.000.000
      makeLine({
        journalId: 'j-s1-dp',
        entryDate: '2026-03-02',
        description: 'Terima DP Proyek P1 (30%)',
        referenceType: 'project_income',
        referenceId: 'inc-dp-1',
        account: COA.kasP1,
        projectId: PROJECT_ID,
        debit: 30_000_000,
      }),
      makeLine({
        journalId: 'j-s1-dp',
        entryDate: '2026-03-02',
        description: 'Terima DP Proyek P1 (30%)',
        referenceType: 'project_income',
        referenceId: 'inc-dp-1',
        account: COA.uangMuka,
        projectId: PROJECT_ID,
        credit: 30_000_000,
      }),
      // 2. Akui DP bertahap progress_pct 80% = Rp 24.000.000
      makeLine({
        journalId: 'j-s1-dp-rec',
        entryDate: '2026-03-15',
        description: 'Pengakuan pendapatan DP progres 80%',
        referenceType: 'revenue_recognition',
        referenceId: 'rec-dp-1',
        account: COA.uangMuka,
        projectId: PROJECT_ID,
        debit: recognition.recognizableAmount,
      }),
      makeLine({
        journalId: 'j-s1-dp-rec',
        entryDate: '2026-03-15',
        description: 'Pengakuan pendapatan DP progres 80%',
        referenceType: 'revenue_recognition',
        referenceId: 'rec-dp-1',
        account: COA.pendapatan,
        projectId: PROJECT_ID,
        credit: recognition.recognizableAmount,
      }),
      // 3. Terima termin Rp 50.000.000
      makeLine({
        journalId: 'j-s1-termin',
        entryDate: '2026-03-20',
        description: 'Termin 1 Proyek P1',
        referenceType: 'project_income',
        referenceId: 'inc-termin-1',
        account: COA.kasP1,
        projectId: PROJECT_ID,
        debit: 50_000_000,
      }),
      makeLine({
        journalId: 'j-s1-termin',
        entryDate: '2026-03-20',
        description: 'Termin 1 Proyek P1',
        referenceType: 'project_income',
        referenceId: 'inc-termin-1',
        account: COA.pendapatan,
        projectId: PROJECT_ID,
        credit: 50_000_000,
      }),
      // 4. HPP Material Rp 30.000.000 + Upah Rp 15.000.000 = Rp 45.000.000
      makeLine({
        journalId: 'j-s1-mat',
        entryDate: '2026-03-22',
        description: 'Belanja material proyek P1',
        referenceType: 'project_expense',
        referenceId: 'cost-mat-1',
        account: COA.hppMaterial,
        projectId: PROJECT_ID,
        debit: 30_000_000,
      }),
      makeLine({
        journalId: 'j-s1-mat',
        entryDate: '2026-03-22',
        description: 'Belanja material proyek P1',
        referenceType: 'project_expense',
        referenceId: 'cost-mat-1',
        account: COA.kasP1,
        projectId: PROJECT_ID,
        credit: 30_000_000,
      }),
      makeLine({
        journalId: 'j-s1-lab',
        entryDate: '2026-03-25',
        description: 'Upah tukang proyek P1',
        referenceType: 'project_expense',
        referenceId: 'cost-lab-1',
        account: COA.hppLabor,
        projectId: PROJECT_ID,
        debit: 15_000_000,
      }),
      makeLine({
        journalId: 'j-s1-lab',
        entryDate: '2026-03-25',
        description: 'Upah tukang proyek P1',
        referenceType: 'project_expense',
        referenceId: 'cost-lab-1',
        account: COA.kasP1,
        projectId: PROJECT_ID,
        credit: 15_000_000,
      }),
    ];

    const replayBalances = aggregateAccountBalancesFromLines(lines);
    mockState.projects = [{ id: PROJECT_ID, org_id: ORG_ID, name: 'Proyek P1', finance_report_month: null }];
    mockState.journalEntries = toMockDbEntries(lines);
    mockState.accounts = [
      { id: COA.kasP1.id, org_id: ORG_ID, name: COA.kasP1.name, is_active: true, current_balance: replayBalances.get(COA.kasP1.id)!.balance },
      { id: COA.uangMuka.id, org_id: ORG_ID, name: COA.uangMuka.name, is_active: true, current_balance: replayBalances.get(COA.uangMuka.id)!.balance },
      { id: COA.pendapatan.id, org_id: ORG_ID, name: COA.pendapatan.name, is_active: true, current_balance: replayBalances.get(COA.pendapatan.id)!.balance },
      { id: COA.hppMaterial.id, org_id: ORG_ID, name: COA.hppMaterial.name, is_active: true, current_balance: replayBalances.get(COA.hppMaterial.id)!.balance },
      { id: COA.hppLabor.id, org_id: ORG_ID, name: COA.hppLabor.name, is_active: true, current_balance: replayBalances.get(COA.hppLabor.id)!.balance },
    ];

    const bundle = await buildFinanceReportBundle({
      orgId: ORG_ID,
      dateFrom: '2026-03-01',
      dateTo: '2026-03-31',
    });

    expect(bundle.profitLoss.revenue).toBe(74_000_000);
    expect(bundle.profitLoss.hpp).toBe(45_000_000);
    expect(bundle.profitLoss.grossProfit).toBe(29_000_000);
    expect(bundle.profitLoss.netProfit).toBe(29_000_000);
    expect(bundle.profitLoss.netProfit).toBeGreaterThan(0);
    expect(bundle.profitLoss.hppByRapType).toMatchObject({
      material: 30_000_000,
      labor: 15_000_000,
    });

    expect(bundle.projects).toHaveLength(1);
    expect(bundle.projects[0]).toMatchObject({
      projectId: PROJECT_ID,
      projectName: 'Proyek P1',
      revenue: 74_000_000,
      expense: 45_000_000,
      accountingProfit: 29_000_000,
      unrecognizedDp: 6_000_000,
      cashInflow: 80_000_000,
      cashOutflow: 45_000_000,
      cashPosition: 35_000_000,
    });

    expect(bundle.balanceSheet.totalAktiva).toBe(35_000_000);
    expect(bundle.balanceSheet.totalPasiva).toBe(35_000_000);
    expect(bundle.balanceSheet.isBalanced).toBe(true);

    // Seluruh 6 invarian wajib aktif dan LULUS
    expect(bundle.invariants).toBeDefined();
    expect(bundle.invariants!.ok).toBe(true);
    expect(bundle.invariants!.bannerMessage).toBeNull();
    expect(bundle.invariants!.failedChecks).toEqual([]);
    expect(bundle.invariants!.checks).toHaveLength(6);
    const expectedCodes: InvariantCheckCode[] = [
      'balanced_journals',
      'pl_matches_account_balances',
      'opening_equals_prior_closing',
      'balance_sheet_balanced',
      'current_balance_matches_replay',
      'no_missing_account_lines',
    ];
    expect(bundle.invariants!.checks.map((c) => c.code)).toEqual(expectedCodes);
    expect(bundle.invariants!.checks.every((c) => c.passed)).toBe(true);
  });

  it('S2 — Proyek benar-benar rugi (jujur minus): Kontrak 100jt, pendapatan 80jt, HPP 115jt -> P&L & computeSingleSourceProjectReports = -35.000.000, profitExplanation rugi aktual, invarian ok === true', () => {
    const lines: JournalLineEnriched[] = [
      // Modal disetor 50jt agar kas tetap likuid
      makeLine({ journalId: 'j-s2-cap', entryDate: '2026-03-01', description: 'Modal awal', referenceType: 'manual', account: COA.kas, debit: 50_000_000 }),
      makeLine({ journalId: 'j-s2-cap', entryDate: '2026-03-01', description: 'Modal awal', referenceType: 'manual', account: COA.modal, credit: 50_000_000 }),
      // Pendapatan terakui 80jt (kontrak 100jt)
      makeLine({ journalId: 'j-s2-rev', entryDate: '2026-03-10', description: 'Pendapatan Proyek P1', referenceType: 'project_income', account: COA.kasP1, projectId: PROJECT_ID, debit: 80_000_000 }),
      makeLine({ journalId: 'j-s2-rev', entryDate: '2026-03-10', description: 'Pendapatan Proyek P1', referenceType: 'project_income', account: COA.pendapatan, projectId: PROJECT_ID, credit: 80_000_000 }),
      // HPP realisasi 115jt (overbudget)
      makeLine({ journalId: 'j-s2-hpp', entryDate: '2026-03-20', description: 'Realisasi HPP Proyek P1', referenceType: 'project_expense', account: COA.hppMaterial, projectId: PROJECT_ID, debit: 115_000_000 }),
      makeLine({ journalId: 'j-s2-hpp', entryDate: '2026-03-20', description: 'Realisasi HPP Proyek P1', referenceType: 'project_expense', account: COA.kasP1, projectId: PROJECT_ID, credit: 115_000_000 }),
    ];

    const pl = buildProfitLossFromLines(lines, { [PROJECT_ID]: 'Proyek P1' }, {}, {});
    const projRows = computeSingleSourceProjectReports(lines, { [PROJECT_ID]: 'Proyek P1' });
    const bs = buildBalanceSheetFromBalances(balancesFromLines(lines), '2026-03-31');
    const cf = buildCashFlowFromLines(lines, []);

    expect(pl.revenue).toBe(80_000_000);
    expect(pl.hpp).toBe(115_000_000);
    expect(pl.netProfit).toBe(-35_000_000);

    expect(projRows[0].accountingProfit).toBe(-35_000_000);
    expect(projRows[0].net).toBe(-35_000_000);
    expect(projRows[0].unrecognizedDp).toBe(0);
    expect(projRows[0].profitExplanation).toMatch(/rugi aktual/i);

    expect(bs.totalAktiva).toBe(15_000_000);
    expect(bs.totalPasiva).toBe(15_000_000);
    expect(bs.totalAktiva).toBe(bs.totalPasiva);
    expect(bs.isBalanced).toBe(true);

    const inv = evaluateReportInvariants({
      periodLines: lines,
      reportedNetProfit: pl.netProfit,
      totalAktiva: bs.totalAktiva,
      totalPasiva: bs.totalPasiva,
      openingCash: cf.openingBalance,
      priorClosingCash: 0,
      allLinesReplay: lines,
      accountsLive: [
        { id: COA.kas.id, name: COA.kas.name, current_balance: 50_000_000 },
        { id: COA.kasP1.id, name: COA.kasP1.name, current_balance: -35_000_000 },
        { id: COA.modal.id, name: COA.modal.name, current_balance: 50_000_000 },
        { id: COA.pendapatan.id, name: COA.pendapatan.name, current_balance: 80_000_000 },
        { id: COA.hppMaterial.id, name: COA.hppMaterial.name, current_balance: 115_000_000 },
      ],
    });
    expect(inv.ok).toBe(true);
    expect(inv.bannerMessage).toBeNull();
    expect(inv.checks).toHaveLength(6);
  });

  it('S3 — Beli kredit lintas bulan: Bulan 1 Dr hpp_material 40jt / Cr hutang_dagang 40jt; Bulan 2 bayar Dr hutang_dagang 40jt / Cr kas 40jt', () => {
    const month1Lines: JournalLineEnriched[] = [
      makeLine({
        journalId: 'j-s3-m1',
        entryDate: '2026-01-12',
        description: 'Beli material kredit TB Jaya',
        referenceType: 'project_expense',
        referenceId: 'pay-1',
        account: COA.hppMaterial,
        projectId: PROJECT_ID,
        debit: 40_000_000,
      }),
      makeLine({
        journalId: 'j-s3-m1',
        entryDate: '2026-01-12',
        description: 'Beli material kredit TB Jaya',
        referenceType: 'project_expense',
        referenceId: 'pay-1',
        account: COA.hutang,
        projectId: PROJECT_ID,
        credit: 40_000_000,
      }),
    ];

    const month2Lines: JournalLineEnriched[] = [
      makeLine({
        journalId: 'j-s3-m2',
        entryDate: '2026-02-10',
        description: 'Pelunasan hutang material TB Jaya',
        referenceType: 'payable_payment',
        referenceId: 'pay-1',
        account: COA.hutang,
        projectId: PROJECT_ID,
        debit: 40_000_000,
      }),
      makeLine({
        journalId: 'j-s3-m2',
        entryDate: '2026-02-10',
        description: 'Pelunasan hutang material TB Jaya',
        referenceType: 'payable_payment',
        referenceId: 'pay-1',
        account: COA.kas,
        projectId: PROJECT_ID,
        credit: 40_000_000,
      }),
    ];

    const plJan = buildProfitLossFromLines(month1Lines, { [PROJECT_ID]: 'Proyek P1' }, {}, {});
    const cfJan = buildCashFlowFromLines(month1Lines, []);
    const bsJan = buildBalanceSheetFromBalances(balancesFromLines(month1Lines), '2026-01-31');
    expect(plJan.hpp).toBe(40_000_000);
    expect(plJan.netProfit).toBe(-40_000_000);
    expect(cfJan.inflows).toBe(0);
    expect(cfJan.outflows).toBe(0);
    expect(cfJan.netChange).toBe(0);
    expect(bsJan.pasiva.find((r) => r.type === 'hutang_dagang')?.balance).toBe(40_000_000);
    expect(bsJan.isBalanced).toBe(true);
    expect(
      evaluateReportInvariants({
        periodLines: month1Lines,
        reportedNetProfit: plJan.netProfit,
        totalAktiva: bsJan.totalAktiva,
        totalPasiva: bsJan.totalPasiva,
        openingCash: cfJan.openingBalance,
        priorClosingCash: 0,
      }).ok,
    ).toBe(true);

    const plFeb = buildProfitLossFromLines(month2Lines, { [PROJECT_ID]: 'Proyek P1' }, {}, {});
    const cfFeb = buildCashFlowFromLines(month2Lines, month1Lines);
    const bsFeb = buildBalanceSheetFromBalances(balancesFromLines([...month1Lines, ...month2Lines]), '2026-02-28');
    expect(plFeb.hpp).toBe(0);
    expect(plFeb.revenue).toBe(0);
    expect(plFeb.netProfit).toBe(0);
    expect(cfFeb.openingBalance).toBe(0);
    expect(cfFeb.inflows).toBe(0);
    expect(cfFeb.outflows).toBe(40_000_000);
    expect(cfFeb.netChange).toBe(-40_000_000);
    expect(cfFeb.closingBalance).toBe(-40_000_000);
    expect(bsFeb.pasiva.find((r) => r.type === 'hutang_dagang')).toBeUndefined();
    expect(bsFeb.isBalanced).toBe(true);
    expect(bsFeb.totalAktiva).toBe(-40_000_000);
    expect(bsFeb.totalPasiva).toBe(-40_000_000);
    expect(
      evaluateReportInvariants({
        periodLines: month2Lines,
        reportedNetProfit: plFeb.netProfit,
        totalAktiva: bsFeb.totalAktiva,
        totalPasiva: bsFeb.totalPasiva,
        openingCash: cfFeb.openingBalance,
        priorClosingCash: cfJan.closingBalance,
      }).ok,
    ).toBe(true);
  });

  it('S4 — Piutang termin lintas bulan: Bulan 1 Dr piutang 50jt / Cr pendapatan_proyek 50jt; Bulan 2 Dr kas 50jt / Cr piutang 50jt', () => {
    const month1Lines: JournalLineEnriched[] = [
      makeLine({
        journalId: 'j-s4-m1',
        entryDate: '2026-01-18',
        description: 'Terbit invoice termin 1',
        referenceType: 'project_income',
        referenceId: 'recv-1',
        account: COA.piutang,
        projectId: PROJECT_ID,
        debit: 50_000_000,
      }),
      makeLine({
        journalId: 'j-s4-m1',
        entryDate: '2026-01-18',
        description: 'Terbit invoice termin 1',
        referenceType: 'project_income',
        referenceId: 'recv-1',
        account: COA.pendapatan,
        projectId: PROJECT_ID,
        credit: 50_000_000,
      }),
    ];

    const month2Lines: JournalLineEnriched[] = [
      makeLine({
        journalId: 'j-s4-m2',
        entryDate: '2026-02-05',
        description: 'Penerimaan pelunasan piutang termin 1',
        referenceType: 'receivable_receipt',
        referenceId: 'recv-1',
        account: COA.kas,
        projectId: PROJECT_ID,
        debit: 50_000_000,
      }),
      makeLine({
        journalId: 'j-s4-m2',
        entryDate: '2026-02-05',
        description: 'Penerimaan pelunasan piutang termin 1',
        referenceType: 'receivable_receipt',
        referenceId: 'recv-1',
        account: COA.piutang,
        projectId: PROJECT_ID,
        credit: 50_000_000,
      }),
    ];

    const plJan = buildProfitLossFromLines(month1Lines, { [PROJECT_ID]: 'Proyek P1' }, {}, {});
    const cfJan = buildCashFlowFromLines(month1Lines, []);
    const bsJan = buildBalanceSheetFromBalances(balancesFromLines(month1Lines), '2026-01-31');
    expect(plJan.revenue).toBe(50_000_000);
    expect(plJan.netProfit).toBe(50_000_000);
    expect(cfJan.inflows).toBe(0);
    expect(cfJan.closingBalance).toBe(0);
    expect(bsJan.aktiva.find((r) => r.type === 'piutang')?.balance).toBe(50_000_000);
    expect(bsJan.isBalanced).toBe(true);
    expect(
      evaluateReportInvariants({
        periodLines: month1Lines,
        reportedNetProfit: plJan.netProfit,
        totalAktiva: bsJan.totalAktiva,
        totalPasiva: bsJan.totalPasiva,
        openingCash: cfJan.openingBalance,
        priorClosingCash: 0,
      }).ok,
    ).toBe(true);

    const plFeb = buildProfitLossFromLines(month2Lines, { [PROJECT_ID]: 'Proyek P1' }, {}, {});
    const cfFeb = buildCashFlowFromLines(month2Lines, month1Lines);
    const bsFeb = buildBalanceSheetFromBalances(balancesFromLines([...month1Lines, ...month2Lines]), '2026-02-28');
    expect(plFeb.revenue).toBe(0);
    expect(plFeb.netProfit).toBe(0);
    expect(cfFeb.openingBalance).toBe(0);
    expect(cfFeb.inflows).toBe(50_000_000);
    expect(cfFeb.outflows).toBe(0);
    expect(cfFeb.closingBalance).toBe(50_000_000);
    expect(bsFeb.aktiva.find((r) => r.type === 'piutang')).toBeUndefined();
    expect(bsFeb.aktiva.find((r) => r.type === 'kas')?.balance).toBe(50_000_000);
    expect(bsFeb.isBalanced).toBe(true);
    expect(
      evaluateReportInvariants({
        periodLines: month2Lines,
        reportedNetProfit: plFeb.netProfit,
        totalAktiva: bsFeb.totalAktiva,
        totalPasiva: bsFeb.totalPasiva,
        openingCash: cfFeb.openingBalance,
        priorClosingCash: cfJan.closingBalance,
      }).ok,
    ).toBe(true);
  });

  it('S5 — Opex bulanan (sewa & listrik 12jt): masuk pl.opex, TIDAK bocor ke hpp proyek maupun proyek per-proyek', () => {
    const lines: JournalLineEnriched[] = [
      makeLine({ journalId: 'j-s5-rev', entryDate: '2026-03-05', description: 'Pendapatan P1', referenceType: 'project_income', account: COA.kasP1, projectId: PROJECT_ID, debit: 50_000_000 }),
      makeLine({ journalId: 'j-s5-rev', entryDate: '2026-03-05', description: 'Pendapatan P1', referenceType: 'project_income', account: COA.pendapatan, projectId: PROJECT_ID, credit: 50_000_000 }),
      makeLine({ journalId: 'j-s5-hpp', entryDate: '2026-03-07', description: 'HPP Material P1', referenceType: 'project_expense', account: COA.hppMaterial, projectId: PROJECT_ID, debit: 20_000_000 }),
      makeLine({ journalId: 'j-s5-hpp', entryDate: '2026-03-07', description: 'HPP Material P1', referenceType: 'project_expense', account: COA.kasP1, projectId: PROJECT_ID, credit: 20_000_000 }),
      makeLine({ journalId: 'j-s5-opx1', entryDate: '2026-03-10', description: 'Sewa kantor', referenceType: 'opex', referenceId: 'real-sewa', account: COA.opex, projectId: null, debit: 8_000_000 }),
      makeLine({ journalId: 'j-s5-opx1', entryDate: '2026-03-10', description: 'Sewa kantor', referenceType: 'opex', referenceId: 'real-sewa', account: COA.kas, projectId: null, credit: 8_000_000 }),
      makeLine({ journalId: 'j-s5-opx2', entryDate: '2026-03-12', description: 'Listrik kantor', referenceType: 'opex', referenceId: 'real-listrik', account: COA.opex, projectId: null, debit: 4_000_000 }),
      makeLine({ journalId: 'j-s5-opx2', entryDate: '2026-03-12', description: 'Listrik kantor', referenceType: 'opex', referenceId: 'real-listrik', account: COA.kas, projectId: null, credit: 4_000_000 }),
    ];

    const pl = buildProfitLossFromLines(
      lines,
      { [PROJECT_ID]: 'Proyek P1' },
      { 'cat-listrik': 'Listrik & Air', 'cat-sewa': 'Sewa Kantor' },
      {},
      { 'real-sewa': 'cat-sewa', 'real-listrik': 'cat-listrik' },
    );

    expect(pl.revenue).toBe(50_000_000);
    expect(pl.hpp).toBe(20_000_000);
    expect(pl.grossProfit).toBe(30_000_000);
    expect(pl.opex).toBe(12_000_000);
    expect(pl.netProfit).toBe(18_000_000);
    expect(pl.hppBreakdown).toEqual([{ label: 'Proyek P1', amount: 20_000_000 }]);
    expect(pl.opexBreakdown).toEqual([
      { categoryId: 'cat-sewa', categoryName: 'Sewa Kantor', amount: 8_000_000 },
      { categoryId: 'cat-listrik', categoryName: 'Listrik & Air', amount: 4_000_000 },
    ]);

    const projReports = computeSingleSourceProjectReports(lines, { [PROJECT_ID]: 'Proyek P1' });
    expect(projReports[0].expense).toBe(20_000_000);
    expect(projReports[0].accountingProfit).toBe(30_000_000);
  });

  it('S6 — Dividen proyek & bisnis (referenceType: dividend, Dr laba_ditahan / Cr kas): berdampak Rp 0 ke netProfit, tercatat di Neraca & Arus Kas', () => {
    const baseLines: JournalLineEnriched[] = [
      // Modal & saldo awal Laba Ditahan 60jt
      makeLine({ journalId: 'j-s6-open', entryDate: '2026-03-01', description: 'Saldo awal laba ditahan', referenceType: 'manual', account: COA.kas, debit: 60_000_000 }),
      makeLine({ journalId: 'j-s6-open', entryDate: '2026-03-01', description: 'Saldo awal laba ditahan', referenceType: 'manual', account: COA.labaDitahan, credit: 60_000_000 }),
      // Laba proyek bulan berjalan = 50jt (80jt - 30jt)
      makeLine({ journalId: 'j-s6-rev', entryDate: '2026-03-05', description: 'Pendapatan P1', referenceType: 'project_income', account: COA.kasP1, projectId: PROJECT_ID, debit: 80_000_000 }),
      makeLine({ journalId: 'j-s6-rev', entryDate: '2026-03-05', description: 'Pendapatan P1', referenceType: 'project_income', account: COA.pendapatan, projectId: PROJECT_ID, credit: 80_000_000 }),
      makeLine({ journalId: 'j-s6-hpp', entryDate: '2026-03-08', description: 'HPP P1', referenceType: 'project_expense', account: COA.hppMaterial, projectId: PROJECT_ID, debit: 30_000_000 }),
      makeLine({ journalId: 'j-s6-hpp', entryDate: '2026-03-08', description: 'HPP P1', referenceType: 'project_expense', account: COA.kasP1, projectId: PROJECT_ID, credit: 30_000_000 }),
    ];

    const dividendLines: JournalLineEnriched[] = [
      // Dividen proyek Rp 10.000.000
      makeLine({ journalId: 'j-s6-div-proj', entryDate: '2026-03-25', description: 'Dividen Proyek P1', referenceType: 'dividend', referenceId: 'div-p1', account: COA.labaDitahan, projectId: PROJECT_ID, debit: 10_000_000 }),
      makeLine({ journalId: 'j-s6-div-proj', entryDate: '2026-03-25', description: 'Dividen Proyek P1', referenceType: 'dividend', referenceId: 'div-p1', account: COA.kasP1, projectId: PROJECT_ID, credit: 10_000_000 }),
      // Dividen bisnis Rp 15.000.000
      makeLine({ journalId: 'j-s6-div-biz', entryDate: '2026-03-28', description: 'Dividen Bisnis', referenceType: 'dividend', referenceId: 'div-biz', account: COA.labaDitahan, projectId: null, debit: 15_000_000 }),
      makeLine({ journalId: 'j-s6-div-biz', entryDate: '2026-03-28', description: 'Dividen Bisnis', referenceType: 'dividend', referenceId: 'div-biz', account: COA.kas, projectId: null, credit: 15_000_000 }),
    ];

    const allLines = [...baseLines, ...dividendLines];

    const plBefore = buildProfitLossFromLines(baseLines, { [PROJECT_ID]: 'Proyek P1' }, {}, {});
    const plAfter = buildProfitLossFromLines(allLines, { [PROJECT_ID]: 'Proyek P1' }, {}, {});
    expect(plBefore.netProfit).toBe(50_000_000);
    expect(plAfter.revenue).toBe(plBefore.revenue);
    expect(plAfter.hpp).toBe(plBefore.hpp);
    expect(plAfter.opex).toBe(plBefore.opex);
    expect(plAfter.netProfit).toBe(50_000_000);
    expect(plAfter.netProfit - plBefore.netProfit).toBe(0);

    const projAfter = computeSingleSourceProjectReports(allLines, { [PROJECT_ID]: 'Proyek P1' });
    expect(projAfter[0].accountingProfit).toBe(50_000_000);
    // Kas proyek: +80jt - 30jt - 10jt dividen = 40jt
    expect(projAfter[0].cashOutflow).toBe(40_000_000);
    expect(projAfter[0].cashPosition).toBe(40_000_000);

    const cfAfter = buildCashFlowFromLines(allLines, []);
    // Outflow = 30jt HPP + 10jt div proyek + 15jt div bisnis = 55jt
    expect(cfAfter.inflows).toBe(140_000_000);
    expect(cfAfter.outflows).toBe(55_000_000);
    expect(cfAfter.closingBalance).toBe(85_000_000);

    const bsAfter = buildBalanceSheetFromBalances(balancesFromLines(allLines), '2026-03-31');
    const labaDitahanRow = bsAfter.pasiva.find((r) => r.type === 'laba_ditahan');
    expect(labaDitahanRow?.balance).toBe(35_000_000); // 60jt - 10jt - 15jt
    expect(bsAfter.totalAktiva).toBe(85_000_000);
    expect(bsAfter.totalPasiva).toBe(85_000_000);
    expect(bsAfter.isBalanced).toBe(true);

    const invAfter = evaluateReportInvariants({
      periodLines: allLines,
      reportedNetProfit: plAfter.netProfit,
      totalAktiva: bsAfter.totalAktiva,
      totalPasiva: bsAfter.totalPasiva,
      openingCash: cfAfter.openingBalance,
      priorClosingCash: 0,
    });
    expect(invAfter.ok).toBe(true);
    expect(invAfter.bannerMessage).toBeNull();
  });

  it('S7 — Void / reversal lintas bulan: reversal hpp_material 15jt, pendapatan 20jt, & opex 5jt pada 2026-02 TANPA baris 2026-01 tetap tepat', () => {
    // 1. Reversal HPP Material Rp 15jt lintas bulan
    const janHppLines: JournalLineEnriched[] = [
      makeLine({ journalId: 'j-s7-jan-hpp', entryDate: '2026-01-10', description: 'Beli material semen Jan', referenceType: 'project_expense', referenceId: 'cost-s7-1', account: COA.hppMaterial, projectId: PROJECT_ID, debit: 15_000_000 }),
      makeLine({ journalId: 'j-s7-jan-hpp', entryDate: '2026-01-10', description: 'Beli material semen Jan', referenceType: 'project_expense', referenceId: 'cost-s7-1', account: COA.kasP1, projectId: PROJECT_ID, credit: 15_000_000 }),
    ];
    const febHppReversalOnly: JournalLineEnriched[] = [
      makeLine({ journalId: 'j-s7-feb-rev-hpp', entryDate: '2026-02-02', description: 'Void material semen Jan', referenceType: 'reversal', referenceId: 'j-s7-jan-hpp', account: COA.kasP1, projectId: PROJECT_ID, debit: 15_000_000 }),
      makeLine({ journalId: 'j-s7-feb-rev-hpp', entryDate: '2026-02-02', description: 'Void material semen Jan', referenceType: 'reversal', referenceId: 'j-s7-jan-hpp', account: COA.hppMaterial, projectId: PROJECT_ID, credit: 15_000_000 }),
    ];

    const plFebHppOnly = buildProfitLossFromLines(febHppReversalOnly, { [PROJECT_ID]: 'Proyek P1' }, {}, {});
    expect(plFebHppOnly.hpp).toBe(-15_000_000);
    expect(plFebHppOnly.netProfit).toBe(15_000_000);
    expect(plFebHppOnly.hppBreakdown).toEqual([{ label: 'Proyek P1', amount: -15_000_000 }]);

    const plCombinedHpp = buildProfitLossFromLines([...janHppLines, ...febHppReversalOnly], { [PROJECT_ID]: 'Proyek P1' }, {}, {});
    expect(plCombinedHpp.hpp).toBe(0);
    expect(plCombinedHpp.netProfit).toBe(0);

    // 2. Reversal Pendapatan 20jt & Opex 5jt lintas bulan tanpa memuat baris Januari
    const janLines: JournalLineEnriched[] = [
      makeLine({ journalId: 'j-s7-jan-inc', entryDate: '2026-01-15', description: 'Termin P1', referenceType: 'project_income', referenceId: 'inc-1', account: COA.kasP1, projectId: PROJECT_ID, debit: 20_000_000 }),
      makeLine({ journalId: 'j-s7-jan-inc', entryDate: '2026-01-15', description: 'Termin P1', referenceType: 'project_income', referenceId: 'inc-1', account: COA.pendapatan, projectId: PROJECT_ID, credit: 20_000_000 }),
      makeLine({ journalId: 'j-s7-jan-opx', entryDate: '2026-01-20', description: 'Listrik Jan', referenceType: 'opex', referenceId: 'opx-1', account: COA.opex, projectId: null, debit: 5_000_000 }),
      makeLine({ journalId: 'j-s7-jan-opx', entryDate: '2026-01-20', description: 'Listrik Jan', referenceType: 'opex', referenceId: 'opx-1', account: COA.kas, projectId: null, credit: 5_000_000 }),
    ];

    // Hanya baris reversal bulan Februari (2026-02), TANPA memuat baris Januari
    const febReversalOnly: JournalLineEnriched[] = [
      makeLine({ journalId: 'j-s7-feb-rev-inc', entryDate: '2026-02-04', description: 'Void termin P1 Jan', referenceType: 'reversal', referenceId: 'j-s7-jan-inc', account: COA.pendapatan, projectId: PROJECT_ID, debit: 20_000_000 }),
      makeLine({ journalId: 'j-s7-feb-rev-inc', entryDate: '2026-02-04', description: 'Void termin P1 Jan', referenceType: 'reversal', referenceId: 'j-s7-jan-inc', account: COA.kasP1, projectId: PROJECT_ID, credit: 20_000_000 }),
      makeLine({ journalId: 'j-s7-feb-rev-opx', entryDate: '2026-02-06', description: 'Void listrik Jan', referenceType: 'reversal', referenceId: 'j-s7-jan-opx', account: COA.kas, projectId: null, debit: 5_000_000 }),
      makeLine({ journalId: 'j-s7-feb-rev-opx', entryDate: '2026-02-06', description: 'Void listrik Jan', referenceType: 'reversal', referenceId: 'j-s7-jan-opx', account: COA.opex, projectId: null, credit: 5_000_000 }),
    ];

    const plFeb = buildProfitLossFromLines(febReversalOnly, { [PROJECT_ID]: 'Proyek P1' }, {}, {});
    expect(plFeb.revenue).toBe(-20_000_000);
    expect(plFeb.opex).toBe(-5_000_000);
    expect(plFeb.hpp).toBe(0);
    expect(plFeb.grossProfit).toBe(-20_000_000);
    expect(plFeb.netProfit).toBe(-15_000_000);
    expect(plFeb.revenueByProject).toEqual([
      { projectId: PROJECT_ID, projectName: 'Proyek P1', amount: -20_000_000 },
    ]);

    const plCombined = buildProfitLossFromLines([...janLines, ...febReversalOnly], { [PROJECT_ID]: 'Proyek P1' }, {}, {});
    expect(plCombined.revenue).toBe(0);
    expect(plCombined.opex).toBe(0);
    expect(plCombined.netProfit).toBe(0);
  });

  it('S8 — Transaksi susulan pada periode tertutup (periode_terkunci, termasuk lockedPeriods: ["2026-10"]) & imutabilitas jurnal ditolak tegas', async () => {
    // 1. Tutup periode 2026-10 dan 2026-01 melalui snapshot periode tertutup
    mockState.periodSnapshots = [
      { id: 'snap-2026-10', org_id: ORG_ID, period_month: '2026-10-01', snapshot_json: {} },
      { id: 'snap-2026-01', org_id: ORG_ID, period_month: '2026-01-01', snapshot_json: {} },
    ];

    await expect(assertPeriodNotLocked(ORG_ID, '2026-10-15', 'project_expense')).rejects.toThrow(/periode_terkunci/i);
    await expect(assertPeriodNotLocked(ORG_ID, '2026-01-15', 'project_expense')).rejects.toThrow(/periode_terkunci/i);
    await expect(
      createJournalEntry({
        orgId: ORG_ID,
        entryDate: '2026-10-25',
        description: 'Biaya susulan Oktober',
        referenceType: 'project_expense',
        lines: [
          { accountId: COA.hppMaterial.id, debit: 500_000, credit: 0 },
          { accountId: COA.kas.id, debit: 0, credit: 500_000 },
        ],
      }),
    ).rejects.toThrow(/periode_terkunci/i);
    expect(rpcMock).not.toHaveBeenCalled();

    // Tutup periode ulang untuk bulan yang sama harus ditolak
    await expect(
      closeFinancePeriod({ orgId: ORG_ID, periodMonth: '2026-10-01' }),
    ).rejects.toThrow(/sudah ditutup/i);

    // 2. Jadwal penyusutan domain menolak periode terkunci (format YYYY-MM maupun YYYY-MM-DD)
    const depPlan = buildScheduledDepreciationPlan(
      [
        {
          assetId: 'ast-1',
          assetName: 'Molen Beton',
          acquisitionCostRupiah: 12_000_000,
          usefulLifeMonths: 12,
          accumulatedDepreciationRupiah: 0,
        },
      ],
      '2026-10-01',
      ['2026-10'],
    );
    expect(depPlan.ok).toBe(false);
    expect(depPlan.reason).toBe('periode_terkunci');

    // 3. Engine agent menolak entryDate 2026-10-25 dengan lockedPeriods: ['2026-10'] maupun ['2026-10-01']
    for (const lockedPeriods of [['2026-10'], ['2026-10-01']]) {
      const prepLocked = prepareEntry({
        text: 'Beli semen 10 sak @ 65rb proyek Alfa',
        entryDate: '2026-10-25',
        lockedPeriods,
        projects: [{ id: PROJECT_ID, name: 'Proyek Alfa', aliases: ['alfa'] }],
        now: Date.parse('2026-11-01T03:00:00Z'),
      });
      expect(prepLocked.ok).toBe(false);
      if (!prepLocked.ok) {
        expect(prepLocked.error.code).toBe('periode_terkunci');
      }
    }

    // 4. Immutability guard menolak UPDATE & DELETE pada tabel jurnal, hanya izinkan SELECT/INSERT
    expect(() => assertJournalOperationAllowed('SELECT', 'planner_journal_entries')).not.toThrow();
    expect(() => assertJournalOperationAllowed('INSERT', 'planner_journal_lines')).not.toThrow();
    for (const table of ['planner_journal_entries', 'planner_journal_lines', 'planner_journal_allocations'] as const) {
      for (const op of ['UPDATE', 'DELETE'] as const) {
        expect(() => assertJournalOperationAllowed(op, table)).toThrow(JournalImmutabilityError);
        try {
          assertJournalOperationAllowed(op, table);
        } catch (err) {
          expect((err as JournalImmutabilityError).code).toBe('jurnal_tidak_boleh_diubah');
          expect((err as JournalImmutabilityError).sqlstate).toBe('55000');
        }
      }
    }
  });

  it('S9 — Kalimat bebas AI (@agent-core/financeEntryEngine): prepareEntry -> commitEntry nominal Rp 1.200.000 terintegrasi ke P&L, Neraca & invarian', () => {
    // 2026-03-31T17:30:00Z = 2026-04-01 00:30 WIB -> "kemarin" WIB = 2026-03-31
    const prep = prepareEntry({
      text: 'beli semen 15 sak @ 80rb proyek P1 kemarin',
      projects: [{ id: PROJECT_ID, name: 'Proyek P1', aliases: ['p1'] }],
      wallets: [{ id: COA.kasP1.id, name: 'Kas Proyek P1', aliases: ['kas p1'] }],
      now: Date.parse('2026-03-31T17:30:00Z'),
    });

    expect(prep.ok).toBe(true);
    if (!prep.ok || prep.status !== 'prepared') {
      throw new Error(`prepareEntry gagal: ${JSON.stringify(prep)}`);
    }

    expect(prep.intent).toBe('catat_biaya_proyek');
    expect(prep.eventCode).toBe('project_cost_material');
    expect(prep.projectId).toBe(PROJECT_ID);
    expect(prep.entryDate).toBe('2026-03-31');
    expect(prep.amount).toBe(1_200_000);
    expect(Number.isInteger(prep.amount)).toBe(true);
    expect(linesAreBalanced(prep.lines)).toBe(true);

    const committed = commitEntry({
      prepareToken: prep.prepareToken,
      idempotencyKey: 's9-semen-15-sak-1200k',
      now: Date.parse('2026-03-31T17:31:00Z'),
    });

    expect(committed.ok).toBe(true);
    if (!committed.ok) return;

    expect(committed.status).toBe('committed');
    expect(committed.entry.amount).toBe(1_200_000);
    expect(committed.entry.entryDate).toBe('2026-03-31');
    expect(linesAreBalanced(committed.entry.lines)).toBe(true);

    const totalDr = committed.entry.lines.reduce((s, l) => s + l.debit, 0);
    const totalCr = committed.entry.lines.reduce((s, l) => s + l.credit, 0);
    expect(totalDr).toBe(1_200_000);
    expect(totalCr).toBe(1_200_000);
    expect(totalDr).toBe(totalCr);
    expect(committed.entry.lines).toEqual([
      { role: 'hpp_material', debit: 1_200_000, credit: 0 },
      { role: 'kas', debit: 0, credit: 1_200_000 },
    ]);

    // Integrasi baris jurnal hasil commitEntry ke laporan P&L, Neraca & invarian K1
    const ledgerLines: JournalLineEnriched[] = [
      makeLine({ journalId: 'j-s9-modal', entryDate: '2026-03-01', description: 'Modal awal', referenceType: 'manual', account: COA.kasP1, projectId: PROJECT_ID, debit: 5_000_000 }),
      makeLine({ journalId: 'j-s9-modal', entryDate: '2026-03-01', description: 'Modal awal', referenceType: 'manual', account: COA.modal, credit: 5_000_000 }),
      ...committed.entry.lines.map((l) =>
        makeLine({
          journalId: committed.entry.id,
          entryDate: committed.entry.entryDate,
          description: 'Beli semen 15 sak @ 80rb proyek P1',
          referenceType: 'project_expense',
          account: l.role === 'hpp_material' ? COA.hppMaterial : COA.kasP1,
          projectId: committed.entry.projectId,
          debit: l.debit,
          credit: l.credit,
        }),
      ),
    ];

    const pl = buildProfitLossFromLines(ledgerLines, { [PROJECT_ID]: 'Proyek P1' }, {}, {});
    const bs = buildBalanceSheetFromBalances(balancesFromLines(ledgerLines), '2026-03-31');
    const cf = buildCashFlowFromLines(ledgerLines, []);

    expect(pl.hpp).toBe(1_200_000);
    expect(pl.hppByRapType?.material).toBe(1_200_000);
    expect(pl.netProfit).toBe(-1_200_000);
    expect(bs.totalAktiva).toBe(3_800_000);
    expect(bs.totalPasiva).toBe(3_800_000);
    expect(bs.isBalanced).toBe(true);
    expect(cf.outflows).toBe(1_200_000);
    expect(cf.closingBalance).toBe(3_800_000);

    const inv = evaluateReportInvariants({
      periodLines: ledgerLines,
      reportedNetProfit: pl.netProfit,
      totalAktiva: bs.totalAktiva,
      totalPasiva: bs.totalPasiva,
      openingCash: cf.openingBalance,
      priorClosingCash: 0,
    });
    expect(inv.ok).toBe(true);
    expect(inv.bannerMessage).toBeNull();
  });

  describe('S10 — Skala >5.000 entri, batas waktu WIB 23:30 & 00:30, invarian gagal -> banner merah, & struktural SQL K1', () => {
    it('S10a — Skala 5.200 entri (10.400 baris) @ Rp 100.000 via buildFinanceReportBundle: .range() 6 halaman, 0 entri terpotong, sum = Rp 520.000.000, seluruh invarian K1 ok === true', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-03-31T10:00:00Z')); // 17:00 WIB -> todayWib = 2026-03-31

      const TOTAL_ENTRIES = 5200;
      const PER_ENTRY = 100_000;
      const EXPECTED_HPP = TOTAL_ENTRIES * PER_ENTRY; // 520.000.000

      mockState.projects = [{ id: PROJECT_ID, org_id: ORG_ID, name: 'Proyek P1', finance_report_month: null }];
      mockState.journalEntries = Array.from({ length: TOTAL_ENTRIES }, (_, i) => {
        const seq = i + 1;
        const day = String((i % 31) + 1).padStart(2, '0');
        return {
          id: `j-5200-${seq}`,
          org_id: ORG_ID,
          entry_date: `2026-03-${day}`,
          description: `Material batch #${seq}`,
          reference_type: 'project_expense',
          reference_id: `cost-5200-${seq}`,
          lines: [
            {
              account_id: COA.hppMaterial.id,
              debit: PER_ENTRY,
              credit: 0,
              project_id: PROJECT_ID,
              party_id: null,
              account: {
                id: COA.hppMaterial.id,
                name: COA.hppMaterial.name,
                type: COA.hppMaterial.type,
                category: COA.hppMaterial.category,
                project_id: null,
              },
            },
            {
              account_id: COA.kasP1.id,
              debit: 0,
              credit: PER_ENTRY,
              project_id: PROJECT_ID,
              party_id: null,
              account: {
                id: COA.kasP1.id,
                name: COA.kasP1.name,
                type: COA.kasP1.type,
                category: COA.kasP1.category,
                project_id: PROJECT_ID,
              },
            },
          ],
        };
      });
      mockState.accounts = [
        { id: COA.hppMaterial.id, org_id: ORG_ID, name: COA.hppMaterial.name, is_active: true, current_balance: EXPECTED_HPP },
        { id: COA.kasP1.id, org_id: ORG_ID, name: COA.kasP1.name, is_active: true, current_balance: -EXPECTED_HPP },
      ];

      const bundle = await buildFinanceReportBundle({
        orgId: ORG_ID,
        dateFrom: '2026-03-01',
        dateTo: '2026-03-31',
      });

      const periodRangeCalls = mockState.rangeCalls.filter((r) => r.table === 'planner_journal_entries');
      // 3 query di buildFinanceReportBundle (period, upTo, before): query period & upTo masing-masing 6 halaman (.range 0..999 s/d 5000..5999)
      expect(periodRangeCalls.length).toBeGreaterThanOrEqual(12);
      expect(periodRangeCalls.some((r) => r.from === 0 && r.to === 999)).toBe(true);
      expect(periodRangeCalls.some((r) => r.from === 5000 && r.to === 5999)).toBe(true);

      expect(bundle.profitLoss.hpp).toBe(EXPECTED_HPP);
      expect(bundle.profitLoss.netProfit).toBe(-EXPECTED_HPP);
      expect(bundle.projects[0].expense).toBe(EXPECTED_HPP);
      expect(bundle.cashFlow.outflows).toBe(EXPECTED_HPP);
      expect(bundle.balanceSheet.totalAktiva).toBe(-EXPECTED_HPP);
      expect(bundle.balanceSheet.totalPasiva).toBe(-EXPECTED_HPP);
      expect(bundle.balanceSheet.isBalanced).toBe(true);
      expect(bundle.integrityWarnings).toEqual([]);
      expect(bundle.invariants).toBeDefined();
      expect(bundle.invariants!.ok).toBe(true);
      expect(bundle.invariants!.bannerMessage).toBeNull();
      expect(bundle.invariants!.checks.every((c) => c.passed)).toBe(true);
      expect(Number.isInteger(bundle.profitLoss.hpp)).toBe(true);
      expect(Number.isInteger(bundle.profitLoss.netProfit)).toBe(true);
    });

    it('S10b-projectId — loadAllJournalLinesUpTo mengatribusikan line.project_id === "proj-b" saat akun pendapatan_proyek shared (acc.project_id === null)', async () => {
      mockState.journalEntries = [
        {
          id: 'j-shared-proj-b',
          org_id: ORG_ID,
          entry_date: '2026-03-20',
          description: 'Termin Proyek B via akun pendapatan shared',
          reference_type: 'project_income',
          reference_id: 'inc-proj-b',
          lines: [
            {
              account_id: COA.kas.id,
              debit: 25_000_000,
              credit: 0,
              project_id: 'proj-b',
              party_id: null,
              account: {
                id: COA.kas.id,
                name: COA.kas.name,
                type: COA.kas.type,
                category: COA.kas.category,
                project_id: null,
              },
            },
            {
              account_id: COA.pendapatan.id,
              debit: 0,
              credit: 25_000_000,
              project_id: 'proj-b',
              party_id: null,
              account: {
                id: COA.pendapatan.id,
                name: COA.pendapatan.name,
                type: COA.pendapatan.type,
                category: COA.pendapatan.category,
                project_id: null,
              },
            },
          ],
        },
      ];

      const upToLines = await loadAllJournalLinesUpTo(ORG_ID, '2026-03-31');
      const revLine = upToLines.find((l) => l.accountType === 'pendapatan_proyek');
      expect(revLine).toBeDefined();
      expect(revLine?.projectId).toBe('proj-b');
    });

    it('S10c — Batas waktu WIB 23:30 (2026-03-31T16:30:00Z) vs 00:30 (2026-03-31T17:30:00Z): todayWib, toWibDateString, monthRangeWib, prevDayWib', async () => {
      const wib2330 = new Date('2026-03-31T16:30:00Z'); // 23:30 WIB pada 31 Mar
      const wib0030 = new Date('2026-03-31T17:30:00Z'); // 00:30 WIB pada 1 Apr

      expect(orgToday('Asia/Jakarta', wib2330)).toBe('2026-03-31');
      expect(todayWib(wib2330)).toBe('2026-03-31');
      expect(toWibDateString(wib2330)).toBe('2026-03-31');
      expect(toWibDateString('2026-03-31T16:30:00Z')).toBe('2026-03-31');
      expect(monthRangeWib('2026-03-31T16:30:00Z')).toMatchObject({
        periodMonth: '2026-03-01',
        monthYm: '2026-03',
        dateFrom: '2026-03-01',
        dateTo: '2026-03-31',
      });
      expect(monthRangeWib(wib2330)).toMatchObject({
        periodMonth: '2026-03-01',
        monthYm: '2026-03',
        dateFrom: '2026-03-01',
        dateTo: '2026-03-31',
      });

      expect(orgToday('Asia/Jakarta', wib0030)).toBe('2026-04-01');
      expect(todayWib(wib0030)).toBe('2026-04-01');
      expect(toWibDateString(wib0030)).toBe('2026-04-01');
      expect(toWibDateString('2026-03-31T17:30:00Z')).toBe('2026-04-01');
      expect(monthRangeWib('2026-03-31T17:30:00Z')).toMatchObject({
        periodMonth: '2026-04-01',
        monthYm: '2026-04',
        dateFrom: '2026-04-01',
        dateTo: '2026-04-30',
      });
      expect(monthRangeWib(wib0030)).toMatchObject({
        periodMonth: '2026-04-01',
        monthYm: '2026-04',
        dateFrom: '2026-04-01',
        dateTo: '2026-04-30',
      });

      expect(prevDayWib('2026-04-01')).toBe('2026-03-31');
      expect(prevDayWib('2026-03-01')).toBe('2026-02-28');
      expect(prevMonthWib('2026-04-01')).toBe('2026-03-01');
      expect(prevMonthWib('2026-01')).toBe('2025-12-01');

      // Pastikan buildCashFlowReport pada 2026-04-01 memakai cutoff prevDayWib = 2026-03-31
      mockState.journalEntries = [
        {
          id: 'j-mar31',
          org_id: ORG_ID,
          entry_date: '2026-03-31',
          description: 'Kas akhir Maret',
          reference_type: 'project_income',
          reference_id: 'inc-mar',
          lines: [
            {
              account_id: COA.kasP1.id,
              debit: 12_000_000,
              credit: 0,
              project_id: PROJECT_ID,
              party_id: null,
              account: COA.kasP1,
            },
          ],
        },
      ];
      const cfApr = await buildCashFlowReport({
        orgId: ORG_ID,
        dateFrom: '2026-04-01',
        dateTo: '2026-04-30',
      });
      const upToQuery = mockState.journalQueries.find((q) => !q.gteEntryDate && q.lteEntryDate);
      expect(upToQuery?.lteEntryDate).toBe('2026-03-31');
      expect(cfApr.openingBalance).toBe(12_000_000);
    });

    it('S10d — Invarian gagal -> banner merah: (a) missing_account_join, (b) legacy_laba_unreclassified, (c) balanced_journals, (d) current_balance_matches_replay, (e) pl_matches_account_balances, (f) balance_sheet_balanced', async () => {
      // (a) Baris dengan account: null memicu missing_account_join -> banner PERINGATAN INTEGRITAS
      mockState.journalEntries = [
        {
          id: 'j-orphan-1',
          org_id: ORG_ID,
          entry_date: '2026-03-10',
          description: 'Baris yatim tanpa akun COA',
          reference_type: 'project_expense',
          reference_id: 'orphan-1',
          lines: [
            {
              account_id: 'acc-hilang',
              debit: 3_500_000,
              credit: 0,
              project_id: PROJECT_ID,
              party_id: null,
              account: null,
            },
            {
              account_id: COA.kasP1.id,
              debit: 0,
              credit: 3_500_000,
              project_id: PROJECT_ID,
              party_id: null,
              account: {
                id: COA.kasP1.id,
                name: COA.kasP1.name,
                type: COA.kasP1.type,
                category: COA.kasP1.category,
                project_id: PROJECT_ID,
              },
            },
          ],
        },
      ];

      const loadedOrphan = await loadEnrichedJournalLinesWithDiagnostics({
        orgId: ORG_ID,
        dateFrom: '2026-03-01',
        dateTo: '2026-03-31',
      });
      expect(loadedOrphan.integrityWarnings).toHaveLength(1);
      expect(loadedOrphan.integrityWarnings[0]).toMatchObject({
        code: 'missing_account_join',
        severity: 'error',
        count: 1,
        amountRupiah: 3_500_000,
      });

      const invOrphan = evaluateReportInvariants({
        periodLines: loadedOrphan.lines,
        reportedNetProfit: 0,
        totalAktiva: -3_500_000,
        totalPasiva: -3_500_000,
        loaderWarnings: loadedOrphan.integrityWarnings,
      });
      expect(invOrphan.ok).toBe(false);
      expect(invOrphan.failedChecks.some((f) => f.code === 'no_missing_account_lines')).toBe(true);
      expect(invOrphan.bannerMessage).toContain('PERINGATAN INTEGRITAS');

      // Juga pastikan buildFinanceReportBundle mengembalikan invariants.ok === false dan bannerMessage non-null
      mockState.projects = [{ id: PROJECT_ID, org_id: ORG_ID, name: 'Proyek P1', finance_report_month: null }];
      const bundleOrphan = await buildFinanceReportBundle({
        orgId: ORG_ID,
        dateFrom: '2026-03-01',
        dateTo: '2026-03-31',
      });
      expect(bundleOrphan.integrityWarnings?.some((w) => w.code === 'missing_account_join')).toBe(true);
      expect(bundleOrphan.invariants?.ok).toBe(false);
      expect(bundleOrphan.invariants?.bannerMessage).not.toBeNull();
      expect(bundleOrphan.invariants?.bannerMessage).toContain('PERINGATAN INTEGRITAS');

      // (b) Baris akun 'laba' legacy operasional memicu legacy_laba_unreclassified
      const legacyLines: JournalLineEnriched[] = [
        makeLine({
          journalId: 'j-legacy-1',
          entryDate: '2026-03-11',
          description: 'Transaksi lama di akun laba',
          referenceType: 'project_income',
          referenceId: 'inc-leg',
          account: COA.kasP1,
          projectId: PROJECT_ID,
          debit: 10_000_000,
        }),
        makeLine({
          journalId: 'j-legacy-1',
          entryDate: '2026-03-11',
          description: 'Transaksi lama di akun laba',
          referenceType: 'project_income',
          referenceId: 'inc-leg',
          account: COA.labaLegacy,
          projectId: PROJECT_ID,
          credit: 10_000_000,
        }),
      ];
      const plLegacy = computeSingleSourceProfitLoss({ lines: legacyLines });
      expect(plLegacy.integrityWarnings.some((w) => w.code === 'legacy_laba_unreclassified')).toBe(true);
      const invLegacy = evaluateReportInvariants({
        periodLines: legacyLines,
        reportedNetProfit: plLegacy.netProfit,
        totalAktiva: 10_000_000,
        totalPasiva: 10_000_000,
        loaderWarnings: plLegacy.integrityWarnings,
      });
      expect(invLegacy.ok).toBe(false);
      expect(invLegacy.failedChecks.some((f) => f.code === 'no_missing_account_lines')).toBe(true);
      expect(invLegacy.bannerMessage).toContain('PERINGATAN INTEGRITAS');

      // (c) Jurnal tidak seimbang (debit !== credit) memicu balanced_journals gagal
      const unbalancedLines: JournalLineEnriched[] = [
        makeLine({
          journalId: 'j-unbal-1',
          entryDate: '2026-03-12',
          account: COA.hppMaterial,
          projectId: PROJECT_ID,
          debit: 5_000_000,
        }),
        makeLine({
          journalId: 'j-unbal-1',
          entryDate: '2026-03-12',
          account: COA.kasP1,
          projectId: PROJECT_ID,
          credit: 4_000_000,
        }),
      ];
      const invUnbal = evaluateReportInvariants({
        periodLines: unbalancedLines,
        reportedNetProfit: -5_000_000,
        totalAktiva: -4_000_000,
        totalPasiva: -5_000_000,
      });
      expect(invUnbal.ok).toBe(false);
      expect(invUnbal.failedChecks.some((f) => f.code === 'balanced_journals')).toBe(true);
      expect(invUnbal.bannerMessage).toContain('PERINGATAN INTEGRITAS');

      // (d) current_balance berbeda dari replay memicu current_balance_matches_replay gagal
      const balancedReplayLines: JournalLineEnriched[] = [
        makeLine({ journalId: 'j-drift-1', entryDate: '2026-03-13', account: COA.kas, debit: 10_000_000 }),
        makeLine({ journalId: 'j-drift-1', entryDate: '2026-03-13', account: COA.modal, credit: 10_000_000 }),
      ];
      const invDrift = evaluateReportInvariants({
        periodLines: balancedReplayLines,
        reportedNetProfit: 0,
        totalAktiva: 10_000_000,
        totalPasiva: 10_000_000,
        allLinesReplay: balancedReplayLines,
        accountsLive: [
          { id: COA.kas.id, name: COA.kas.name, current_balance: 9_000_000 }, // drift -1jt!
          { id: COA.modal.id, name: COA.modal.name, current_balance: 10_000_000 },
        ],
      });
      expect(invDrift.ok).toBe(false);
      const driftCheck = invDrift.failedChecks.find((f) => f.code === 'current_balance_matches_replay');
      expect(driftCheck).toBeDefined();
      expect(driftCheck!.diffRupiah).toBe(1_000_000);
      expect(invDrift.bannerMessage).toContain('PERINGATAN INTEGRITAS');

      // (e) P&L tidak cocok saldo akun memicu pl_matches_account_balances gagal
      const plMismatchLines: JournalLineEnriched[] = [
        makeLine({ journalId: 'j-pl-1', entryDate: '2026-03-14', account: COA.kasP1, projectId: PROJECT_ID, debit: 20_000_000 }),
        makeLine({ journalId: 'j-pl-1', entryDate: '2026-03-14', account: COA.pendapatan, projectId: PROJECT_ID, credit: 20_000_000 }),
      ];
      const invPlMismatch = evaluateReportInvariants({
        periodLines: plMismatchLines,
        reportedNetProfit: 15_000_000, // seharusnya 20jt!
        totalAktiva: 20_000_000,
        totalPasiva: 20_000_000,
      });
      expect(invPlMismatch.ok).toBe(false);
      expect(invPlMismatch.failedChecks.some((f) => f.code === 'pl_matches_account_balances')).toBe(true);
      expect(invPlMismatch.bannerMessage).not.toBeNull();
      expect(invPlMismatch.bannerMessage).toContain('PERINGATAN INTEGRITAS');

      // (f) Aktiva != Pasiva memicu balance_sheet_balanced gagal
      const invBsUnbal = evaluateReportInvariants({
        periodLines: plMismatchLines,
        reportedNetProfit: 20_000_000,
        totalAktiva: 20_000_000,
        totalPasiva: 18_000_000, // tidak seimbang 2jt!
      });
      expect(invBsUnbal.ok).toBe(false);
      expect(invBsUnbal.failedChecks.some((f) => f.code === 'balance_sheet_balanced')).toBe(true);
      expect(invBsUnbal.bannerMessage).not.toBeNull();
      expect(invBsUnbal.bannerMessage).toContain('PERINGATAN INTEGRITAS');
    });

    it('S10e — Uji struktural SQL migrasi & rollback K1: BLOCKED remote, 3 RPC SECURITY INVOKER + is_org_member, & bebas UPDATE/DELETE jurnal', () => {
      const migrationPath = resolve(
        REPO_ROOT,
        'my-supabase-project/supabase/migrations/20261206100000_k1_ledger_truth_and_aggregation.sql',
      );
      const rollbackPath = resolve(
        REPO_ROOT,
        'my-supabase-project/supabase/rollbacks/20261206100000_k1_ledger_truth_and_aggregation.sql',
      );

      const migrationSql = readFileSync(migrationPath, 'utf8');
      const rollbackSql = readFileSync(rollbackPath, 'utf8');

      expect(migrationSql).toMatch(/BLOCKED remote/i);
      expect(migrationSql).toContain('planner_finance_reclassify_legacy_laba');
      expect(migrationSql).toContain('planner_finance_period_summary');
      expect(migrationSql).toContain('planner_finance_account_balance_drift');
      expect(migrationSql).toMatch(/SECURITY\s+INVOKER/i);
      expect(migrationSql).toContain('is_org_member');

      // Pastikan ketiga fungsi memakai SECURITY INVOKER dan cek is_org_member
      const invokerMatches = migrationSql.match(/SECURITY\s+INVOKER/gi) ?? [];
      expect(invokerMatches.length).toBeGreaterThanOrEqual(3);
      const orgMemberMatches = migrationSql.match(/public\.is_org_member\s*\(/gi) ?? [];
      expect(orgMemberMatches.length).toBeGreaterThanOrEqual(3);

      // Pastikan rollback membersihkan ketiga fungsi & indeks & default
      expect(rollbackSql).toMatch(/DROP\s+FUNCTION\s+IF\s+EXISTS\s+public\.planner_finance_reclassify_legacy_laba/i);
      expect(rollbackSql).toMatch(/DROP\s+FUNCTION\s+IF\s+EXISTS\s+public\.planner_finance_period_summary/i);
      expect(rollbackSql).toMatch(/DROP\s+FUNCTION\s+IF\s+EXISTS\s+public\.planner_finance_account_balance_drift/i);

      // Bebas UPDATE/DELETE pada tabel jurnal (setelah membersihkan komentar)
      const cleanedMigration = stripSqlComments(migrationSql);
      const cleanedRollback = stripSqlComments(rollbackSql);
      const forbiddenJournalMutations = [
        /\bUPDATE\s+(?:public\.)?planner_journal_entries\b/i,
        /\bDELETE\s+FROM\s+(?:public\.)?planner_journal_entries\b/i,
        /\bUPDATE\s+(?:public\.)?planner_journal_lines\b/i,
        /\bDELETE\s+FROM\s+(?:public\.)?planner_journal_lines\b/i,
        /\bUPDATE\s+(?:public\.)?planner_journal_allocations\b/i,
        /\bDELETE\s+FROM\s+(?:public\.)?planner_journal_allocations\b/i,
      ];

      for (const pattern of forbiddenJournalMutations) {
        expect(cleanedMigration).not.toMatch(pattern);
        expect(cleanedRollback).not.toMatch(pattern);
      }
    });

    it('S10f — Pembulatan integer rupiah: nol desimal (Number.isInteger === true) di seluruh output P&L, Neraca, Arus Kas, & Proyek', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-03-31T10:00:00Z'));

      // Masukkan angka pecahan desimal dari DB/input untuk memastikan seluruh output dibulatkan integer rupiah
      const decimalLines: JournalLineEnriched[] = [
        makeLine({ journalId: 'j-dec-1', entryDate: '2026-03-05', description: 'Termin pecahan', referenceType: 'project_income', account: COA.kasP1, projectId: PROJECT_ID, debit: 10_000_000.4 }),
        makeLine({ journalId: 'j-dec-1', entryDate: '2026-03-05', description: 'Termin pecahan', referenceType: 'project_income', account: COA.pendapatan, projectId: PROJECT_ID, credit: 10_000_000.4 }),
        makeLine({ journalId: 'j-dec-2', entryDate: '2026-03-10', description: 'HPP pecahan', referenceType: 'project_expense', account: COA.hppMaterial, projectId: PROJECT_ID, debit: 3_333_333.6 }),
        makeLine({ journalId: 'j-dec-2', entryDate: '2026-03-10', description: 'HPP pecahan', referenceType: 'project_expense', account: COA.kasP1, projectId: PROJECT_ID, credit: 3_333_333.6 }),
        makeLine({ journalId: 'j-dec-3', entryDate: '2026-03-15', description: 'Opex pecahan', referenceType: 'opex', referenceId: 'real-dec', account: COA.opex, projectId: null, debit: 1_234_567.8 }),
        makeLine({ journalId: 'j-dec-3', entryDate: '2026-03-15', description: 'Opex pecahan', referenceType: 'opex', referenceId: 'real-dec', account: COA.kas, projectId: null, credit: 1_234_567.8 }),
      ];

      // Masukkan raw entries dengan nilai desimal langsung ke mock DB (melewati makeLine)
      mockState.projects = [{ id: PROJECT_ID, org_id: ORG_ID, name: 'Proyek P1', finance_report_month: null }];
      mockState.opexCategories = [{ id: 'cat-dec', org_id: ORG_ID, name: 'Utilitas' }];
      mockState.opexRealizations = [{ id: 'real-dec', org_id: ORG_ID, category_id: 'cat-dec' }];
      const toAccRef = (a: AccountMeta) => ({
        id: a.id,
        name: a.name,
        type: a.type,
        category: a.category,
        project_id: a.projectId,
      });

      mockState.journalEntries = [
        {
          id: 'j-dec-1',
          org_id: ORG_ID,
          entry_date: '2026-03-05',
          description: 'Termin pecahan',
          reference_type: 'project_income',
          reference_id: 'inc-dec-1',
          lines: [
            { account_id: COA.kasP1.id, debit: 10_000_000.4, credit: 0, project_id: PROJECT_ID, party_id: null, account: toAccRef(COA.kasP1) },
            { account_id: COA.pendapatan.id, debit: 0, credit: 10_000_000.4, project_id: PROJECT_ID, party_id: null, account: toAccRef(COA.pendapatan) },
          ],
        },
        {
          id: 'j-dec-2',
          org_id: ORG_ID,
          entry_date: '2026-03-10',
          description: 'HPP pecahan',
          reference_type: 'project_expense',
          reference_id: 'cost-dec-2',
          lines: [
            { account_id: COA.hppMaterial.id, debit: 3_333_333.6, credit: 0, project_id: PROJECT_ID, party_id: null, account: toAccRef(COA.hppMaterial) },
            { account_id: COA.kasP1.id, debit: 0, credit: 3_333_333.6, project_id: PROJECT_ID, party_id: null, account: toAccRef(COA.kasP1) },
          ],
        },
        {
          id: 'j-dec-3',
          org_id: ORG_ID,
          entry_date: '2026-03-15',
          description: 'Opex pecahan',
          reference_type: 'opex',
          reference_id: 'real-dec',
          lines: [
            { account_id: COA.opex.id, debit: 1_234_567.8, credit: 0, project_id: null, party_id: null, account: toAccRef(COA.opex) },
            { account_id: COA.kas.id, debit: 0, credit: 1_234_567.8, project_id: null, party_id: null, account: toAccRef(COA.kas) },
          ],
        },
      ];

      const replayBal = aggregateAccountBalancesFromLines(decimalLines);
      mockState.accounts = [
        { id: COA.kasP1.id, org_id: ORG_ID, name: COA.kasP1.name, is_active: true, current_balance: replayBal.get(COA.kasP1.id)!.balance },
        { id: COA.kas.id, org_id: ORG_ID, name: COA.kas.name, is_active: true, current_balance: replayBal.get(COA.kas.id)!.balance },
        { id: COA.pendapatan.id, org_id: ORG_ID, name: COA.pendapatan.name, is_active: true, current_balance: replayBal.get(COA.pendapatan.id)!.balance },
        { id: COA.hppMaterial.id, org_id: ORG_ID, name: COA.hppMaterial.name, is_active: true, current_balance: replayBal.get(COA.hppMaterial.id)!.balance },
        { id: COA.opex.id, org_id: ORG_ID, name: COA.opex.name, is_active: true, current_balance: replayBal.get(COA.opex.id)!.balance },
      ];

      const bundle = await buildFinanceReportBundle({
        orgId: ORG_ID,
        dateFrom: '2026-03-01',
        dateTo: '2026-03-31',
      });

      const assertAllNumbersInteger = (val: unknown, path: string) => {
        if (typeof val === 'number') {
          expect(Number.isInteger(val), `Expected integer at ${path}, got ${val}`).toBe(true);
          return;
        }
        if (Array.isArray(val)) {
          val.forEach((item, idx) => assertAllNumbersInteger(item, `${path}[${idx}]`));
          return;
        }
        if (val && typeof val === 'object') {
          for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
            assertAllNumbersInteger(v, `${path}.${k}`);
          }
        }
      };

      assertAllNumbersInteger(bundle.profitLoss, 'profitLoss');
      assertAllNumbersInteger(bundle.balanceSheet, 'balanceSheet');
      assertAllNumbersInteger(bundle.cashFlow, 'cashFlow');
      assertAllNumbersInteger(bundle.projects, 'projects');
      expect(bundle.balanceSheet.isBalanced).toBe(true);
      expect(bundle.invariants?.ok).toBe(true);
    });
  });
});
