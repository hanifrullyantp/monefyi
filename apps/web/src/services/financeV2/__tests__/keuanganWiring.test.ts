import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getBusinessCashPosition } from '@domain/cashPosition';
import { computeLedgerTotals, mapKasAccounts } from '../../../pages/keuangan-bisnis/data/dbAdapter';
import { mapPlannerProject } from '../../../lib/migration/planner-mapper';
import type { FinanceAccount } from '../../../types/financeV2';

const {
  rpcMock,
  fromMock,
  findSystemAccountMock,
  postJournalEntryMock,
} = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
  findSystemAccountMock: vi.fn(),
  postJournalEntryMock: vi.fn(),
}));

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    rpc: rpcMock,
    from: fromMock,
  },
}));

vi.mock('../accountService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../accountService')>();
  return {
    ...actual,
    findSystemAccount: findSystemAccountMock,
  };
});

vi.mock('../journalService', () => ({
  createJournalEntry: postJournalEntryMock,
}));

import { createPayable, recordPayablePayment } from '../payableService';
import { createReceivable, recordReceivablePayment } from '../receivableService';
import {
  closeProjectCashAtomic,
  reopenProjectCashAtomic,
} from '../projectCashLedgerService';

function buildBaseAccounts(): FinanceAccount[] {
  return [
    {
      id: 'acc-kas-bisnis',
      org_id: 'org-test',
      type: 'kas',
      category: 'aktiva',
      name: 'Kas Utama Bisnis',
      project_id: null,
      parent_id: null,
      is_system: true,
      is_active: true,
      current_balance: 50_000_000,
      metadata: {},
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-12-09T00:00:00Z',
    },
    {
      id: 'acc-kas-ghifari',
      org_id: 'org-test',
      type: 'kas',
      category: 'aktiva',
      name: 'Kas Kitchen set Ghifari Purnama 2',
      project_id: 'proj-ghifari',
      parent_id: null,
      is_system: false,
      is_active: true,
      current_balance: 10_742_526,
      metadata: {},
      created_at: '2026-06-01T00:00:00Z',
      updated_at: '2026-12-09T00:00:00Z',
    },
    {
      id: 'acc-kas-aktif',
      org_id: 'org-test',
      type: 'kas',
      category: 'aktiva',
      name: 'Kas Proyek Berjalan A',
      project_id: 'proj-aktif',
      parent_id: null,
      is_system: false,
      is_active: true,
      current_balance: 8_160_890,
      metadata: {},
      created_at: '2026-08-01T00:00:00Z',
      updated_at: '2026-12-09T00:00:00Z',
    },
    {
      id: 'acc-kas-selesai',
      org_id: 'org-test',
      type: 'kas',
      category: 'aktiva',
      name: 'Kas Proyek Selesai B',
      project_id: 'proj-selesai',
      parent_id: null,
      is_system: false,
      is_active: true,
      current_balance: 4_500_000,
      metadata: {},
      created_at: '2026-05-01T00:00:00Z',
      updated_at: '2026-12-09T00:00:00Z',
    },
  ];
}

describe('Single-Ledger Kas & Counterparty Wiring (Fase 2–4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('menjamin saldo Kas Proyek di Halaman Proyek identik dengan Keuangan Bisnis & Ledger dan total Kas Proyek aktif = SUM proyek aktif', () => {
    const accounts = buildBaseAccounts();
    const projectsMeta = [
      { id: 'proj-ghifari', name: 'Kitchen set Ghifari Purnama 2', status: 'active' },
      { id: 'proj-aktif', name: 'Proyek Aktif A', status: 'active' },
      { id: 'proj-selesai', name: 'Proyek Selesai B', status: 'completed' },
    ];

    const bizPos = getBusinessCashPosition({ accounts, projects: projectsMeta });
    const ledgerTotals = computeLedgerTotals(accounts);
    const kasCards = mapKasAccounts(accounts);

    // Total kas proyek aktif = jumlah proyek berstatus active (proj-selesai diisolasi ke archived)
    expect(bizPos.active.kasProyek).toBe(10_742_526 + 8_160_890);
    expect(bizPos.archived.kasProyek).toBe(4_500_000);
    expect(ledgerTotals.totalKasProject).toBe(bizPos.all.kasProyek);

    // Simulasikan Halaman Proyek membaca saldo langsung dari v_project_cash_ledger
    const mappedGhifari = mapPlannerProject({
      project: {
        id: 'proj-ghifari',
        org_id: 'org-test',
        name: 'Kitchen set Ghifari Purnama 2',
        planned_start: '2026-06-01',
        planned_end: '2026-07-01',
        total_received: 26_064_000,
        total_spent: 15_321_474,
      },
      rapItems: [],
      costs: [],
      incomes: [],
      workItems: [],
      ledgerCashSaldo: 10_742_526,
    });

    const ghifariCardInBiz = kasCards.find((k) => k.project_id === 'proj-ghifari');
    expect(mappedGhifari.saldo).toBe(10_742_526);
    expect(ghifariCardInBiz?.saldo).toBe(mappedGhifari.saldo);
  });

  it('tutup kas proyek via RPC bersifat idempoten dan bisa dibalik dengan reopen', async () => {
    rpcMock
      .mockResolvedValueOnce({
        data: { project_id: 'proj-ghifari', transferred_rupiah: 10_742_526, journal_id: 'je-close-1', remaining_project_cash: 0 },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'proyek_sudah_ditutup' },
      })
      .mockResolvedValueOnce({
        data: { project_id: 'proj-ghifari', reversed_journal_id: 'je-close-1', reversal_journal_id: 'je-reopen-1' },
        error: null,
      });

    const closed = await closeProjectCashAtomic({ orgId: 'org-test', projectId: 'proj-ghifari', createdBy: 'user-1' });
    expect(closed.transferredRupiah).toBe(10_742_526);
    expect(closed.journalId).toBe('je-close-1');

    await expect(
      closeProjectCashAtomic({ orgId: 'org-test', projectId: 'proj-ghifari', createdBy: 'user-1' }),
    ).rejects.toThrow(/proyek_sudah_ditutup/);

    const reopened = await reopenProjectCashAtomic({ orgId: 'org-test', projectId: 'proj-ghifari', createdBy: 'user-1' });
    expect(reopened.reversedJournalId).toBe('je-close-1');
    expect(reopened.reversalJournalId).toBe('je-reopen-1');
  });

  it('menolak pembuatan hutang/piutang tanpa partyId (dilarang teks bebas)', async () => {
    await expect(
      createPayable({
        orgId: 'org-test',
        creditorType: 'vendor',
        creditorName: 'Vendor Teks Bebas',
        partyId: '',
        amount: 1_000_000,
      }),
    ).rejects.toThrow(/Subjek\/counterparty wajib dipilih/);

    await expect(
      createReceivable({
        orgId: 'org-test',
        debtorType: 'person',
        debtorName: 'Orang Teks Bebas',
        amount: 500_000,
      }),
    ).rejects.toThrow(/Subjek\/counterparty wajib dipilih/);
  });

  it('hutang: timbul -> bayar sebagian -> lunas -> bayar berlebih ditolak, neraca berubah tiap langkah', async () => {
    const dbRow = {
      id: 'pay-wiring-1',
      org_id: 'org-test',
      creditor_type: 'vendor',
      creditor_name: 'Vendor Baja Utama',
      creditor_project_id: null,
      party_id: 'party-vendor-1',
      category: 'dagang',
      amount: 3_000_000,
      paid_amount: 0,
      due_date: '2026-12-30',
      status: 'open',
      notes: null,
      created_at: '2026-12-09T00:00:00Z',
    };
    const state = { ...dbRow };

    fromMock.mockImplementation((table: string) => {
      if (table === 'planner_payables') {
        return {
          insert: () => ({ select: () => ({ single: vi.fn().mockResolvedValue({ data: state, error: null }) }) }),
          select: () => ({ eq: () => ({ single: vi.fn().mockResolvedValue({ data: state, error: null }) }) }),
          update: (patch: { paid_amount: number; status: string }) => {
            state.paid_amount = patch.paid_amount;
            state.status = patch.status;
            return { eq: () => ({ select: () => ({ single: vi.fn().mockResolvedValue({ data: { ...state }, error: null }) }) }) };
          },
        };
      }
      if (table === 'planner_payable_payments') {
        return {
          insert: () => ({ select: () => ({ single: vi.fn().mockResolvedValue({ data: { id: `pm-${Date.now()}` }, error: null }) }) }),
          update: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }),
        };
      }
      return {};
    });

    findSystemAccountMock.mockImplementation(async (_orgId: string, type: string) => ({ id: `acc-${type}` }));
    postJournalEntryMock.mockResolvedValue({ id: 'je-ok' });

    const created = await createPayable({
      orgId: 'org-test',
      creditorType: 'vendor',
      creditorName: 'Vendor Baja Utama',
      partyId: 'party-vendor-1',
      partyKind: 'vendor',
      amount: 3_000_000,
      dueDate: '2026-12-30',
    });
    expect(created.status).toBe('open');
    expect(postJournalEntryMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        referenceType: 'payable_accrual',
        lines: [
          { accountId: 'acc-beban_opex', debit: 3_000_000, credit: 0 },
          { accountId: 'acc-hutang_dagang', debit: 0, credit: 3_000_000, partyId: 'party-vendor-1' },
        ],
      }),
    );

    const partial = await recordPayablePayment({
      orgId: 'org-test',
      payableId: 'pay-wiring-1',
      amount: 1_000_000,
      kasAccountId: 'acc-kas-bisnis',
    });
    expect(partial.paid_amount).toBe(1_000_000);
    expect(partial.status).toBe('partial');

    await expect(
      recordPayablePayment({
        orgId: 'org-test',
        payableId: 'pay-wiring-1',
        amount: 2_500_000,
        kasAccountId: 'acc-kas-bisnis',
      }),
    ).rejects.toThrow(/Pembayaran melebihi sisa hutang/);

    const full = await recordPayablePayment({
      orgId: 'org-test',
      payableId: 'pay-wiring-1',
      amount: 2_000_000,
      kasAccountId: 'acc-kas-bisnis',
    });
    expect(full.paid_amount).toBe(3_000_000);
    expect(full.status).toBe('paid');
    expect(postJournalEntryMock).toHaveBeenCalledTimes(3);
  });

  it('piutang: timbul (tanpa akun laba legacy) -> bayar sebagian -> lunas -> bayar berlebih ditolak', async () => {
    const state = {
      id: 'rec-wiring-1',
      org_id: 'org-test',
      debtor_type: 'person',
      debtor_name: 'Karyawan Lapangan',
      debtor_project_id: null,
      party_id: 'party-emp-1',
      amount: 1_500_000,
      paid_amount: 0,
      due_date: '2026-12-31',
      status: 'open',
      notes: null,
      created_at: '2026-12-09T00:00:00Z',
    };

    fromMock.mockImplementation((table: string) => {
      if (table === 'planner_receivables') {
        return {
          insert: () => ({ select: () => ({ single: vi.fn().mockResolvedValue({ data: state, error: null }) }) }),
          select: () => ({ eq: () => ({ single: vi.fn().mockResolvedValue({ data: state, error: null }) }) }),
          update: (patch: { paid_amount: number; status: string }) => {
            state.paid_amount = patch.paid_amount;
            state.status = patch.status;
            return { eq: () => ({ select: () => ({ single: vi.fn().mockResolvedValue({ data: { ...state }, error: null }) }) }) };
          },
        };
      }
      if (table === 'planner_receivable_payments') {
        return {
          insert: () => ({ select: () => ({ single: vi.fn().mockResolvedValue({ data: { id: `rm-${Date.now()}` }, error: null }) }) }),
          update: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }),
        };
      }
      return {};
    });

    findSystemAccountMock.mockImplementation(async (_orgId: string, type: string) => {
      if (type === 'laba') throw new Error('Legacy laba account MUST NOT be queried!');
      return { id: `acc-${type}` };
    });
    postJournalEntryMock.mockResolvedValue({ id: 'je-rec-ok' });

    await createReceivable({
      orgId: 'org-test',
      debtorType: 'person',
      debtorName: 'Karyawan Lapangan',
      partyId: 'party-emp-1',
      partyKind: 'karyawan',
      amount: 1_500_000,
      dueDate: '2026-12-31',
    });

    // Karyawan kasbon: Dr Piutang / Cr Kas (never legacy laba!)
    expect(postJournalEntryMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        referenceType: 'receivable_accrual',
        lines: [
          { accountId: 'acc-piutang', debit: 1_500_000, credit: 0, partyId: 'party-emp-1' },
          { accountId: 'acc-kas', debit: 0, credit: 1_500_000 },
        ],
      }),
    );

    const partial = await recordReceivablePayment({
      orgId: 'org-test',
      receivableId: 'rec-wiring-1',
      amount: 500_000,
      kasAccountId: 'acc-kas-bisnis',
    });
    expect(partial.status).toBe('partial');

    await expect(
      recordReceivablePayment({
        orgId: 'org-test',
        receivableId: 'rec-wiring-1',
        amount: 1_100_000,
        kasAccountId: 'acc-kas-bisnis',
      }),
    ).rejects.toThrow(/Pembayaran melebihi sisa piutang/);

    const full = await recordReceivablePayment({
      orgId: 'org-test',
      receivableId: 'rec-wiring-1',
      amount: 1_000_000,
      kasAccountId: 'acc-kas-bisnis',
    });
    expect(full.status).toBe('paid');
  });
});
