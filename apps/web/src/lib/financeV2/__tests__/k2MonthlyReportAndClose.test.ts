import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
    bankReconciliations: [] as MockTableRow[],
    revenueSchedules: [] as MockTableRow[],
    fixedAssets: [] as MockTableRow[],
    atomicRpcCalls: [] as Array<Record<string, unknown>>,
    postJournalRpcCalls: [] as Array<Record<string, unknown>>,
    deleteCalls: [] as Array<{ table: string; deletedCount: number }>,
    atomicRpcBehavior: 'success' as 'success' | 'pgrst202',
    postJournalBehavior: 'success' as 'success' | 'error',
    postJournalErrorMessage: 'Simulated createJournalEntry failure',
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
      case 'planner_bank_reconciliations':
        return state.bankReconciliations;
      case 'planner_revenue_recognition_schedules':
        return state.revenueSchedules;
      case 'planner_fixed_assets':
        return state.fixedAssets;
      default:
        return [];
    }
  }

  function createBuilder(table: string) {
    const predicates: Array<(row: MockTableRow) => boolean> = [];
    let rangeFrom: number | undefined;
    let rangeTo: number | undefined;
    let limitCount: number | undefined;
    let mode: 'select' | 'insert' | 'delete' = 'select';
    let insertPayload: MockTableRow | MockTableRow[] | null = null;
    let singleMode: 'none' | 'single' | 'maybeSingle' = 'none';

    const execute = async () => {
      const tableRows = rowsForTable(table);

      if (mode === 'insert' && insertPayload) {
        const items = Array.isArray(insertPayload) ? insertPayload : [insertPayload];
        const inserted = items.map((item, idx) => ({
          id: (item.id as string) || `${table}-row-${tableRows.length + idx + 1}`,
          ...item,
        }));
        tableRows.push(...inserted);
        if (singleMode === 'single') return { data: inserted[0], error: null };
        if (singleMode === 'maybeSingle') return { data: inserted[0] ?? null, error: null };
        return { data: inserted, error: null };
      }

      if (mode === 'delete') {
        let deletedCount = 0;
        for (let i = tableRows.length - 1; i >= 0; i -= 1) {
          if (predicates.every((fn) => fn(tableRows[i]))) {
            tableRows.splice(i, 1);
            deletedCount += 1;
          }
        }
        state.deleteCalls.push({ table, deletedCount });
        return { data: null, count: deletedCount, error: null };
      }

      const matched = tableRows.filter((row) => predicates.every((fn) => fn(row)));
      const usedRange = rangeFrom !== undefined && rangeTo !== undefined;
      let sliced = usedRange
        ? matched.slice(rangeFrom, rangeTo! + 1)
        : matched.slice(0, state.postgrestMaxRows);

      if (limitCount !== undefined) {
        sliced = sliced.slice(0, limitCount);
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
      delete() {
        mode = 'delete';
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
        predicates.push((row) => String(row[col] ?? '') >= val);
        return builder;
      },
      lte(col: string, val: string) {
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
    rpcMock: vi.fn(async (fnName: string, args: Record<string, unknown> = {}) => {
      if (fnName === 'planner_finance_close_period_atomic') {
        state.atomicRpcCalls.push(args);
        if (state.atomicRpcBehavior === 'pgrst202') {
          return {
            data: null,
            error: {
              code: 'PGRST202',
              message: 'Could not find the function public.planner_finance_close_period_atomic in the schema cache',
            },
          };
        }
        const snapId = `snap-atomic-${state.periodSnapshots.length + 1}`;
        state.periodSnapshots.push({
          id: snapId,
          org_id: args.p_org_id,
          period_month: args.p_period_month,
          snapshot_json: args.p_snapshot_json,
          closed_by: args.p_closed_by,
        });
        return {
          data: {
            snapshot_id: snapId,
            period_month: args.p_period_month,
          },
          error: null,
        };
      }

      if (fnName === 'planner_post_journal') {
        state.postJournalRpcCalls.push(args);
        if (state.postJournalBehavior === 'error') {
          return {
            data: null,
            error: { message: state.postJournalErrorMessage },
          };
        }
        const jId = `je-rpc-${state.journalEntries.length + 1}`;
        return { data: jId, error: null };
      }

      return { data: null, error: null };
    }),
  };
});

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
  },
}));

import { toRupiah } from '@domain/journal';
import {
  buildMonthlyFinanceReport,
  detectMonthlyLedgerAnomalies,
} from '@domain/monthlyFinanceReport';
import { runEndOfMonthDraftCronForOrg } from '@domain/monthlyCloseCron';
import { evaluateMonthCloseChecklist } from '@domain/proactiveFinance';
import {
  closeFinancePeriod,
  previewMonthCloseGate,
} from '../../../services/financeV2/periodCloseService';

const ORG_ID = 'org-k2-test';
const PROJECT_1 = 'proj-villa-a';
const PROJECT_2 = 'proj-renovation-b';
const REPO_ROOT = resolve(fileURLToPath(new URL('../../../../../..', import.meta.url)));

type AccountMeta = {
  id: string;
  name: string;
  type: JournalLineEnriched['accountType'];
  category: JournalLineEnriched['accountCategory'];
  projectId: string | null;
  isSystem?: boolean;
};

const COA: Record<string, AccountMeta> = {
  kas: { id: 'acc-kas', name: 'Kas Utama', type: 'kas', category: 'aktiva', projectId: null, isSystem: true },
  piutang: { id: 'acc-piutang', name: 'Piutang Usaha', type: 'piutang', category: 'aktiva', projectId: null, isSystem: true },
  hutang: { id: 'acc-hutang', name: 'Hutang Dagang', type: 'hutang_dagang', category: 'pasiva', projectId: null, isSystem: true },
  uangMuka: { id: 'acc-um', name: 'Uang Muka Klien', type: 'uang_muka_klien', category: 'pasiva', projectId: null, isSystem: true },
  modal: { id: 'acc-modal', name: 'Modal Disetor', type: 'modal_disetor', category: 'pasiva', projectId: null, isSystem: true },
  laba: { id: 'acc-laba', name: 'Laba Periode Berjalan', type: 'laba', category: 'pasiva', projectId: null, isSystem: true },
  labaDitahan: { id: 'acc-ld', name: 'Laba Ditahan', type: 'laba_ditahan', category: 'pasiva', projectId: null, isSystem: true },
  pendapatan: { id: 'acc-pend', name: 'Pendapatan Proyek', type: 'pendapatan_proyek', category: 'pendapatan', projectId: null, isSystem: true },
  hppMaterial: { id: 'acc-hpp-mat', name: 'HPP Material', type: 'hpp_material', category: 'beban', projectId: null, isSystem: true },
  hppLabor: { id: 'acc-hpp-lab', name: 'HPP Tenaga Kerja', type: 'hpp_labor', category: 'beban', projectId: null, isSystem: true },
  hppUncat: { id: 'acc-hpp-uncat', name: 'HPP Belum Dikategorikan', type: 'hpp_uncategorized', category: 'beban', projectId: null, isSystem: true },
  opex: { id: 'acc-opex', name: 'Beban Operasional', type: 'beban_opex', category: 'beban', projectId: null, isSystem: true },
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

function seedJournalLinesIntoMockDb(
  orgId: string,
  lines: JournalLineEnriched[],
  opts?: { needsReviewJournalIds?: Set<string> },
) {
  const byJournal = new Map<string, MockTableRow>();
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i];
    let entry = byJournal.get(l.journalId);
    if (!entry) {
      entry = {
        id: l.journalId,
        org_id: orgId,
        entry_date: l.entryDate,
        description: l.description,
        reference_type: l.referenceType,
        reference_id: l.referenceId,
        lines: [] as MockTableRow[],
      };
      byJournal.set(l.journalId, entry);
    }
    const needsReview = opts?.needsReviewJournalIds?.has(l.journalId) ?? false;
    const lineRow: MockTableRow = {
      id: `${l.journalId}-line-${i + 1}`,
      journal_id: l.journalId,
      account_id: l.accountId,
      debit: l.debit,
      credit: l.credit,
      project_id: l.projectId,
      party_id: l.partyId ?? null,
      needs_review: needsReview,
      account: {
        id: l.accountId,
        name: l.accountName,
        type: l.accountType,
        category: l.accountCategory,
        project_id: l.projectId,
      },
    };
    (entry.lines as MockTableRow[]).push(lineRow);
    mockState.journalLines.push(lineRow);
  }
  mockState.journalEntries.push(...byJournal.values());
}

function seedAccountsIntoMockDb(
  orgId: string,
  liveBalances: Partial<Record<string, number>> = {},
) {
  mockState.accounts = Object.values(COA).map((acc) => ({
    id: acc.id,
    org_id: orgId,
    name: acc.name,
    type: acc.type,
    category: acc.category,
    project_id: acc.projectId,
    is_system: acc.isSystem ?? true,
    is_active: true,
    current_balance: liveBalances[acc.id] ?? 0,
    metadata: {},
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }));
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
  mockState.bankReconciliations = [];
  mockState.revenueSchedules = [];
  mockState.fixedAssets = [];
  mockState.atomicRpcCalls = [];
  mockState.postJournalRpcCalls = [];
  mockState.deleteCalls = [];
  mockState.atomicRpcBehavior = 'success';
  mockState.postJournalBehavior = 'success';
  mockState.postJournalErrorMessage = 'Simulated createJournalEntry failure';
  fromMock.mockClear();
  rpcMock.mockClear();
}

function buildBalancedJanAndFebLines(): {
  janLines: JournalLineEnriched[];
  febLines: JournalLineEnriched[];
} {
  // Januari 2026:
  // J1: Modal disetor 50.000.000 -> Kas +50jt, Modal +50jt
  // J2: Termin & piutang proyek -> Kas +50jt, Piutang +30jt, Pendapatan +80jt
  // J3: Material kredit -> HPP Material +20jt, Hutang +20jt
  // J4: Material & Opex tunai -> HPP Material +15jt, Opex +10jt, Kas -25jt
  // As-of 2026-01-31: Kas = 75jt, Piutang = 30jt, Hutang = 20jt, Modal = 50jt, NetProfit = 80 - 45 = 35jt (Aktiva 105jt = Pasiva 105jt)
  const janLines: JournalLineEnriched[] = [
    makeLine({ journalId: 'j-jan-1', entryDate: '2026-01-02', description: 'Setoran modal awal', referenceType: 'manual', account: COA.kas, debit: 50_000_000 }),
    makeLine({ journalId: 'j-jan-1', entryDate: '2026-01-02', description: 'Setoran modal awal', referenceType: 'manual', account: COA.modal, credit: 50_000_000 }),
    makeLine({ journalId: 'j-jan-2', entryDate: '2026-01-10', description: 'Termin 1 Villa A', referenceType: 'project_income', account: COA.kas, projectId: PROJECT_1, debit: 50_000_000 }),
    makeLine({ journalId: 'j-jan-2', entryDate: '2026-01-10', description: 'Termin 1 Villa A', referenceType: 'project_income', account: COA.piutang, projectId: PROJECT_1, debit: 30_000_000 }),
    makeLine({ journalId: 'j-jan-2', entryDate: '2026-01-10', description: 'Termin 1 Villa A', referenceType: 'project_income', account: COA.pendapatan, projectId: PROJECT_1, credit: 80_000_000 }),
    makeLine({ journalId: 'j-jan-3', entryDate: '2026-01-15', description: 'Beli semen kredit', referenceType: 'project_expense', account: COA.hppMaterial, projectId: PROJECT_1, debit: 20_000_000 }),
    makeLine({ journalId: 'j-jan-3', entryDate: '2026-01-15', description: 'Beli semen kredit', referenceType: 'project_expense', account: COA.hutang, projectId: PROJECT_1, credit: 20_000_000 }),
    makeLine({ journalId: 'j-jan-4', entryDate: '2026-01-20', description: 'Beli besi & opex kantor', referenceType: 'project_expense', account: COA.hppMaterial, projectId: PROJECT_1, debit: 15_000_000 }),
    makeLine({ journalId: 'j-jan-4', entryDate: '2026-01-20', description: 'Beli besi & opex kantor', referenceType: 'project_expense', account: COA.opex, debit: 10_000_000 }),
    makeLine({ journalId: 'j-jan-4', entryDate: '2026-01-20', description: 'Beli besi & opex kantor', referenceType: 'project_expense', account: COA.kas, credit: 25_000_000 }),
  ];

  // Februari 2026:
  // J5: Pelunasan piutang 10jt + termin baru 40jt -> Kas +50jt, Piutang -10jt, Pendapatan +40jt
  // J6: Belanja material kredit 15jt -> HPP Material +15jt, Hutang +15jt
  // Live as-of Feb: Kas = 125jt, Piutang = 20jt, Hutang = 35jt
  const febLines: JournalLineEnriched[] = [
    makeLine({ journalId: 'j-feb-1', entryDate: '2026-02-05', description: 'Pelunasan & termin 2', referenceType: 'project_income', account: COA.kas, projectId: PROJECT_1, debit: 50_000_000 }),
    makeLine({ journalId: 'j-feb-1', entryDate: '2026-02-05', description: 'Pelunasan & termin 2', referenceType: 'project_income', account: COA.piutang, projectId: PROJECT_1, credit: 10_000_000 }),
    makeLine({ journalId: 'j-feb-1', entryDate: '2026-02-05', description: 'Pelunasan & termin 2', referenceType: 'project_income', account: COA.pendapatan, projectId: PROJECT_1, credit: 40_000_000 }),
    makeLine({ journalId: 'j-feb-2', entryDate: '2026-02-12', description: 'Material Februari kredit', referenceType: 'project_expense', account: COA.hppMaterial, projectId: PROJECT_1, debit: 15_000_000 }),
    makeLine({ journalId: 'j-feb-2', entryDate: '2026-02-12', description: 'Material Februari kredit', referenceType: 'project_expense', account: COA.hutang, projectId: PROJECT_1, credit: 15_000_000 }),
  ];

  return { janLines, febLines };
}

describe('Fase K2 — Laporan Bulanan 1 Halaman & Tutup Bulan Atomik', () => {
  beforeEach(() => {
    resetMockState();
  });

  describe('1. Uji struktural SQL K2 & Rollback', () => {
    it('memenuhi BLOCKED remote, SECURITY INVOKER, is_org_member, FOR UPDATE, cek bulan sebelumnya, needs_review, unbalanced, replay as-of, REVOKE, rollback aman, & bebas UPDATE/DELETE jurnal', () => {
      const migrationPath = resolve(
        REPO_ROOT,
        'my-supabase-project/supabase/migrations/20261206110000_k2_atomic_period_close.sql',
      );
      const rollbackPath = resolve(
        REPO_ROOT,
        'my-supabase-project/supabase/rollbacks/20261206110000_k2_atomic_period_close.sql',
      );

      const migrationSql = readFileSync(migrationPath, 'utf8');
      const rollbackSql = readFileSync(rollbackPath, 'utf8');

      expect(migrationSql).toMatch(/BLOCKED remote/i);
      expect(migrationSql).toContain('planner_finance_close_period_atomic');
      expect(migrationSql).toMatch(/SECURITY\s+INVOKER/i);
      expect(migrationSql).toContain('is_org_member');
      expect(migrationSql).toMatch(/\bFOR\s+UPDATE\b/i);
      expect(migrationSql).toContain('bulan_sebelumnya_belum_ditutup');
      expect(migrationSql).toContain('masih_ada_baris_needs_review');
      expect(migrationSql).toContain('jurnal_tidak_seimbang');

      // Saldo as-of v_period_end dari replay planner_journal_lines (bukan current_balance live)
      expect(migrationSql).toContain('v_period_end');
      expect(migrationSql).toContain('v_kas_as_of');
      expect(migrationSql).toContain('v_piutang_as_of');
      expect(migrationSql).toContain('v_hutang_as_of');
      expect(migrationSql).toMatch(/FROM\s+planner_journal_lines\s+jl/i);
      expect(migrationSql).toMatch(/je\.entry_date\s*<=\s*v_period_end/i);

      // Hak akses aman: REVOKE PUBLIC & anon, GRANT authenticated
      expect(migrationSql).toMatch(
        /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.planner_finance_close_period_atomic\([^)]+\)\s+FROM\s+PUBLIC\s*,\s*anon/i,
      );
      expect(migrationSql).toMatch(
        /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.planner_finance_close_period_atomic\([^)]+\)\s+TO\s+authenticated/i,
      );

      // Rollback mencabut izin & menjatuhkan fungsi dengan aman
      expect(rollbackSql).toMatch(
        /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.planner_finance_close_period_atomic\([^)]+\)\s+FROM\s+authenticated/i,
      );
      expect(rollbackSql).toMatch(
        /DROP\s+FUNCTION\s+IF\s+EXISTS\s+public\.planner_finance_close_period_atomic\(/i,
      );

      // 100% append-only: TANPA UPDATE/DELETE pada tabel jurnal setelah membersihkan komentar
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
  });

  describe('2. Tutup bulan atomik & fallback kompensasi (closeFinancePeriod & previewMonthCloseGate)', () => {
    it('menolak tutup Bulan 2 (2026-02) ketika Bulan 1 (2026-01) memiliki entri tetapi BELUM ditutup', async () => {
      const { janLines, febLines } = buildBalancedJanAndFebLines();
      mockState.projects = [{ id: PROJECT_1, org_id: ORG_ID, name: 'Proyek Villa A', finance_report_month: null }];
      seedAccountsIntoMockDb(ORG_ID);
      seedJournalLinesIntoMockDb(ORG_ID, [...janLines, ...febLines]);

      const gate = await previewMonthCloseGate(ORG_ID, '2026-02');
      expect(gate.hasPriorPeriodEntries).toBe(true);
      expect(gate.priorMonthClosed).toBe(false);
      expect(gate.priorMonthOk).toBe(false);
      expect(gate.readyToClose).toBe(false);
      expect(gate.blockingReasons.some((r) => /Bulan sebelumnya \(2026-01\) harus ditutup terlebih dahulu/.test(r))).toBe(true);

      await expect(
        closeFinancePeriod({ orgId: ORG_ID, periodMonth: '2026-02', closedBy: 'user-owner' }),
      ).rejects.toThrow(/Bulan sebelumnya \(2026-01\) harus ditutup terlebih dahulu/);

      expect(mockState.atomicRpcCalls).toHaveLength(0);
      expect(mockState.periodSnapshots).toHaveLength(0);
    });

    it('menutup Bulan 1 (2026-01) via RPC atomik dengan saldo as-of 2026-01-31 (bukan saldo live Feb), & transaksi baru di 2026-02 tidak mengubah snapshot Bulan 1', async () => {
      const { janLines, febLines } = buildBalancedJanAndFebLines();
      mockState.projects = [{ id: PROJECT_1, org_id: ORG_ID, name: 'Proyek Villa A', finance_report_month: null }];
      // Saldo live accounts sengaja dibuat mencerminkan bulan Februari (Kas 125jt, Piutang 20jt, Hutang 35jt)
      seedAccountsIntoMockDb(ORG_ID, {
        [COA.kas.id]: 125_000_000,
        [COA.piutang.id]: 20_000_000,
        [COA.hutang.id]: 35_000_000,
      });
      seedJournalLinesIntoMockDb(ORG_ID, [...janLines, ...febLines]);

      const result = await closeFinancePeriod({
        orgId: ORG_ID,
        periodMonth: '2026-01',
        closedBy: 'user-owner',
      });

      expect(result.atomicRpcUsed).toBe(true);
      expect(result.snapshotId).toBeTruthy();
      expect(result.deterministicHash).toMatch(/^[a-f0-9]{64}$/);
      expect(mockState.atomicRpcCalls).toHaveLength(1);

      const rpcArgs = mockState.atomicRpcCalls[0];
      expect(rpcArgs.p_org_id).toBe(ORG_ID);
      expect(rpcArgs.p_period_month).toBe('2026-01-01');
      expect(rpcArgs.p_require_prior_closed).toBe(true);

      const snap = rpcArgs.p_snapshot_json as Record<string, unknown>;
      expect(snap.asOfDate).toBe('2026-01-31');
      // Wajib as-of 2026-01-31 (75jt / 30jt / 20jt), BUKAN saldo live Feb (125jt / 20jt / 35jt)
      expect(snap.totalKas).toBe(75_000_000);
      expect(snap.totalPiutang).toBe(30_000_000);
      expect(snap.totalHutang).toBe(20_000_000);

      const janSnapshotBefore = JSON.stringify(mockState.periodSnapshots[0]);

      // Tambah transaksi baru di 2026-02 dan ubah saldo live akun
      seedJournalLinesIntoMockDb(ORG_ID, [
        makeLine({ journalId: 'j-feb-extra', entryDate: '2026-02-20', description: 'Biaya opex tambahan Feb', referenceType: 'manual', account: COA.opex, debit: 30_000_000 }),
        makeLine({ journalId: 'j-feb-extra', entryDate: '2026-02-20', description: 'Biaya opex tambahan Feb', referenceType: 'manual', account: COA.kas, credit: 30_000_000 }),
      ]);
      const kasAccount = mockState.accounts.find((a) => a.id === COA.kas.id);
      if (kasAccount) kasAccount.current_balance = 95_000_000;

      // Snapshot Bulan 1 tetap imutabel
      expect(mockState.periodSnapshots).toHaveLength(1);
      expect(JSON.stringify(mockState.periodSnapshots[0])).toBe(janSnapshotBefore);
    });

    it('menolak penutupan ulang bulan yang sama secara idempoten (Periode ini sudah ditutup)', async () => {
      const { janLines } = buildBalancedJanAndFebLines();
      mockState.projects = [{ id: PROJECT_1, org_id: ORG_ID, name: 'Proyek Villa A', finance_report_month: null }];
      seedAccountsIntoMockDb(ORG_ID);
      seedJournalLinesIntoMockDb(ORG_ID, janLines);

      await closeFinancePeriod({ orgId: ORG_ID, periodMonth: '2026-01', closedBy: 'user-owner' });
      expect(mockState.atomicRpcCalls).toHaveLength(1);
      expect(mockState.periodSnapshots).toHaveLength(1);

      const gate = await previewMonthCloseGate(ORG_ID, '2026-01');
      expect(gate.isAlreadyClosed).toBe(true);
      expect(gate.readyToClose).toBe(false);
      expect(gate.blockingReasons).toContain('Periode ini sudah ditutup.');

      await expect(
        closeFinancePeriod({ orgId: ORG_ID, periodMonth: '2026-01', closedBy: 'user-owner' }),
      ).rejects.toThrow(/Periode ini sudah ditutup/);

      // Tidak ada pemanggilan RPC ganda atau duplikasi baris snapshot
      expect(mockState.atomicRpcCalls).toHaveLength(1);
      expect(mockState.periodSnapshots).toHaveLength(1);
    });

    it('gerbang checklist (a): menolak tutup bulan bila ada baris needs_review = true', async () => {
      // Unit check evaluateMonthCloseChecklist
      const unitCheck = evaluateMonthCloseChecklist({
        periodMonth: '2026-01',
        receipts: { requiredCount: 0, attachedCount: 0 },
        bankWallets: [],
        accruals: { reviewed: true },
        depreciation: { activeAssetCount: 0, postedAssetCount: 0 },
        opexVsPlan: { planAmount: 10_000_000, realizedAmount: 10_000_000, reviewed: true },
        needsReviewCount: 2,
      });
      expect(unitCheck.readyToClose).toBe(false);
      expect(unitCheck.items.find((i) => i.code === 'zero_needs_review')?.status).toBe('block');

      // Integrasi previewMonthCloseGate & closeFinancePeriod
      const { janLines } = buildBalancedJanAndFebLines();
      mockState.projects = [{ id: PROJECT_1, org_id: ORG_ID, name: 'Proyek Villa A', finance_report_month: null }];
      seedAccountsIntoMockDb(ORG_ID);
      seedJournalLinesIntoMockDb(ORG_ID, janLines, {
        needsReviewJournalIds: new Set(['j-jan-4']),
      });

      const gate = await previewMonthCloseGate(ORG_ID, '2026-01');
      expect(gate.readyToClose).toBe(false);
      expect(gate.checklist.items.find((i) => i.code === 'zero_needs_review')?.status).toBe('block');

      await expect(
        closeFinancePeriod({ orgId: ORG_ID, periodMonth: '2026-01' }),
      ).rejects.toThrow(/needs_review/i);
    });

    it('gerbang checklist (b) & (c): menolak rekonsiliasi bank needs_review tanpa alasan override, dan lolos jika override >= 5 karakter serta tercatat di snapshot', async () => {
      const { janLines } = buildBalancedJanAndFebLines();
      mockState.projects = [{ id: PROJECT_1, org_id: ORG_ID, name: 'Proyek Villa A', finance_report_month: null }];
      seedAccountsIntoMockDb(ORG_ID);
      seedJournalLinesIntoMockDb(ORG_ID, janLines);
      mockState.bankReconciliations = [
        {
          org_id: ORG_ID,
          period_month: '2026-01-01',
          wallet_account_id: COA.kas.id,
          status: 'needs_review',
          unexplained_diff_rupiah: 6_500,
        },
      ];

      // (b) Tanpa override reason -> wajib ditolak
      const unitCheck = evaluateMonthCloseChecklist({
        periodMonth: '2026-01',
        receipts: { requiredCount: 0, attachedCount: 0 },
        bankWallets: [
          {
            walletId: COA.kas.id,
            walletName: 'Kas Utama',
            status: 'needs_review',
            unexplainedDifference: 6_500,
          },
        ],
        accruals: { reviewed: true },
        depreciation: { activeAssetCount: 0, postedAssetCount: 0 },
        opexVsPlan: { planAmount: 10_000_000, realizedAmount: 10_000_000, reviewed: true },
        needsReviewCount: 0,
      });
      expect(unitCheck.readyToClose).toBe(false);
      expect(unitCheck.items.find((i) => i.code === 'bank_reconciled')?.status).toBe('block');

      const blockedGate = await previewMonthCloseGate(ORG_ID, '2026-01');
      expect(blockedGate.readyToClose).toBe(false);
      await expect(
        closeFinancePeriod({ orgId: ORG_ID, periodMonth: '2026-01' }),
      ).rejects.toThrow(/Rekonsiliasi dompet kas/i);

      // Alasan terlalu pendek (< 5 karakter) tetap ditolak
      await expect(
        closeFinancePeriod({
          orgId: ORG_ID,
          periodMonth: '2026-01',
          bankReconciliationOverrideReason: 'ok',
        }),
      ).rejects.toThrow(/Rekonsiliasi dompet kas/i);

      // (c) Dengan override reason >= 5 karakter -> lolos & alasan tercatat di snapshot
      const overrideReason = 'Selisih biaya admin bank Rp 6.500 sudah dikonfirmasi owner';
      const allowedGate = await previewMonthCloseGate(ORG_ID, '2026-01', {
        bankReconciliationOverrideReason: overrideReason,
      });
      expect(allowedGate.readyToClose).toBe(true);

      const closed = await closeFinancePeriod({
        orgId: ORG_ID,
        periodMonth: '2026-01',
        closedBy: 'user-owner',
        bankReconciliationOverrideReason: overrideReason,
      });
      expect(closed.atomicRpcUsed).toBe(true);
      const snapshotJson = mockState.atomicRpcCalls[0].p_snapshot_json as Record<string, unknown>;
      expect(snapshotJson.bankReconciliationOverrideReason).toBe(overrideReason);
    });

    it('gerbang checklist (d): menolak tutup bulan bila ada jadwal DP revenue_recognition_schedules masih scheduled', async () => {
      const unitCheck = evaluateMonthCloseChecklist({
        periodMonth: '2026-01',
        receipts: { requiredCount: 0, attachedCount: 0 },
        bankWallets: [],
        accruals: { reviewed: false, unrecognizedEligibleDpCount: 1 },
        depreciation: { activeAssetCount: 0, postedAssetCount: 0 },
        opexVsPlan: { planAmount: 10_000_000, realizedAmount: 10_000_000, reviewed: true },
        needsReviewCount: 0,
      });
      expect(unitCheck.readyToClose).toBe(false);
      expect(unitCheck.items.find((i) => i.code === 'accruals_reviewed')?.status).toBe('block');

      const { janLines } = buildBalancedJanAndFebLines();
      mockState.projects = [{ id: PROJECT_1, org_id: ORG_ID, name: 'Proyek Villa A', finance_report_month: null }];
      seedAccountsIntoMockDb(ORG_ID);
      seedJournalLinesIntoMockDb(ORG_ID, janLines);
      mockState.revenueSchedules = [
        {
          id: 'sched-dp-1',
          org_id: ORG_ID,
          period_month: '2026-01-01',
          status: 'scheduled',
        },
      ];

      const gate = await previewMonthCloseGate(ORG_ID, '2026-01');
      expect(gate.readyToClose).toBe(false);
      expect(gate.checklist.items.find((i) => i.code === 'accruals_reviewed')?.status).toBe('block');

      await expect(
        closeFinancePeriod({ orgId: ORG_ID, periodMonth: '2026-01' }),
      ).rejects.toThrow(/pengakuan DP/i);
    });

    it('kompensasi fallback: saat RPC mengembalikan PGRST202 dan createJournalEntry melempar error, snapshot & report_runs yang sempat tersisip di-rollback (delete)', async () => {
      const { janLines } = buildBalancedJanAndFebLines();
      mockState.projects = [{ id: PROJECT_1, org_id: ORG_ID, name: 'Proyek Villa A', finance_report_month: null }];
      seedAccountsIntoMockDb(ORG_ID);
      seedJournalLinesIntoMockDb(ORG_ID, janLines);

      mockState.atomicRpcBehavior = 'pgrst202';
      mockState.postJournalBehavior = 'error';
      mockState.postJournalErrorMessage = 'Error posting jurnal penutup periode';

      await expect(
        closeFinancePeriod({ orgId: ORG_ID, periodMonth: '2026-01', closedBy: 'user-owner' }),
      ).rejects.toThrow(/Error posting jurnal penutup periode/);

      expect(mockState.atomicRpcCalls).toHaveLength(1);
      expect(mockState.postJournalRpcCalls).toHaveLength(1);
      // Pastikan delete dipanggil untuk report_runs dan period_snapshots, dan keduanya kembali kosong
      expect(mockState.deleteCalls.some((c) => c.table === 'planner_finance_report_runs' && c.deletedCount > 0)).toBe(true);
      expect(mockState.deleteCalls.some((c) => c.table === 'planner_finance_period_snapshots' && c.deletedCount > 0)).toBe(true);
      expect(mockState.periodSnapshots).toHaveLength(0);
      expect(mockState.reportRuns).toHaveLength(0);
    });
  });

  describe('3. Laporan Bulanan 1 Halaman (buildMonthlyFinanceReport)', () => {
    it('menghasilkan deterministicHash SHA-256 100% identik untuk input identik dan berubah bila ada perubahan Rp 1', () => {
      const { janLines } = buildBalancedJanAndFebLines();
      const baseInput = {
        orgName: 'PT Froyek Konstruksi',
        periodMonth: '2026-01',
        periodLines: janLines,
        allLinesUpToMonthEnd: janLines,
        projectNames: { [PROJECT_1]: 'Villa A' },
        rapPlannedByProject: { [PROJECT_1]: 50_000_000 },
        closedPeriods: [] as string[],
      };

      const r1 = buildMonthlyFinanceReport(baseInput);
      const r2 = buildMonthlyFinanceReport(baseInput);

      expect(r1.deterministicHash).toMatch(/^[a-f0-9]{64}$/);
      expect(r1.deterministicHash).toBe(r2.deterministicHash);

      // Ubah Rp 1 pada satu transaksi seimbang
      const modifiedLines = janLines.map((l) => {
        if (l.journalId === 'j-jan-1' && l.debit > 0) return { ...l, debit: l.debit + 1 };
        if (l.journalId === 'j-jan-1' && l.credit > 0) return { ...l, credit: l.credit + 1 };
        return l;
      });
      const rPlus1 = buildMonthlyFinanceReport({
        ...baseInput,
        periodLines: modifiedLines,
        allLinesUpToMonthEnd: modifiedLines,
      });

      expect(rPlus1.deterministicHash).toMatch(/^[a-f0-9]{64}$/);
      expect(rPlus1.deterministicHash).not.toBe(r1.deterministicHash);
    });

    it('menetapkan badge status final vs sementara secara akurat sesuai closedPeriods', () => {
      const { janLines } = buildBalancedJanAndFebLines();
      const sementara = buildMonthlyFinanceReport({
        orgName: 'PT Froyek',
        periodMonth: '2026-01',
        periodLines: janLines,
        allLinesUpToMonthEnd: janLines,
        projectNames: { [PROJECT_1]: 'Villa A' },
        closedPeriods: [],
        closedAt: '2026-01-31T23:59:00+07:00',
      });
      expect(sementara.status).toBe('sementara');
      expect(sementara.statusLabel).toBe('Sementara (Periode Berjalan)');
      expect(sementara.closedAt).toBeNull();

      const finalReport = buildMonthlyFinanceReport({
        orgName: 'PT Froyek',
        periodMonth: '2026-01',
        periodLines: janLines,
        allLinesUpToMonthEnd: janLines,
        projectNames: { [PROJECT_1]: 'Villa A' },
        closedPeriods: ['2026-01-01'],
        closedAt: '2026-01-31T23:59:00+07:00',
      });
      expect(finalReport.status).toBe('final');
      expect(finalReport.statusLabel).toBe('Final (Periode Ditutup)');
      expect(finalReport.closedAt).toBe('2026-01-31T23:59:00+07:00');
      expect(finalReport.deterministicHash).not.toBe(sementara.deterministicHash);
    });

    it('mengevaluasi Health Status SEHAT, WASPADA (overdue, over-RAP, laba minus karena DP tertahan), dan KRITIS (invarian gagal, kas akhir negatif) beserta reasons eksplisit', () => {
      const { janLines } = buildBalancedJanAndFebLines();

      // 1) SEHAT
      const sehat = buildMonthlyFinanceReport({
        orgName: 'PT Froyek',
        periodMonth: '2026-01',
        periodLines: janLines,
        allLinesUpToMonthEnd: janLines,
        projectNames: { [PROJECT_1]: 'Villa A' },
        rapPlannedByProject: { [PROJECT_1]: 50_000_000 },
      });
      expect(sehat.health.status).toBe('SEHAT');
      expect(sehat.health.reasons.length).toBeGreaterThanOrEqual(1);
      expect(sehat.health.reasons[0]).toMatch(/invarian K1 lulus/i);

      // 2) WASPADA: piutang overdue
      const waspadaOverdue = buildMonthlyFinanceReport({
        orgName: 'PT Froyek',
        periodMonth: '2026-01',
        periodLines: janLines,
        allLinesUpToMonthEnd: janLines,
        projectNames: { [PROJECT_1]: 'Villa A' },
        rapPlannedByProject: { [PROJECT_1]: 50_000_000 },
        receivables: [
          {
            id: 'rec-1',
            partyId: 'client-1',
            partyName: 'Pak Budi',
            projectId: PROJECT_1,
            dueDate: '2026-01-15',
            outstandingAmount: 15_000_000,
          },
        ],
      });
      expect(waspadaOverdue.health.status).toBe('WASPADA');
      expect(waspadaOverdue.health.reasons.some((r) => /piutang jatuh tempo/i.test(r))).toBe(true);

      // 3) WASPADA: over-RAP (actual 35jt > planned 30jt)
      const waspadaOverRap = buildMonthlyFinanceReport({
        orgName: 'PT Froyek',
        periodMonth: '2026-01',
        periodLines: janLines,
        allLinesUpToMonthEnd: janLines,
        projectNames: { [PROJECT_1]: 'Villa A' },
        rapPlannedByProject: { [PROJECT_1]: 30_000_000 },
      });
      expect(waspadaOverRap.health.status).toBe('WASPADA');
      expect(waspadaOverRap.health.reasons.some((r) => /melampaui RAP.*Villa A/i.test(r))).toBe(true);

      // 4) WASPADA: laba minus akibat DP tertahan (kas tetap positif!)
      const dpHeldLines: JournalLineEnriched[] = [
        makeLine({ journalId: 'j-dp-1', entryDate: '2026-01-05', description: 'DP Proyek 50jt', referenceType: 'dp_received', account: COA.kas, projectId: PROJECT_1, debit: 50_000_000 }),
        makeLine({ journalId: 'j-dp-1', entryDate: '2026-01-05', description: 'DP Proyek 50jt', referenceType: 'dp_received', account: COA.uangMuka, projectId: PROJECT_1, credit: 50_000_000 }),
        makeLine({ journalId: 'j-dp-2', entryDate: '2026-01-12', description: 'Belanja awal HPP', referenceType: 'project_expense', account: COA.hppMaterial, projectId: PROJECT_1, debit: 10_000_000 }),
        makeLine({ journalId: 'j-dp-2', entryDate: '2026-01-12', description: 'Belanja awal HPP', referenceType: 'project_expense', account: COA.kas, projectId: PROJECT_1, credit: 10_000_000 }),
      ];
      const waspadaDp = buildMonthlyFinanceReport({
        orgName: 'PT Froyek',
        periodMonth: '2026-01',
        periodLines: dpHeldLines,
        allLinesUpToMonthEnd: dpHeldLines,
        projectNames: { [PROJECT_1]: 'Villa A' },
      });
      expect(waspadaDp.profitLoss.netProfit).toBe(-10_000_000);
      expect(waspadaDp.cashFlow.closingBalance).toBe(40_000_000);
      expect(waspadaDp.health.status).toBe('WASPADA');
      expect(waspadaDp.health.reasons.some((r) => /Uang Muka Klien/i.test(r) && /kas akhir/i.test(r))).toBe(true);

      // 5) KRITIS: invarian gagal (jurnal tak seimbang)
      const unbalancedLines: JournalLineEnriched[] = [
        makeLine({ journalId: 'j-bad-1', entryDate: '2026-01-05', description: 'Jurnal timpang', account: COA.kas, debit: 10_000_000 }),
        makeLine({ journalId: 'j-bad-1', entryDate: '2026-01-05', description: 'Jurnal timpang', account: COA.pendapatan, credit: 8_000_000 }),
      ];
      const kritisInvariants = buildMonthlyFinanceReport({
        orgName: 'PT Froyek',
        periodMonth: '2026-01',
        periodLines: unbalancedLines,
        allLinesUpToMonthEnd: unbalancedLines,
      });
      expect(kritisInvariants.invariants.ok).toBe(false);
      expect(kritisInvariants.health.status).toBe('KRITIS');
      expect(kritisInvariants.health.reasons.some((r) => /Gagal .* cek invarian/i.test(r))).toBe(true);

      // 6) KRITIS: kas akhir negatif
      const negCashLines: JournalLineEnriched[] = [
        makeLine({ journalId: 'j-neg-1', entryDate: '2026-01-05', description: 'Opex lebih besar dari kas', account: COA.opex, debit: 20_000_000 }),
        makeLine({ journalId: 'j-neg-1', entryDate: '2026-01-05', description: 'Opex lebih besar dari kas', account: COA.kas, credit: 20_000_000 }),
      ];
      const kritisNegCash = buildMonthlyFinanceReport({
        orgName: 'PT Froyek',
        periodMonth: '2026-01',
        periodLines: negCashLines,
        allLinesUpToMonthEnd: negCashLines,
      });
      expect(kritisNegCash.cashFlow.closingBalance).toBe(-20_000_000);
      expect(kritisNegCash.health.status).toBe('KRITIS');
      expect(kritisNegCash.health.reasons.some((r) => /Saldo kas akhir bulan negatif/i.test(r))).toBe(true);
    });

    it('mendeteksi ke-4 jenis anomali (duplicate_entry, expense_without_project, hpp_uncategorized, outlier_amount), menghitung RAP vs Realisasi & Aging AR/AP', () => {
      const anomalyLines: JournalLineEnriched[] = [
        // Pemasukan agar kas tidak negatif
        makeLine({ journalId: 'j-a0', entryDate: '2026-01-02', description: 'Termin masuk', referenceType: 'project_income', account: COA.kas, projectId: PROJECT_1, debit: 150_000_000 }),
        makeLine({ journalId: 'j-a0', entryDate: '2026-01-02', description: 'Termin masuk', referenceType: 'project_income', account: COA.pendapatan, projectId: PROJECT_1, credit: 150_000_000 }),
        // 2 transaksi duplikat (sama akun, proyek, nominal Rp 2.000.000)
        makeLine({ journalId: 'j-a1', entryDate: '2026-01-05', description: 'Beli pasir 1', referenceType: 'project_expense', account: COA.hppMaterial, projectId: PROJECT_1, debit: 2_000_000 }),
        makeLine({ journalId: 'j-a1', entryDate: '2026-01-05', description: 'Beli pasir 1', referenceType: 'project_expense', account: COA.kas, projectId: PROJECT_1, credit: 2_000_000 }),
        makeLine({ journalId: 'j-a2', entryDate: '2026-01-06', description: 'Beli pasir 2', referenceType: 'project_expense', account: COA.hppMaterial, projectId: PROJECT_1, debit: 2_000_000 }),
        makeLine({ journalId: 'j-a2', entryDate: '2026-01-06', description: 'Beli pasir 2', referenceType: 'project_expense', account: COA.kas, projectId: PROJECT_1, credit: 2_000_000 }),
        // HPP tanpa project_id (expense_without_project) + hpp_uncategorized
        makeLine({ journalId: 'j-a3', entryDate: '2026-01-10', description: 'HPP tanpa proyek & uncat', referenceType: 'project_expense', account: COA.hppUncat, projectId: null, debit: 2_500_000 }),
        makeLine({ journalId: 'j-a3', entryDate: '2026-01-10', description: 'HPP tanpa proyek & uncat', referenceType: 'project_expense', account: COA.kas, projectId: null, credit: 2_500_000 }),
        // Outlier nominal >= 4x median (median sekitar 2.25jt) dan >= 5jt
        makeLine({ journalId: 'j-a4', entryDate: '2026-01-18', description: 'Pembelian alat berat besar', referenceType: 'project_expense', account: COA.hppLabor, projectId: PROJECT_2, debit: 25_000_000 }),
        makeLine({ journalId: 'j-a4', entryDate: '2026-01-18', description: 'Pembelian alat berat besar', referenceType: 'project_expense', account: COA.kas, projectId: PROJECT_2, credit: 25_000_000 }),
      ];

      const detected = detectMonthlyLedgerAnomalies(anomalyLines);
      const kinds = new Set(detected.map((a) => a.kind));
      expect(kinds.has('duplicate_entry')).toBe(true);
      expect(kinds.has('expense_without_project')).toBe(true);
      expect(kinds.has('hpp_uncategorized')).toBe(true);
      expect(kinds.has('outlier_amount')).toBe(true);

      const report = buildMonthlyFinanceReport({
        orgName: 'PT Froyek',
        periodMonth: '2026-01',
        periodLines: anomalyLines,
        allLinesUpToMonthEnd: anomalyLines,
        projectNames: {
          [PROJECT_1]: 'Villa A',
          [PROJECT_2]: 'Renovasi B',
        },
        rapPlannedByProject: {
          [PROJECT_1]: 10_000_000, // actual 4jt -> 40%, underBudget
          [PROJECT_2]: 20_000_000, // actual 25jt -> 125%, overBudget
        },
        receivables: [
          { id: 'ar-cur', partyId: 'c1', partyName: 'Klien 1', dueDate: '2026-02-15', outstandingAmount: 10_000_000 },
          { id: 'ar-15', partyId: 'c2', partyName: 'Klien 2', dueDate: '2026-01-16', outstandingAmount: 5_000_000 },
          { id: 'ar-95', partyId: 'c3', partyName: 'Klien 3', dueDate: '2025-10-15', outstandingAmount: 7_000_000 },
        ],
        payables: [
          { id: 'ap-45', partyId: 'v1', partyName: 'Vendor Semen', dueDate: '2025-12-10', outstandingAmount: 12_000_000 },
        ],
      });

      expect(report.anomalies.length).toBeGreaterThanOrEqual(4);

      const p1Rap = report.projects.find((p) => p.projectId === PROJECT_1)!;
      expect(p1Rap.rapPlanned).toBe(10_000_000);
      expect(p1Rap.rapActual).toBe(4_000_000);
      expect(p1Rap.rapRemaining).toBe(6_000_000);
      expect(p1Rap.rapUsagePct).toBe(40);
      expect(p1Rap.overBudget).toBe(false);

      const p2Rap = report.projects.find((p) => p.projectId === PROJECT_2)!;
      expect(p2Rap.rapPlanned).toBe(20_000_000);
      expect(p2Rap.rapActual).toBe(25_000_000);
      expect(p2Rap.rapRemaining).toBe(-5_000_000);
      expect(p2Rap.rapUsagePct).toBe(125);
      expect(p2Rap.overBudget).toBe(true);

      // Aging AR & AP as-of 2026-01-31
      expect(report.aging.receivables.asOfDate).toBe('2026-01-31');
      expect(report.aging.receivables.buckets.current).toBe(10_000_000);
      expect(report.aging.receivables.buckets.days_1_30).toBe(5_000_000);
      expect(report.aging.receivables.buckets.over_90).toBe(7_000_000);
      expect(report.aging.receivables.totalOutstanding).toBe(22_000_000);
      expect(report.aging.receivables.totalOverdue).toBe(12_000_000);

      expect(report.aging.payables.asOfDate).toBe('2026-01-31');
      expect(report.aging.payables.buckets.days_31_60).toBe(12_000_000);
      expect(report.aging.payables.totalOverdue).toBe(12_000_000);
    });
  });

  describe('4. Penjadwalan Cron Akhir Bulan (runEndOfMonthDraftCronForOrg)', () => {
    it('menjamin isolasi per-org, autoClosed === false, requiresOwnerApproval === true, ownerDecisions <= 5, dan status readyForOwnerCloseApproval sesuai gerbang', () => {
      const { janLines } = buildBalancedJanAndFebLines();

      // Org A: Semua syarat lulus -> readyForOwnerCloseApproval === true, tapi tetap autoClosed === false
      const orgA = runEndOfMonthDraftCronForOrg({
        orgId: 'org-alpha',
        orgName: 'PT Alpha Karya',
        periodMonth: '2026-01',
        priorMonthClosed: true,
        hasPriorPeriodEntries: false,
        reportInput: {
          periodLines: janLines,
          allLinesUpToMonthEnd: janLines,
          projectNames: { [PROJECT_1]: 'Villa Alpha' },
        },
        checklistInput: {
          receipts: { requiredCount: 3, attachedCount: 3 },
          bankWallets: [
            { walletId: 'kas-1', walletName: 'Kas Utama', status: 'reconciled', unexplainedDifference: 0 },
          ],
          accruals: { reviewed: true, pendingAccrualCount: 0, unrecognizedEligibleDpCount: 0 },
          depreciation: { activeAssetCount: 1, postedAssetCount: 1, postedJournalCount: 1 },
          opexVsPlan: { planAmount: 10_000_000, realizedAmount: 10_000_000, reviewed: true },
          needsReviewCount: 0,
        },
      });

      expect(orgA.orgId).toBe('org-alpha');
      expect(orgA.draftReport.orgName).toBe('PT Alpha Karya');
      expect(orgA.autoClosed).toBe(false);
      expect(orgA.requiresOwnerApproval).toBe(true);
      expect(orgA.readyForOwnerCloseApproval).toBe(true);
      expect(orgA.ownerDecisions.length).toBeLessThanOrEqual(5);
      expect(orgA.ownerDecisions).toHaveLength(0);
      expect(orgA.draftReport.status).toBe('sementara');
      expect(orgA.draftReport.deterministicHash).toMatch(/^[a-f0-9]{64}$/);

      // Org B: Memicu > 5 masalah sekaligus (invarian gagal + bulan sebelumnya terbuka + 6 checklist block)
      const brokenLines: JournalLineEnriched[] = [
        makeLine({ journalId: 'j-b1', entryDate: '2026-01-10', description: 'DP tertahan & timpang', account: COA.kas, projectId: PROJECT_2, debit: 50_000_000 }),
        makeLine({ journalId: 'j-b1', entryDate: '2026-01-10', description: 'DP tertahan & timpang', account: COA.uangMuka, projectId: PROJECT_2, credit: 40_000_000 }),
      ];

      const orgB = runEndOfMonthDraftCronForOrg({
        orgId: 'org-beta',
        orgName: 'CV Beta Jaya',
        periodMonth: '2026-02',
        priorMonthClosed: false,
        hasPriorPeriodEntries: true,
        reportInput: {
          periodLines: brokenLines,
          allLinesUpToMonthEnd: brokenLines,
          projectNames: { [PROJECT_2]: 'Ruko Beta' },
        },
        checklistInput: {
          receipts: { requiredCount: 5, attachedCount: 1 },
          bankWallets: [
            { walletId: 'kas-b', walletName: 'Bank Beta', status: 'needs_review', unexplainedDifference: 120_000 },
          ],
          accruals: { reviewed: false, pendingAccrualCount: 2, unrecognizedEligibleDpCount: 1 },
          depreciation: { activeAssetCount: 2, postedAssetCount: 0, postedJournalCount: 0 },
          opexVsPlan: { planAmount: 5_000_000, realizedAmount: 7_000_000, reviewed: false },
          needsReviewCount: 4,
        },
      });

      expect(orgB.orgId).toBe('org-beta');
      expect(orgB.draftReport.orgName).toBe('CV Beta Jaya');
      expect(orgB.autoClosed).toBe(false);
      expect(orgB.requiresOwnerApproval).toBe(true);
      expect(orgB.readyForOwnerCloseApproval).toBe(false);
      expect(orgB.ownerDecisions.length).toBeLessThanOrEqual(5);
      expect(orgB.ownerDecisions).toHaveLength(5);
      // Pastikan keputusan terisolasi ke org-beta & tidak bocor ke org-alpha
      expect(orgB.ownerDecisions.every((d) => d.id.includes('org-beta'))).toBe(true);
      expect(orgA.ownerDecisions).toHaveLength(0);
    });
  });
});
