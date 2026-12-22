import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { rpcMock, fromMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
}));

vi.mock('../../../../lib/supabase', () => ({
  supabase: {
    rpc: rpcMock,
    from: fromMock,
  },
}));

const serviceMocks = vi.hoisted(() => ({
  loadAccounts: vi.fn(),
  findSystemAccount: vi.fn(),
  createJournalEntry: vi.fn(),
  createKasAccount: vi.fn(),
  transferKas: vi.fn(),
  closeProjectFinance: vi.fn(),
  getOrCreateProjectKasAccount: vi.fn(),
  loadReceivables: vi.fn(),
  createReceivable: vi.fn(),
  recordReceivablePayment: vi.fn(),
  loadReceivablePayments: vi.fn(),
  loadPayables: vi.fn(),
  createPayable: vi.fn(),
  recordPayablePayment: vi.fn(),
  loadPayablePayments: vi.fn(),
  loadCounterparties: vi.fn(),
  createExternalCounterparty: vi.fn(),
  loadGroupedPartyDebtSummary: vi.fn(),
  loadInventoryItems: vi.fn(),
  createInventoryItem: vi.fn(),
  adjustStock: vi.fn(),
  loadFixedAssets: vi.fn(),
  createFixedAsset: vi.fn(),
  loadPrepaidItems: vi.fn(),
  createPrepaidItem: vi.fn(),
  loadInvestors: vi.fn(),
  createInvestor: vi.fn(),
  recordInvestorTransaction: vi.fn(),
  loadOpexCategories: vi.fn(),
  createOpexCategory: vi.fn(),
  upsertOpexBudget: vi.fn(),
  createOpexRealization: vi.fn(),
  reverseProjectJournal: vi.fn(),
  loadProjectCashBalances: vi.fn(),
  loadOwnerReviewQueue: vi.fn(),
  resolveOwnerReviewItem: vi.fn(),
  createProjectIncome: vi.fn(),
  createCostRealization: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  syncFinanceNotifications: vi.fn(),
  markFinanceNotificationIdsRead: vi.fn(),
}));

vi.mock('../../../../services/financeV2/accountService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../services/financeV2/accountService')>();
  return {
    ...actual,
    loadAccounts: serviceMocks.loadAccounts,
    findSystemAccount: serviceMocks.findSystemAccount,
  };
});

vi.mock('../../../../services/financeV2/journalService', () => ({
  createJournalEntry: serviceMocks.createJournalEntry,
}));
vi.mock('../../../../services/financeV2/kasService', () => ({
  createKasAccount: serviceMocks.createKasAccount,
  transferKas: serviceMocks.transferKas,
  closeProjectFinance: serviceMocks.closeProjectFinance,
  getOrCreateProjectKasAccount: serviceMocks.getOrCreateProjectKasAccount,
}));
vi.mock('../../../../services/financeV2/receivableService', () => ({
  loadReceivables: serviceMocks.loadReceivables,
  createReceivable: serviceMocks.createReceivable,
  recordReceivablePayment: serviceMocks.recordReceivablePayment,
  loadReceivablePayments: serviceMocks.loadReceivablePayments,
}));
vi.mock('../../../../services/financeV2/payableService', () => ({
  loadPayables: serviceMocks.loadPayables,
  createPayable: serviceMocks.createPayable,
  recordPayablePayment: serviceMocks.recordPayablePayment,
  loadPayablePayments: serviceMocks.loadPayablePayments,
}));
vi.mock('../../../../services/financeV2/counterpartyService', () => ({
  loadCounterparties: serviceMocks.loadCounterparties,
  createExternalCounterparty: serviceMocks.createExternalCounterparty,
}));
vi.mock('../../../../services/financeV2/partyLedgerService', () => ({
  loadGroupedPartyDebtSummary: serviceMocks.loadGroupedPartyDebtSummary,
}));
vi.mock('../../../../services/financeV2/inventoryService', () => ({
  loadInventoryItems: serviceMocks.loadInventoryItems,
  createInventoryItem: serviceMocks.createInventoryItem,
  adjustStock: serviceMocks.adjustStock,
}));
vi.mock('../../../../services/financeV2/fixedAssetService', () => ({
  loadFixedAssets: serviceMocks.loadFixedAssets,
  createFixedAsset: serviceMocks.createFixedAsset,
}));
vi.mock('../../../../services/financeV2/prepaidService', () => ({
  loadPrepaidItems: serviceMocks.loadPrepaidItems,
  createPrepaidItem: serviceMocks.createPrepaidItem,
}));
vi.mock('../../../../services/financeV2/investorService', () => ({
  loadInvestors: serviceMocks.loadInvestors,
  createInvestor: serviceMocks.createInvestor,
  recordInvestorTransaction: serviceMocks.recordInvestorTransaction,
}));
vi.mock('../../../../services/financeV2/opexService', () => ({
  loadOpexCategories: serviceMocks.loadOpexCategories,
  createOpexCategory: serviceMocks.createOpexCategory,
  upsertOpexBudget: serviceMocks.upsertOpexBudget,
  createOpexRealization: serviceMocks.createOpexRealization,
}));
vi.mock('../../../../services/financeV2/projectJournalBridge', () => ({
  reverseProjectJournal: serviceMocks.reverseProjectJournal,
}));
vi.mock('../../../../services/financeV2/projectCashLedgerService', () => ({
  loadProjectCashBalances: serviceMocks.loadProjectCashBalances,
  loadOwnerReviewQueue: serviceMocks.loadOwnerReviewQueue,
  resolveOwnerReviewItem: serviceMocks.resolveOwnerReviewItem,
}));
vi.mock('../../../../services/incomeService', () => ({
  createProjectIncome: serviceMocks.createProjectIncome,
}));
vi.mock('../../../../services/costService', () => ({
  createCostRealization: serviceMocks.createCostRealization,
}));
vi.mock('../../../../services/projectService', () => ({
  createProject: serviceMocks.createProject,
  updateProject: serviceMocks.updateProject,
}));
vi.mock('../financeNotificationBridge', () => ({
  BIZFIN_NOTIF_READ_EVENT: 'froyek:bizfin-notif-read',
  BIZFIN_READ_KEY: 'froyek-bizfin-read-notif',
  loadReadFinanceNotificationIds: () => new Set<string>(),
  markFinanceNotificationIdsRead: serviceMocks.markFinanceNotificationIdsRead,
  syncFinanceNotificationsToAppStore: serviceMocks.syncFinanceNotifications,
}));

const reactRuntime = vi.hoisted(() => {
  const state: { hooks: unknown[]; index: number } = { hooks: [], index: 0 };
  const depsChanged = (previous: unknown, next: unknown): boolean => {
    if (!Array.isArray(previous) || !Array.isArray(next) || previous.length !== next.length) return true;
    return next.some((value, index) => !Object.is(value, previous[index]));
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api: any = {
    createContext(defaultValue: unknown) {
      const context: Record<string, unknown> = { _default: defaultValue };
      context.Provider = { _context: context };
      return context;
    },
    useContext(context: { _default: unknown }) {
      return context._default;
    },
    useState(initial: unknown) {
      const index = state.index++;
      if (!(index in state.hooks)) state.hooks[index] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      const setState = (updater: unknown) => {
        state.hooks[index] = typeof updater === 'function'
          ? (updater as (value: unknown) => unknown)(state.hooks[index])
          : updater;
      };
      return [state.hooks[index], setState];
    },
    useRef(initial: unknown) {
      const index = state.index++;
      if (!(index in state.hooks)) state.hooks[index] = { current: initial };
      return state.hooks[index];
    },
    useCallback(fn: unknown, deps: unknown) {
      const index = state.index++;
      const previous = state.hooks[index] as { fn: unknown; deps: unknown } | undefined;
      if (!previous || depsChanged(previous.deps, deps)) state.hooks[index] = { fn, deps };
      return (state.hooks[index] as { fn: unknown }).fn;
    },
    useMemo(fn: () => unknown, deps: unknown) {
      const index = state.index++;
      const previous = state.hooks[index] as { value: unknown; deps: unknown } | undefined;
      if (!previous || depsChanged(previous.deps, deps)) state.hooks[index] = { value: fn(), deps };
      return (state.hooks[index] as { value: unknown }).value;
    },
    useEffect(_effect: unknown, deps: unknown) {
      const index = state.index++;
      state.hooks[index] = { deps };
    },
    reset() {
      state.hooks = [];
      state.index = 0;
    },
    render(Component: (props: unknown) => unknown, props: unknown) {
      state.index = 0;
      return Component(props);
    },
  };
  api.default = api;
  return api;
});

vi.mock('react', () => reactRuntime);
vi.mock('react/jsx-runtime', () => ({
  jsx: (type: unknown, props: unknown) => ({ type, props }),
  jsxs: (type: unknown, props: unknown) => ({ type, props }),
  Fragment: Symbol.for('react.fragment'),
}));

import { ensureChartOfAccounts } from '../../../../services/financeV2/accountService';
import {
  emptyBizFinanceData,
  FINANCE_LOAD_STAGE_LABELS,
  FinanceLoadError,
  isFinanceDataEmpty,
  loadBizFinanceData,
} from '../repository';
import { computeDemoBalanceSheet, createDemoFinanceData, DEMO_AS_OF_DATE } from '../demoFinance';

const CORE_ROWS = [
  { type: 'kas' },
  { type: 'piutang' },
  { type: 'hutang_dagang' },
  { type: 'pendapatan_proyek' },
  { type: 'hpp_uncategorized' },
  { type: 'laba' },
];

function mockExistingAccounts(rows: Array<{ type: string }> | null, error: unknown = null) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
  };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.is.mockResolvedValue({ data: rows, error });
  fromMock.mockReturnValue(chain);
  return chain;
}

function mockSupabaseTables(overrides: Record<string, { data: unknown; error: unknown }> = {}) {
  fromMock.mockImplementation((table: string) => {
    const result = overrides[table] ?? { data: [], error: null };
    const chain: Record<string, unknown> = {};
    for (const method of [
      'select', 'eq', 'is', 'in', 'order', 'range', 'limit', 'lt', 'lte', 'gt', 'gte',
      'neq', 'maybeSingle', 'single', 'update', 'insert', 'delete', 'upsert',
    ]) {
      chain[method] = vi.fn(() => chain);
    }
    chain.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject);
    chain.catch = (reject: (reason: unknown) => unknown) => Promise.resolve(result).catch(reject);
    return chain;
  });
}

function resetServiceMocks() {
  for (const mock of Object.values(serviceMocks)) mock.mockReset();
  for (const loader of [
    serviceMocks.loadAccounts,
    serviceMocks.loadReceivables,
    serviceMocks.loadPayables,
    serviceMocks.loadInventoryItems,
    serviceMocks.loadFixedAssets,
    serviceMocks.loadPrepaidItems,
    serviceMocks.loadInvestors,
    serviceMocks.loadOpexCategories,
    serviceMocks.loadProjectCashBalances,
    serviceMocks.loadOwnerReviewQueue,
    serviceMocks.loadCounterparties,
    serviceMocks.loadGroupedPartyDebtSummary,
    serviceMocks.loadPayablePayments,
    serviceMocks.loadReceivablePayments,
  ]) {
    loader.mockResolvedValue([]);
  }
  serviceMocks.createKasAccount.mockResolvedValue({ id: 'kas-1' });
  serviceMocks.createJournalEntry.mockResolvedValue(undefined);
  serviceMocks.resolveOwnerReviewItem.mockResolvedValue(undefined);
  serviceMocks.markFinanceNotificationIdsRead.mockReturnValue(new Set<string>());
}

describe('ensureChartOfAccounts — inisialisasi organisasi & ketahanan error', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    fromMock.mockReset();
  });

  it('tidak memanggil RPC seed bila seluruh akun sistem inti sudah ada', async () => {
    mockExistingAccounts(CORE_ROWS);
    await expect(ensureChartOfAccounts('org-1')).resolves.toBeUndefined();
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it('manager dengan COA parsial tidak gagal saat RPC seed menolak (42501)', async () => {
    mockExistingAccounts([{ type: 'kas' }, { type: 'laba' }]);
    rpcMock.mockResolvedValue({ error: { code: '42501', message: 'akses_ditolak' } });
    await expect(ensureChartOfAccounts('org-1')).resolves.toBeUndefined();
  });

  it('menolak dengan pesan jelas bila COA kosong dan pemanggil bukan owner', async () => {
    mockExistingAccounts([]);
    rpcMock.mockResolvedValue({ error: { code: '42501', message: 'akses_ditolak' } });
    await expect(ensureChartOfAccounts('org-1')).rejects.toThrow(/belum diinisialisasi oleh pemilik/);
  });

  it('COA parsial tetap dipakai saat RPC seed gagal karena gangguan non-izin (mis. timeout)', async () => {
    mockExistingAccounts([{ type: 'kas' }, { type: 'laba' }]);
    rpcMock.mockResolvedValue({ error: { code: '57014', message: 'canceling statement due to statement timeout' } });
    await expect(ensureChartOfAccounts('org-1')).resolves.toBeUndefined();
  });

  it('menyertakan kode error saat COA kosong dan seed gagal non-izin', async () => {
    mockExistingAccounts([]);
    rpcMock.mockResolvedValue({ error: { code: '42883', message: 'function does not exist' } });
    await expect(ensureChartOfAccounts('org-1')).rejects.toThrow(/Gagal menyiapkan Chart of Accounts.*42883/);
  });
});

describe('state data keuangan: kosong vs ada aktivitas', () => {
  it('organisasi baru tanpa transaksi terdeteksi kosong dan tidak memakai mock', () => {
    const data = emptyBizFinanceData();
    expect(isFinanceDataEmpty(data)).toBe(true);
    expect(data.journalCount).toBe(0);
    expect(data.ledger.totalKasBisnis).toBe(0);
    expect(data.accounts).toEqual([]);
  });

  it('satu jurnal saja berarti tidak kosong', () => {
    const data = emptyBizFinanceData();
    data.journals.push({ id: 'j1' } as never);
    data.journalCount = 1;
    expect(isFinanceDataEmpty(data)).toBe(false);
  });

  it('piutang atau hutang pajak berarti tidak kosong', () => {
    const withReceivable = emptyBizFinanceData();
    withReceivable.piutang.push({ id: 'r1' } as never);
    expect(isFinanceDataEmpty(withReceivable)).toBe(false);

    const withTaxPayable = emptyBizFinanceData();
    withTaxPayable.hutangPajak.push({ id: 't1' } as never);
    expect(isFinanceDataEmpty(withTaxPayable)).toBe(false);
  });
});

describe('FinanceLoadError — klasifikasi tahap kegagalan', () => {
  it('menyimpan tahap dan kode PostgREST dari error asal', () => {
    const cause = Object.assign(new Error('column x does not exist'), { code: '42703' });
    const err = new FinanceLoadError('payables', cause);
    expect(err.stage).toBe('payables');
    expect(err.code).toBe('42703');
    expect(err.message).toBe('column x does not exist');
    expect(err.name).toBe('FinanceLoadError');
  });

  it('tidak melempar ulang error yang sudah terbungkus', () => {
    const wrapped = new FinanceLoadError('journals', new Error('boom'));
    expect(wrapped.code).toBeNull();
    expect(wrapped.stage).toBe('journals');
  });

  it('menyediakan label Bahasa Indonesia untuk seluruh tahap termasuk tahap skema opsional', () => {
    expect(FINANCE_LOAD_STAGE_LABELS.project_cash).toBe('Kas Proyek');
    expect(FINANCE_LOAD_STAGE_LABELS.review_queue).toBe('Antrean Tinjauan Pemilik');
    expect(FINANCE_LOAD_STAGE_LABELS.counterparties).toBe('Pihak Terkait');
    expect(FINANCE_LOAD_STAGE_LABELS.party_debt).toBe('Ringkasan Hutang/Piutang Pihak');
    expect(FINANCE_LOAD_STAGE_LABELS.debt_payments).toBe('Pembayaran Hutang/Piutang');
  });
});

describe('loadBizFinanceData — skema opsional tidak menelan error nyata', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    fromMock.mockReset();
    resetServiceMocks();
    mockSupabaseTables({ planner_finance_accounts: { data: CORE_ROWS, error: null } });
  });

  it.each([
    ['loadProjectCashBalances', 'project_cash', '42501'],
    ['loadProjectCashBalances', 'project_cash', '57014'],
    ['loadGroupedPartyDebtSummary', 'party_debt', '42501'],
    ['loadGroupedPartyDebtSummary', 'party_debt', '57014'],
  ] as const)('%s (tahap %s) dengan kode %s melempar FinanceLoadError', async (loader, stage, code) => {
    serviceMocks[loader].mockRejectedValue(Object.assign(new Error(`kegagalan ${code}`), { code }));
    await expect(loadBizFinanceData('org-1', [])).rejects.toMatchObject({
      name: 'FinanceLoadError',
      stage,
      code,
    });
  });

  it('PGRST202 (RPC/view belum terpasang) dikembalikan sebagai data kosong', async () => {
    serviceMocks.loadProjectCashBalances.mockRejectedValue(Object.assign(new Error('unknown rpc'), { code: 'PGRST202' }));
    serviceMocks.loadGroupedPartyDebtSummary.mockRejectedValue(Object.assign(new Error('view belum ada'), { code: 'PGRST202' }));

    const data = await loadBizFinanceData('org-1', []);
    expect(data.reviewQueue).toEqual([]);
    expect(data.counterparties).toEqual([]);
    expect(data.partyDebtSummary).toEqual([]);
    expect(data.payablePayments).toEqual([]);
    expect(data.receivablePayments).toEqual([]);
  });

  it('pesan "does not exist"/"schema cache" juga dianggap skema opsional belum terpasang', async () => {
    serviceMocks.loadCounterparties.mockRejectedValue(new Error('relation "planner_parties" does not exist'));
    serviceMocks.loadPayablePayments.mockRejectedValue(new Error('could not find table in schema cache'));

    const data = await loadBizFinanceData('org-1', []);
    expect(data.counterparties).toEqual([]);
    expect(data.payablePayments).toEqual([]);
  });
});

describe('Neraca demo — deterministik pada asOfDate mockData', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('selisih Rp 0 dan prabayar tetap per 2026-12-20 walau jam sistem 2027-03-15', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-03-15T12:00:00Z'));

    const result = computeDemoBalanceSheet(createDemoFinanceData(), DEMO_AS_OF_DATE);
    expect(Math.round(result.selisih)).toBe(0);
    expect(Math.abs(result.totalAset - result.totalPasiva)).toBeLessThan(0.01);
    expect(result.totalPraBayar).toBeCloseTo(1269041.0959, 2);
  });
});

describe('RLS keuangan — struktur migrasi & skrip verifikasi', () => {
  const testDir = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(testDir, '../../../../../../..');
  const legacyMigrationPath = path.join(repoRoot, 'my-supabase-project/supabase/migrations/20261220100000_p_finance_rls_hardening.sql');
  const updatedAtMigrationPath = path.join(repoRoot, 'my-supabase-project/supabase/migrations/20261222100000_admin_content_publishes_updated_at.sql');
  const migrationV2Path = path.join(repoRoot, 'my-supabase-project/supabase/migrations/20261222110000_p_finance_rls_hardening_v2.sql');
  const chatGuardMigrationPath = path.join(repoRoot, 'my-supabase-project/supabase/migrations/20261222120000_chat_workspace_scope_guard.sql');
  const patchPath = path.join(repoRoot, 'scripts/patch-supabase-finance-rls.sh');
  const workflowPath = path.join(repoRoot, '.github/workflows/patch-supabase-finance-rls.yml');
  const legacySql = readFileSync(legacyMigrationPath, 'utf8');
  const updatedAtSql = readFileSync(updatedAtMigrationPath, 'utf8');
  const v2Sql = readFileSync(migrationV2Path, 'utf8');
  const chatGuardSql = readFileSync(chatGuardMigrationPath, 'utf8');
  const sql = `${legacySql}\n${updatedAtSql}\n${v2Sql}\n${chatGuardSql}`;
  const patch = readFileSync(patchPath, 'utf8');
  const workflow = readFileSync(workflowPath, 'utf8');
  const ledgerTables = [
    'planner_finance_accounts',
    'planner_journal_entries',
    'planner_journal_lines',
    'planner_payables',
    'planner_receivables',
  ];
  const forbiddenTables = [
    'planner_attendance_records',
    'planner_daily_logs',
    'planner_work_items',
    'planner_bon_requests',
  ];
  const orderedMigrations = [
    'my-supabase-project/supabase/migrations/20261222100000_admin_content_publishes_updated_at.sql',
    'my-supabase-project/supabase/migrations/20261222110000_p_finance_rls_hardening_v2.sql',
    'my-supabase-project/supabase/migrations/20261222120000_chat_workspace_scope_guard.sql',
  ];

  it('idempoten: memakai CREATE OR REPLACE / DROP POLICY IF EXISTS sebelum CREATE POLICY', () => {
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.planner_role_rank');
    expect(sql).toMatch(/DROP POLICY IF EXISTS/);
    expect(sql).toMatch(/CREATE POLICY/);
    expect(sql).toContain('DROP POLICY IF EXISTS planner_journal_lines_read');
    expect(sql).toContain('DROP POLICY IF EXISTS planner_journal_lines_write');
    expect(sql).toContain('DROP POLICY IF EXISTS planner_journal_lines_insert');
  });

  it('mendefinisikan peran owner/admin/manager/finance dan memakai is_org_member manager', () => {
    expect(sql).toContain("WHEN 'owner' THEN 30");
    expect(sql).toContain("WHEN 'admin' THEN 25");
    expect(sql).toContain("WHEN 'manager' THEN 20");
    expect(sql).toContain("WHEN 'finance' THEN 20");
    expect(sql).toContain("public.is_org_member(org_id, ''manager'')");
    expect(sql).toContain("public.is_org_member(e.org_id, 'manager')");
  });

  it('mencabut akses anon dan mencakup tabel ledger wajib', () => {
    expect(sql).toContain('REVOKE ALL ON TABLE public.%I FROM anon');
    for (const table of ledgerTables) {
      expect(sql).toContain(`'${table}'`);
      expect(patch).toContain(`'${table}'`);
    }
  });

  it('tidak menyentuh tabel di luar domain ledger', () => {
    for (const table of forbiddenTables) {
      expect(sql).not.toContain(table);
      expect(patch).not.toContain(table);
    }
  });

  it('runner tidak menjalankan ulang migrasi legacy dan menerapkan 3 migrasi baru berurutan', () => {
    expect(patch).not.toContain('20261220100000_p_finance_rls_hardening.sql');
    let previousIndex = -1;
    for (const migration of orderedMigrations) {
      const index = patch.indexOf(migration);
      expect(index, migration).toBeGreaterThan(previousIndex);
      previousIndex = index;
    }
  });

  it('runner membungkus bundle dalam satu transaksi dan transaction-aware terhadap BEGIN/COMMIT', () => {
    expect(patch).toContain('BEGIN;');
    expect(patch).toContain('COMMIT;');
    expect(patch.toLowerCase()).toContain('transaction-aware');
    expect(patch).toContain('top-level');
    expect(patch).toContain('normalizeTopLevelTransactions');
  });

  it('assertion fail-closed memeriksa legacy, missing, anon, role, dan RLS org_id', () => {
    expect(patch).toContain('RAISE EXCEPTION');
    expect(patch).toContain('missing_tables');
    expect(patch).toContain('legacy_policies');
    expect(patch).toContain('missing_read_policies');
    expect(patch).toContain('missing_columns');
    expect(patch).toContain('anon_readable_tables');
    expect(patch).toContain('anon_privileged_tables');
    expect(patch).toContain('rls_disabled_tables');
    expect(patch).toContain('role_rank_ok');
    expect(patch).toContain('role_check_ok');
    expect(patch).toContain("policyname = 'finance_read_' || ft.t");
  });

  it('assertion memeriksa updated_at, trigger aktif, dan indeks antrean konten', () => {
    expect(updatedAtSql).toContain('ADD COLUMN IF NOT EXISTS updated_at');
    expect(updatedAtSql).toContain('trg_admin_content_publishes_set_updated_at');
    expect(patch).toContain("table_name = 'admin_content_publishes'");
    expect(patch).toContain("column_name = 'updated_at'");
    expect(patch).toContain('updated_at_column_ok');
    expect(patch).toContain('updated_at_nulls');
    expect(patch).toContain('updated_at_trigger_ok');
    expect(patch).toContain('updated_at_index_ok');
    expect(patch).toContain("p.proname = 'set_updated_at'");
    expect(patch).toContain('trg_admin_content_publishes_set_updated_at');
  });

  it('assertion memeriksa guard chat org_id/user_id dan trigger aktif pada kedua tabel', () => {
    expect(chatGuardSql).toContain('NEW.org_id IS DISTINCT FROM OLD.org_id');
    expect(chatGuardSql).toContain('NEW.user_id IS DISTINCT FROM OLD.user_id');
    expect(patch).toContain('chat_guard_function_ok');
    expect(patch).toContain('chat_session_trigger_ok');
    expect(patch).toContain('chat_message_trigger_ok');
    expect(patch).toContain("p.proname = 'planner_guard_chat_scope'");
    expect(patch).toContain('trg_planner_agent_chat_sessions_scope_guard');
    expect(patch).toContain('trg_planner_agent_chat_messages_scope_guard');
  });

  it('workflow hanya dipicu manual dan menjalankan runner patch', () => {
    expect(workflow).toContain('workflow_dispatch:');
    expect(workflow).not.toContain('push:');
    expect(workflow).not.toContain('pull_request:');
    expect(workflow).not.toContain('deploy');
    expect(workflow).toContain('bash scripts/patch-supabase-finance-rls.sh');
  });
});

function createLocalStorageShim(): Storage {
  const mem = new Map<string, string>();
  return {
    get length() {
      return mem.size;
    },
    clear() {
      mem.clear();
    },
    getItem(key: string) {
      return mem.has(key) ? mem.get(key)! : null;
    },
    key(index: number) {
      return Array.from(mem.keys())[index] ?? null;
    },
    removeItem(key: string) {
      mem.delete(key);
    },
    setItem(key: string, value: string) {
      mem.set(key, String(value));
    },
  };
}

function renderAppProviderHook(
  Component: (props: unknown) => unknown,
  initialProps: Record<string, unknown>,
) {
  reactRuntime.reset();
  let props = initialProps;
  const render = () => {
    const element = reactRuntime.render(Component, props) as { props: { value: Record<string, unknown> } };
    return element.props.value;
  };
  let value = render();
  return {
    get value() {
      return value;
    },
    rerender(nextProps: Record<string, unknown>) {
      props = nextProps;
      value = render();
      return value;
    },
  };
}

describe('AppContext — aksi tulis memakai orgId terbaru setelah rerender', () => {
  beforeEach(() => {
    resetServiceMocks();
    fromMock.mockReset();
    rpcMock.mockReset();
    mockSupabaseTables({ planner_finance_accounts: { data: CORE_ROWS, error: null } });
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: createLocalStorageShim(),
    });
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('addKasAkun mengirim ctx.orgId baru setelah props orgId berubah', async () => {
    const { AppProvider } = await import('../../context/AppContext');
    const hook = renderAppProviderHook(AppProvider as unknown as (props: unknown) => unknown, {
      children: null,
      orgId: 'org-a',
      userId: 'user-1',
      demo: false,
    });

    await (hook.value.addKasAkun as (nama: string, saldoAwal: number) => Promise<boolean>)('Kas A', 0);
    expect(serviceMocks.createKasAccount).toHaveBeenLastCalledWith({ orgId: 'org-a', name: 'Kas A' });

    hook.rerender({
      children: null,
      orgId: 'org-b',
      userId: 'user-1',
      demo: false,
    });
    await (hook.value.addKasAkun as (nama: string, saldoAwal: number) => Promise<boolean>)('Kas B', 0);
    expect(serviceMocks.createKasAccount).toHaveBeenLastCalledWith({ orgId: 'org-b', name: 'Kas B' });
    expect(serviceMocks.loadAccounts).toHaveBeenLastCalledWith('org-b');
  });
});
