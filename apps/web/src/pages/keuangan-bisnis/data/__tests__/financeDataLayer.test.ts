import { beforeEach, describe, expect, it, vi } from 'vitest';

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

import { ensureChartOfAccounts } from '../../../../services/financeV2/accountService';
import {
  emptyBizFinanceData,
  FinanceLoadError,
  isFinanceDataEmpty,
} from '../repository';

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

const CORE_ROWS = [
  { type: 'kas' },
  { type: 'piutang' },
  { type: 'hutang_dagang' },
  { type: 'pendapatan_proyek' },
  { type: 'hpp_uncategorized' },
  { type: 'laba' },
];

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
});
