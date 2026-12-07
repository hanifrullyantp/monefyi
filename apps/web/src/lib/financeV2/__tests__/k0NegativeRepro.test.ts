import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JournalLineEnriched } from '../reports/types';

type MockTableRow = Record<string, unknown>;

const { mockState, fromMock } = vi.hoisted(() => {
  const state = {
    postgrestMaxRows: 1000,
    journalEntries: [] as MockTableRow[],
    accounts: [] as MockTableRow[],
    receivables: [] as MockTableRow[],
    payables: [] as MockTableRow[],
    opexCategories: [] as MockTableRow[],
    opexBudgets: [] as MockTableRow[],
    rapItems: [] as MockTableRow[],
    opexRealizations: [] as MockTableRow[],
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
      case 'planner_journal_entries':
        return state.journalEntries;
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
      case 'planner_rap_items':
        return state.rapItems;
      case 'planner_opex_realizations':
        return state.opexRealizations;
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

    const execute = async () => {
      const matched = rowsForTable(table).filter((row) => predicates.every((fn) => fn(row)));
      const usedRange = rangeFrom !== undefined && rangeTo !== undefined;
      const sliced = usedRange
        ? matched.slice(rangeFrom, rangeTo! + 1)
        : matched.slice(0, state.postgrestMaxRows);

      if (table === 'planner_journal_entries') {
        state.journalQueries.push({
          gteEntryDate,
          lteEntryDate,
          usedRange,
          returnedCount: sliced.length,
          totalMatchedCount: matched.length,
        });
      }

      return { data: sliced, error: null };
    };

    const builder: Record<string, unknown> = {
      select() {
        return builder;
      },
      eq(col: string, val: unknown) {
        predicates.push((row) => row[col] === val);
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
      range(from: number, to: number) {
        rangeFrom = from;
        rangeTo = to;
        state.rangeCalls.push({ table, from, to });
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
  };
});

vi.mock('../../supabase', () => ({
  supabase: {
    from: fromMock,
    rpc: vi.fn(),
  },
}));

import { orgToday, todayWib } from '@domain/dates';
import { computeRecognizableRevenue, resolveEffectiveRevenueRecognitionMethod } from '@domain/revenueRecognition';
import { buildProfitLossFromLines, buildProfitLossReport } from '../reports/profitLossReport';
import { buildProjectReports } from '../reports/projectReport';
import { buildCashFlowFromLines, buildCashFlowReport } from '../reports/cashFlowReport';
import { loadEnrichedJournalLines } from '../reports/loadReportData';
import { loadOverviewThreeCards } from '../../../services/financeV2/overviewCardsService';

const ORG_ID = 'org-k0-repro';
const PROJECT_ID = 'p1';
const PROJECT_NAMES: Record<string, string> = { [PROJECT_ID]: 'Proyek P1' };

function createSeedDatasetLines(): JournalLineEnriched[] {
  // Kontrak P1 = 100jt, RAP = 80jt, Progres fisik = 65%
  // Bulan 1 (2026-01): DP Rp 30.000.000 (Dr Kas Proyek 30jt / Cr Uang Muka Klien 30jt)
  //                     Biaya proyek Rp 35.000.000 (Dr hpp_material 35jt / Cr Kas Proyek 35jt)
  // Bulan 2 (2026-02): Biaya proyek tambahan Rp 30.000.000 (Dr hpp_material 30jt / Cr Kas Proyek 30jt)
  //                     Belum ada pengakuan DP karena default revenue_recognition_method = 'termin' (dpRecognized = 0)
  return [
    {
      journalId: 'j-dp-1',
      entryDate: '2026-01-10',
      description: 'Terima DP Proyek P1 (30%)',
      referenceType: 'project_income',
      referenceId: 'inc-dp-1',
      accountId: 'acc-kas-p1',
      accountName: 'Kas Proyek P1',
      accountType: 'kas',
      accountCategory: 'aktiva',
      projectId: PROJECT_ID,
      debit: 30_000_000,
      credit: 0,
    },
    {
      journalId: 'j-dp-1',
      entryDate: '2026-01-10',
      description: 'Terima DP Proyek P1 (30%)',
      referenceType: 'project_income',
      referenceId: 'inc-dp-1',
      accountId: 'acc-um-klien',
      accountName: 'Uang Muka Klien',
      accountType: 'uang_muka_klien',
      accountCategory: 'pasiva',
      projectId: PROJECT_ID,
      debit: 0,
      credit: 30_000_000,
    },
    {
      journalId: 'j-cost-1',
      entryDate: '2026-01-20',
      description: 'Belanja material tahap 1',
      referenceType: 'project_expense',
      referenceId: 'cost-1',
      accountId: 'acc-hpp-mat',
      accountName: 'HPP Material',
      accountType: 'hpp_material',
      accountCategory: 'beban',
      projectId: PROJECT_ID,
      debit: 35_000_000,
      credit: 0,
    },
    {
      journalId: 'j-cost-1',
      entryDate: '2026-01-20',
      description: 'Belanja material tahap 1',
      referenceType: 'project_expense',
      referenceId: 'cost-1',
      accountId: 'acc-kas-p1',
      accountName: 'Kas Proyek P1',
      accountType: 'kas',
      accountCategory: 'aktiva',
      projectId: PROJECT_ID,
      debit: 0,
      credit: 35_000_000,
    },
    {
      journalId: 'j-cost-2',
      entryDate: '2026-02-15',
      description: 'Belanja material tahap 2',
      referenceType: 'project_expense',
      referenceId: 'cost-2',
      accountId: 'acc-hpp-mat',
      accountName: 'HPP Material',
      accountType: 'hpp_material',
      accountCategory: 'beban',
      projectId: PROJECT_ID,
      debit: 30_000_000,
      credit: 0,
    },
    {
      journalId: 'j-cost-2',
      entryDate: '2026-02-15',
      description: 'Belanja material tahap 2',
      referenceType: 'project_expense',
      referenceId: 'cost-2',
      accountId: 'acc-kas-p1',
      accountName: 'Kas Proyek P1',
      accountType: 'kas',
      accountCategory: 'aktiva',
      projectId: PROJECT_ID,
      debit: 0,
      credit: 30_000_000,
    },
  ];
}

function resetMockState() {
  mockState.postgrestMaxRows = 1000;
  mockState.journalEntries = [];
  mockState.accounts = [];
  mockState.receivables = [];
  mockState.payables = [];
  mockState.opexCategories = [];
  mockState.opexBudgets = [];
  mockState.rapItems = [];
  mockState.opexRealizations = [];
  mockState.rangeCalls = [];
  mockState.journalQueries = [];
  fromMock.mockClear();
}

describe('Fase K0-D: Reproduksi Negatif Laporan Keuangan Minus & Tidak Akurat (Kode Eksisting)', () => {
  beforeEach(() => {
    resetMockState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('(a) Q-05 / Default termin: P&L melaporkan laba MINUS -Rp 65.000.000 & computeRecognizableRevenue menghasilkan 0 pada progres 65%', () => {
    const seedLines = createSeedDatasetLines();

    const pl = buildProfitLossFromLines(seedLines, PROJECT_NAMES, {}, {});
    const cashFlow = buildCashFlowFromLines(seedLines, []);

    // Default konservatif 'termin' tanpa termin eksplisit menghasilkan pengakuan Rp 0
    const terminRecognition = computeRecognizableRevenue({
      method: 'termin',
      contractValue: 100_000_000,
      dpReceivedTotal: 30_000_000,
      dpAlreadyRecognized: 0,
      progressPct: 65,
    });

    // Bandingkan dengan basis progress_pct (65% x DP Rp 30jt = Rp 19.500.000)
    const progressRecognition = computeRecognizableRevenue({
      method: 'progress_pct',
      contractValue: 100_000_000,
      dpReceivedTotal: 30_000_000,
      dpAlreadyRecognized: 0,
      progressPct: 65,
    });

    expect(pl.revenue).toBe(0);
    expect(pl.hpp).toBe(65_000_000);
    expect(pl.grossProfit).toBe(-65_000_000);
    expect(pl.netProfit).toBe(-65_000_000);

    expect(terminRecognition.recognizableAmount).toBe(0);
    expect(progressRecognition.recognizableAmount).toBe(19_500_000);

    // Posisi kas aktual = +30jt - 65jt = -35jt (selisih Rp 30.000.000 terhadap laba akuntansi -65jt)
    expect(cashFlow.inflows).toBe(30_000_000);
    expect(cashFlow.outflows).toBe(65_000_000);
    expect(cashFlow.closingBalance).toBe(-35_000_000);

    // Jika pengakuan DP progress_pct (Rp 19,5jt) diposting, laba menjadi -45,5jt (selisih Rp 19.500.000)
    const plWithProgressDp = buildProfitLossFromLines(
      [
        ...seedLines,
        {
          journalId: 'j-dp-rec-1',
          entryDate: '2026-02-28',
          description: 'Pengakuan pendapatan DP 65%',
          referenceType: 'revenue_recognition',
          referenceId: 'rec-dp-1',
          accountId: 'acc-um-klien',
          accountName: 'Uang Muka Klien',
          accountType: 'uang_muka_klien',
          accountCategory: 'pasiva',
          projectId: PROJECT_ID,
          debit: progressRecognition.recognizableAmount,
          credit: 0,
        },
        {
          journalId: 'j-dp-rec-1',
          entryDate: '2026-02-28',
          description: 'Pengakuan pendapatan DP 65%',
          referenceType: 'revenue_recognition',
          referenceId: 'rec-dp-1',
          accountId: 'acc-pendapatan',
          accountName: 'Pendapatan Proyek',
          accountType: 'pendapatan_proyek',
          accountCategory: 'pendapatan',
          projectId: PROJECT_ID,
          debit: 0,
          credit: progressRecognition.recognizableAmount,
        },
      ],
      PROJECT_NAMES,
      {},
      {},
    );

    expect(plWithProgressDp.revenue).toBe(19_500_000);
    expect(plWithProgressDp.netProfit).toBe(-45_500_000);
    expect(plWithProgressDp.netProfit - pl.netProfit).toBe(19_500_000);

    // Perbaikan K1 Q-05: proyek ber-RAP/progres > 0 otomatis memakai 'progress_pct' kecuali 'termin' diatur eksplisit
    expect(resolveEffectiveRevenueRecognitionMethod({ configuredMethod: null, hasRap: true, progressPct: 65 })).toBe('progress_pct');
    expect(resolveEffectiveRevenueRecognitionMethod({ configuredMethod: 'termin', explicitOverride: true, hasRap: true, progressPct: 65 })).toBe('termin');
  });

  it('(b) K1 fix: Reversal lintas bulan pada akun COA F1 tidak bergantung pada journalRefMap & legacy laba memunculkan integrityWarning (tanpa menebak)', () => {
    // 1. Reversal lintas bulan pada pendapatan_proyek dengan projectId di baris jurnal -> tepat mengurangi pendapatan Proyek P1 tanpa butuh jurnal Bulan 1
    const febIncomeReversalF1: JournalLineEnriched[] = [
      {
        journalId: 'j-rev-inc-feb',
        entryDate: '2026-02-05',
        description: 'Reversal Termin 1',
        referenceType: 'reversal',
        referenceId: 'j-inc-jan',
        accountId: 'acc-pendapatan',
        accountName: 'Pendapatan Proyek',
        accountType: 'pendapatan_proyek',
        accountCategory: 'pendapatan',
        projectId: PROJECT_ID,
        debit: 20_000_000,
        credit: 0,
      },
    ];
    const plFebRevF1 = buildProfitLossFromLines(febIncomeReversalF1, PROJECT_NAMES, {}, {});
    expect(plFebRevF1.revenue).toBe(-20_000_000);
    expect(plFebRevF1.hpp).toBe(0);
    expect(plFebRevF1.revenueByProject).toEqual([
      { projectId: PROJECT_ID, projectName: 'Proyek P1', amount: -20_000_000 },
    ]);

    // 2. Reversal lintas bulan pada beban_opex -> tepat mengurangi opex (bukan HPP!)
    const febOpexReversalF1: JournalLineEnriched[] = [
      {
        journalId: 'j-rev-opex-feb',
        entryDate: '2026-02-06',
        description: 'Reversal Opex Januari',
        referenceType: 'reversal',
        referenceId: 'j-opex-jan',
        accountId: 'acc-opex',
        accountName: 'Beban Operasional',
        accountType: 'beban_opex',
        accountCategory: 'beban',
        projectId: null,
        debit: 0,
        credit: 20_000_000,
      },
    ];
    const plFebOpexF1 = buildProfitLossFromLines(febOpexReversalF1, PROJECT_NAMES, {}, {});
    expect(plFebOpexF1.opex).toBe(-20_000_000);
    expect(plFebOpexF1.hpp).toBe(0);
    expect(plFebOpexF1.grossProfit).toBe(0);

    // 3. Baris akun 'laba' legacy tidak lagi ditebak oleh jalur laporan melainkan memicu peringatan integritas eksplisit
    const legacyLabaLines: JournalLineEnriched[] = [
      {
        journalId: 'j-rev-close-feb',
        entryDate: '2026-02-07',
        description: 'Sisa akun laba legacy',
        referenceType: 'project_income',
        referenceId: 'inc-legacy',
        accountId: 'acc-laba',
        accountName: 'Laba Periode (Legacy)',
        accountType: 'laba',
        accountCategory: 'pasiva',
        projectId: PROJECT_ID,
        debit: 20_000_000,
        credit: 0,
      },
    ];
    const plLegacy = buildProfitLossFromLines(legacyLabaLines, PROJECT_NAMES, {}, {});
    expect(plLegacy.revenue).toBe(0);
    expect(plLegacy.integrityWarnings?.some((w) => w.code === 'legacy_laba_unreclassified')).toBe(true);
  });

  it('(c) K1 fix: projectReport tidak menghitung DP Uang Muka Klien sebagai revenue, & menampilkan Laba Akuntansi vs Posisi Kas berdampingan', () => {
    const seedLines = createSeedDatasetLines();
    const dpOnlyLines = seedLines.filter((l) => l.journalId === 'j-dp-1');

    const dpOnlyProjectReport = buildProjectReports(dpOnlyLines, PROJECT_NAMES);
    const dpOnlyProfitLoss = buildProfitLossFromLines(dpOnlyLines, PROJECT_NAMES, {}, {});

    expect(dpOnlyProfitLoss.revenue).toBe(0);
    expect(dpOnlyProjectReport[0]).toMatchObject({
      projectId: PROJECT_ID,
      projectName: 'Proyek P1',
      revenue: 0,
      expense: 0,
      net: 0,
      accountingProfit: 0,
      unrecognizedDp: 30_000_000,
      cashInflow: 30_000_000,
      cashOutflow: 0,
      cashPosition: 30_000_000,
    });

    // Pada dataset penuh (DP 30jt + Biaya 65jt): revenue = 0, Laba Akuntansi = -65jt, Posisi Kas Proyek = -35jt + penjelasan!
    const fullProjectReport = buildProjectReports(seedLines, PROJECT_NAMES);
    const fullProfitLoss = buildProfitLossFromLines(seedLines, PROJECT_NAMES, {}, {});
    expect(fullProjectReport[0].revenue).toBe(fullProfitLoss.revenue);
    expect(fullProjectReport[0].accountingProfit).toBe(-65_000_000);
    expect(fullProjectReport[0].cashPosition).toBe(-35_000_000);
    expect(fullProjectReport[0].profitExplanation).toMatch(/DP Rp 30\.000\.000|Uang Muka Klien/i);
  });

  it('(d) K1 fix: UTC vs WIB cutoff teratasi dengan todayWib & prevDayWib pada 2026-03-31T17:30:00Z (00:30 WIB)', async () => {
    const instant = new Date('2026-03-31T17:30:00Z'); // = 2026-04-01 00:30 WIB
    const utcDateStr = instant.toISOString().slice(0, 10);
    const wibDateStr = orgToday('Asia/Jakarta', instant);

    expect(utcDateStr).toBe('2026-03-31');
    expect(wibDateStr).toBe('2026-04-01');
    expect(todayWib(instant)).toBe('2026-04-01');

    vi.useFakeTimers();
    vi.setSystemTime(instant);

    mockState.receivables = [
      {
        id: 'rec-due-apr1',
        org_id: ORG_ID,
        debtor_type: 'project',
        debtor_name: 'Klien P1',
        debtor_project_id: PROJECT_ID,
        party_id: null,
        amount: 15_000_000,
        paid_amount: 0,
        due_date: '2026-04-01',
        status: 'open',
        notes: 'Termin 1 jatuh tempo 1 April 2026 WIB',
        created_at: '2026-03-01T00:00:00Z',
      },
    ];

    const cards = await loadOverviewThreeCards(ORG_ID, [{ id: PROJECT_ID, name: 'Proyek P1' }]);
    expect(cards.card1CashDebt.totalReceivable).toBe(15_000_000);
    // Setelah K1 WIB fix: overdueReceivable = 15.000.000 per 2026-04-01 00:30 WIB
    expect(cards.card1CashDebt.overdueReceivable).toBe(15_000_000);

    mockState.journalEntries = [
      {
        id: 'j-kas-mar31',
        org_id: ORG_ID,
        entry_date: '2026-03-31',
        description: 'Penerimaan kas akhir Maret',
        reference_type: 'project_income',
        reference_id: 'inc-mar31',
        lines: [
          {
            account_id: 'acc-kas-p1',
            debit: 25_000_000,
            credit: 0,
            project_id: PROJECT_ID,
            party_id: null,
            account: { id: 'acc-kas-p1', name: 'Kas Proyek P1', type: 'kas', category: 'aktiva', project_id: PROJECT_ID },
          },
        ],
      },
    ];
    mockState.journalQueries = [];

    const cashFlowApr = await buildCashFlowReport({
      orgId: ORG_ID,
      dateFrom: '2026-04-01T00:00:00+07:00',
      dateTo: '2026-04-30',
    });

    // Setelah K1 prevDayWib: query loadAllJournalLinesUpTo menerima lte('entry_date', '2026-03-31')
    const upToQuery = mockState.journalQueries.find((q) => !q.gteEntryDate && q.lteEntryDate);
    expect(upToQuery?.lteEntryDate).toBe('2026-03-31');
    expect(cashFlowApr.openingBalance).toBe(25_000_000);
    expect(cashFlowApr.closingBalance).toBe(25_000_000);
  });

  it('(e) K1 fix: Pagination penuh memuat 1.500 jurnal (0 entri hilang, HPP penuh Rp 150.000.000)', async () => {
    const TOTAL_JOURNALS = 1500;
    const AMOUNT_PER_JOURNAL = 100_000;
    const expectedTotalHpp = TOTAL_JOURNALS * AMOUNT_PER_JOURNAL;

    mockState.journalEntries = Array.from({ length: TOTAL_JOURNALS }, (_, idx) => {
      const seq = idx + 1;
      const day = String(((idx % 28) + 1)).padStart(2, '0');
      const month = idx < 750 ? '01' : '02';
      return {
        id: `j-bulk-${seq}`,
        org_id: ORG_ID,
        entry_date: `2026-${month}-${day}`,
        description: `Belanja material #${seq}`,
        reference_type: 'project_expense',
        reference_id: `cost-bulk-${seq}`,
        lines: [
          {
            account_id: 'acc-hpp-mat',
            debit: AMOUNT_PER_JOURNAL,
            credit: 0,
            project_id: PROJECT_ID,
            party_id: null,
            account: { id: 'acc-hpp-mat', name: 'HPP Material', type: 'hpp_material', category: 'beban', project_id: PROJECT_ID },
          },
          {
            account_id: 'acc-kas-p1',
            debit: 0,
            credit: AMOUNT_PER_JOURNAL,
            project_id: PROJECT_ID,
            party_id: null,
            account: { id: 'acc-kas-p1', name: 'Kas Proyek P1', type: 'kas', category: 'aktiva', project_id: PROJECT_ID },
          },
        ],
      };
    });

    const loadedLines = await loadEnrichedJournalLines({
      orgId: ORG_ID,
      dateFrom: '2026-01-01',
      dateTo: '2026-02-28',
    });

    const pl = await buildProfitLossReport(
      { orgId: ORG_ID, dateFrom: '2026-01-01', dateTo: '2026-02-28' },
      {
        projectNames: PROJECT_NAMES,
        opexCategoryNames: {},
        receivableProjectMap: {},
        opexRealizationCategory: {},
      },
    );

    expect(mockState.rangeCalls.length).toBeGreaterThanOrEqual(2);
    const uniqueJournalIds = new Set(loadedLines.map((l) => l.journalId));
    expect(uniqueJournalIds.size).toBe(TOTAL_JOURNALS);
    expect(pl.hpp).toBe(expectedTotalHpp);
  });
});
