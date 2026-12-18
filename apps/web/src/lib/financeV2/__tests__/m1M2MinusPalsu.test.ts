import { describe, expect, it } from 'vitest';
import { getBusinessCashPosition } from '@domain/cashPosition';
import { evaluateReportInvariants } from '@domain/reportInvariants';
import { buildOverviewThreeCards } from '../overviewCards';
import {
  computeLedgerTotals,
  computeLedgerTotalsForMonth,
  type RawJournalEntry,
} from '../../../pages/keuangan-bisnis/data/dbAdapter';
import {
  buildProjectFundingDraft,
  buildRealCashAdjustmentDraft,
  findOrphanProjectJournalsFromRows,
} from '../../../pages/keuangan-bisnis/data/cleanupWizardService';
import type { FinanceAccount } from '../../../types/financeV2';

function mkAcc(
  partial: Pick<FinanceAccount, 'id' | 'name' | 'type' | 'category' | 'project_id' | 'current_balance' | 'created_at'>,
): FinanceAccount {
  return {
    org_id: 'org-intero',
    parent_id: null,
    is_system: false,
    is_active: true,
    metadata: {},
    updated_at: partial.created_at,
    ...partial,
  };
}

function makeInteroSeed() {
  const accounts: FinanceAccount[] = [
    mkAcc({
      id: 'kas-bisnis',
      name: 'Kas Bisnis',
      type: 'kas',
      category: 'aktiva',
      project_id: null,
      current_balance: -318_000,
      created_at: '2026-06-25T00:00:00Z',
    }),
    mkAcc({
      id: 'kas-kanopi',
      name: 'Kas KANOPI ALOEVERA',
      type: 'kas',
      category: 'aktiva',
      project_id: 'proj-kanopi',
      current_balance: -80_337_696,
      created_at: '2026-07-29T00:00:00Z',
    }),
    mkAcc({
      id: 'kas-lisa',
      name: 'Kas Kitchen Set Bu Lisa',
      type: 'kas',
      category: 'aktiva',
      project_id: 'proj-lisa',
      current_balance: 8_160_890,
      created_at: '2026-11-10T00:00:00Z',
    }),
    mkAcc({
      id: 'kas-cece-done',
      name: 'Kas furniture cece',
      type: 'kas',
      category: 'aktiva',
      project_id: 'proj-cece',
      current_balance: -45_076_786,
      created_at: '2026-06-13T00:00:00Z',
    }),
    mkAcc({
      id: 'acc-uang-muka',
      name: 'Uang Muka Klien',
      type: 'uang_muka_klien',
      category: 'pasiva',
      project_id: null,
      current_balance: 75_000_000,
      created_at: '2026-07-29T00:00:00Z',
    }),
    mkAcc({
      id: 'acc-pendapatan',
      name: 'Pendapatan Proyek',
      type: 'pendapatan_proyek',
      category: 'pendapatan',
      project_id: null,
      current_balance: 63_645_000,
      created_at: '2026-11-10T00:00:00Z',
    }),
    mkAcc({
      id: 'acc-hpp',
      name: 'HPP Proyek - Material',
      type: 'hpp_material',
      category: 'beban',
      project_id: null,
      current_balance: 256_216_592,
      created_at: '2026-06-13T00:00:00Z',
    }),
  ];

  const projects = [
    { id: 'proj-kanopi', name: 'KANOPI ALOEVERA', status: 'active' },
    { id: 'proj-lisa', name: 'Kitchen Set Bu Lisa', status: 'active' },
    { id: 'proj-cece', name: 'furniture cece', status: 'completed' },
  ];

  return { accounts, projects };
}

describe('Fase M1 & M2 — Minus Palsu: Single Cash Selector, K1 Invariants, & Draft Builders', () => {
  it('getBusinessCashPosition memisahkan kas Aktif Sekarang vs Selesai/Arsip dan cocok dengan Neraca & Kartu 1', () => {
    const { accounts, projects } = makeInteroSeed();
    const pos = getBusinessCashPosition({ accounts, projects });

    // Aktif = Kas Bisnis (-318.000) + Kanopi (-80.337.696) + Lisa (+8.160.890)
    expect(pos.active.kasBisnis).toBe(-318_000);
    expect(pos.active.kasProyek).toBe(-72_176_806);
    expect(pos.active.totalKas).toBe(-72_494_806);

    // Arsip = furniture cece (-45.076.786)
    expect(pos.archived.kasProyek).toBe(-45_076_786);
    expect(pos.archived.totalKas).toBe(-45_076_786);

    // Total kumulatif = Hero = Neraca = Kartu 1 (selisih Rp 0)
    const ledger = computeLedgerTotals(accounts);
    expect(pos.all.totalKas).toBe(ledger.totalKasBisnis + ledger.totalKasProject);
    expect(pos.all.totalKas).toBe(-117_571_592);

    const cards = buildOverviewThreeCards({
      todayIso: '2026-12-09',
      monthLabel: '2026-12',
      accounts,
      projects,
      monthLines: [],
      allProjectLines: [],
      projectNames: {
        'proj-kanopi': 'KANOPI ALOEVERA',
        'proj-lisa': 'Kitchen Set Bu Lisa',
        'proj-cece': 'furniture cece',
      },
      opexCategoryNames: {},
      rapPlannedByProject: {},
      receivables: [],
      payables: [],
      monthlyOpexPlanned: 0,
    });

    expect(cards.card1CashDebt.totalCash).toBe(pos.all.totalKas);
    expect(cards.card1CashDebt.activeTotalCash).toBe(pos.active.totalKas);
    expect(cards.card1CashDebt.archivedTotalCash).toBe(pos.archived.totalKas);
    expect(cards.card1CashDebt.hasNegativeCash).toBe(true);
    // Invarian K1 TIDAK boleh false-pass saat kas negatif!
    expect(cards.invariants?.ok).toBe(false);
    expect(cards.invariants?.failedChecks.some((c) => c.code === 'no_negative_cash')).toBe(true);
  });

  it('evaluateReportInvariants menolak false-pass saat kas minus dan lulus ketika kas >= 0 & seimbang', () => {
    const negInv = evaluateReportInvariants({
      periodLines: [],
      reportedNetProfit: 0,
      totalAktiva: 100_000_000,
      totalPasiva: 100_000_000,
      kasAccounts: [{ id: 'k1', name: 'Kas Bisnis', current_balance: -318_000, is_active: true }],
    });
    expect(negInv.ok).toBe(false);
    expect(negInv.failedChecks[0].code).toBe('no_negative_cash');
    expect(negInv.failedChecks[0].severity).toBe('warning');

    const okInv = evaluateReportInvariants({
      periodLines: [],
      reportedNetProfit: 0,
      totalAktiva: 100_000_000,
      totalPasiva: 100_000_000,
      kasAccounts: [{ id: 'k1', name: 'Kas Bisnis', current_balance: 25_000_000, is_active: true }],
    });
    expect(okInv.ok).toBe(true);
    expect(okInv.failedChecks).toHaveLength(0);
  });

  it('computeLedgerTotalsForMonth memecah Laba Bulan Ini vs Laba Ditahan secara as-of', () => {
    const { accounts } = makeInteroSeed();
    const journals: RawJournalEntry[] = [
      {
        id: 'j1',
        entry_date: '2026-10-15',
        description: 'Saldo awal',
        reference_type: 'manual',
        lines: [
          { id: 'l1', account_id: 'kas-bisnis', debit: 10_000_000, credit: 0 },
          { id: 'l2', account_id: 'acc-pendapatan', debit: 0, credit: 10_000_000 },
        ],
      },
      {
        id: 'j2',
        entry_date: '2026-11-10',
        description: 'Biaya material',
        reference_type: 'manual',
        lines: [
          { id: 'l3', account_id: 'acc-hpp', debit: 4_000_000, credit: 0 },
          { id: 'l4', account_id: 'kas-bisnis', debit: 0, credit: 4_000_000 },
        ],
      },
    ];

    const nov = computeLedgerTotalsForMonth(accounts, journals, '2026-11');
    expect(nov.totalKasBisnis).toBe(6_000_000);
    expect(nov.totalLabaDitahan).toBe(10_000_000);
    expect(nov.labaBerjalan).toBe(-4_000_000);
    expect(nov.totalAktiva).toBe(6_000_000);
    expect(nov.totalPasiva).toBe(6_000_000);
    expect(nov.isBalanced).toBe(true);
  });

  it('M2 draft builders menghasilkan draf penyesuaian saldo riil & pendanaan proyek tanpa mutasi', () => {
    const cashDraft = buildRealCashAdjustmentDraft({
      kasAccountId: 'kas-bisnis',
      kasAccountName: 'Kas Bisnis',
      bookBalance: -318_000,
      realBalance: 25_000_000,
      offsetKind: 'modal_disetor',
      entryDate: '2026-12-09',
    });
    expect(cashDraft).not.toBeNull();
    expect(cashDraft!.diff).toBe(25_318_000);
    expect(cashDraft!.debitAccountName).toBe('Kas Bisnis');
    expect(cashDraft!.creditAccountName).toBe('Modal Disetor Pemilik');

    const fundDraft = buildProjectFundingDraft({
      kasProyekId: 'kas-kanopi',
      kasProyekName: 'Kas KANOPI ALOEVERA',
      projectId: 'proj-kanopi',
      amount: 80_337_696,
      sourceKind: 'pinjaman_owner',
      entryDate: '2026-12-09',
    });
    expect(fundDraft.amount).toBe(80_337_696);
    expect(fundDraft.sourceAccountName).toContain('Pinjaman Pemilik');
  });

  it('findOrphanProjectJournalsFromRows mendeteksi biaya/pemasukan terhapus dan mengecualikan yang sudah dibalik', () => {
    const orphans = findOrphanProjectJournalsFromRows({
      entries: [
        { id: 'j-valid', entry_date: '2026-08-05', reference_type: 'project_expense', reference_id: 'cost-1', total_amount: 100_000, description: 'Valid' },
        { id: 'j-del-1', entry_date: '2026-08-05', reference_type: 'project_expense', reference_id: 'cost-deleted-1', total_amount: 1_640_000, description: 'ACP Seven (terhapus)' },
        { id: 'j-del-2', entry_date: '2026-08-05', reference_type: 'project_expense', reference_id: 'cost-deleted-2', total_amount: 350_000, description: 'Sudah dibalik' },
        { id: 'j-rev-2', entry_date: '2026-12-09', reference_type: 'reversal', reference_id: 'j-del-2', total_amount: 350_000, description: 'Pembalik' },
      ],
      linesByJournal: new Map([
        ['j-valid', [{ account_id: 'kas-jonni', project_id: null }]],
        ['j-del-1', [{ account_id: 'kas-jonni', project_id: null }]],
        ['j-del-2', [{ account_id: 'kas-jonni', project_id: null }]],
      ]),
      accountProjectMap: new Map([['kas-jonni', 'proj-jonni']]),
      projectNames: new Map([['proj-jonni', 'Kitcen set Serdam Jonni Candra']]),
      validCostIds: new Set(['cost-1']),
      validIncomeIds: new Set(),
    });

    expect(orphans).toHaveLength(1);
    expect(orphans[0]).toMatchObject({
      journalId: 'j-del-1',
      projectId: 'proj-jonni',
      projectName: 'Kitcen set Serdam Jonni Candra',
      amount: 1_640_000,
    });
  });
});

