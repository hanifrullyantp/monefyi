import { describe, it, expect } from 'vitest';
import type { FinanceAccount } from '../../../../types/financeV2';
import {
  computeLedgerTotals, mapKasAccounts, mapJournalsToCashFlows, mapPayables, mapReceivables,
  mapOpexToPosBiaya, parsePosBiayaId, mapDividends, computeMonthlyTrend, buildNotifications,
  mapPrepaid, type RawJournalEntry,
} from '../dbAdapter';
import { categoryForJournal, counterAccountForCategory, categoryIdFromLabel, isReversibleReference } from '../categories';

const acc = (id: string, type: FinanceAccount['type'], category: FinanceAccount['category'], bal: number, projectId: string | null = null): FinanceAccount => ({
  id, org_id: 'org', type, category, name: id, project_id: projectId, parent_id: null, is_system: true,
  is_active: true, current_balance: bal, metadata: {}, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
});

// Neraca seimbang: Aset 1.150 = Kewajiban 300 + Modal 500 + Laba ditahan 100 + Laba berjalan 250
const ACCOUNTS: FinanceAccount[] = [
  acc('kas-bisnis', 'kas', 'aktiva', 600),
  acc('kas-proj', 'kas', 'aktiva', 200, 'p1'),
  acc('piutang', 'piutang', 'aktiva', 150),
  acc('stok', 'stok', 'aktiva', 100),
  acc('aset', 'aset_tetap', 'aktiva', 100),
  acc('hd', 'hutang_dagang', 'pasiva', 200),
  acc('hp', 'hutang_pajak', 'pasiva', 50),
  acc('hl', 'hutang_lain', 'pasiva', 50),
  acc('modal', 'modal_disetor', 'pasiva', 500),
  acc('ld', 'laba_ditahan', 'pasiva', 100),
  acc('pend', 'pendapatan_proyek', 'pendapatan', 1000),
  acc('hppm', 'hpp_material', 'beban', 600),
  acc('opex', 'beban_opex', 'beban', 150),
];

describe('BizFinance dbAdapter — ledger totals (single-source F1)', () => {
  it('mengambil total neraca dari saldo buku besar tanpa angka plug', () => {
    const t = computeLedgerTotals(ACCOUNTS);
    expect(t.totalKasBisnis).toBe(600);
    expect(t.totalKasProject).toBe(200);
    expect(t.totalPiutang).toBe(150);
    expect(t.totalHutangDagang).toBe(200);
    expect(t.totalHutangPajak).toBe(50);
    expect(t.totalHutangLainnya).toBe(50);
    expect(t.totalModalInvestor).toBe(500);
    expect(t.totalLabaDitahan).toBe(100);
    expect(t.labaBerjalan).toBe(250);
    expect(t.totalAktiva).toBe(1150);
    expect(t.totalPasiva).toBe(1150);
    expect(t.isBalanced).toBe(true);
  });

  it('menandai neraca tidak seimbang bila buku besar drift (tidak disembunyikan)', () => {
    const drift = ACCOUNTS.map(a => (a.id === 'stok' ? { ...a, current_balance: 175 } : a));
    const t = computeLedgerTotals(drift);
    expect(t.isBalanced).toBe(false);
    expect(t.selisih).toBe(75);
  });

  it('memasukkan akun laba legacy ke laba berjalan', () => {
    const t = computeLedgerTotals([...ACCOUNTS, acc('legacy', 'laba', 'pasiva', 40), acc('kas2', 'kas', 'aktiva', 40)]);
    expect(t.labaBerjalan).toBe(290);
    expect(t.isBalanced).toBe(true);
  });

  it('menerima akun akumulasi penyusutan yang tersimpan sebagai pasiva', () => {
    const t = computeLedgerTotals([
      ...ACCOUNTS,
      acc('akumulasi-penyusutan', 'akumulasi_penyusutan', 'pasiva', 25),
    ]);

    expect(t.totalProperti).toBe(125);
    expect(t.totalPasiva).toBe(1175);
  });

  it('memetakan kas bisnis vs kas project', () => {
    const kas = mapKasAccounts(ACCOUNTS);
    expect(kas.map(k => [k.id, k.jenis])).toEqual([['kas-bisnis', 'bisnis'], ['kas-proj', 'project']]);
    expect(kas[1].project_id).toBe('p1');
  });
});

describe('BizFinance dbAdapter — jurnal → mutasi kas', () => {
  const entries: RawJournalEntry[] = [
    {
      id: 'j1', entry_date: '2026-12-02', description: 'Termin 1', reference_type: 'project_income', reference_id: 'inc1',
      lines: [
        { id: 'l1', account_id: 'kas-proj', debit: 500, credit: 0, project_id: 'p1' },
        { id: 'l2', account_id: 'pend', debit: 0, credit: 500, project_id: 'p1' },
      ],
    },
    {
      id: 'j2', entry_date: '2026-12-03', description: 'Transfer modal kerja', reference_type: 'transfer',
      lines: [
        { id: 'l3', account_id: 'kas-proj', debit: 100, credit: 0 },
        { id: 'l4', account_id: 'kas-bisnis', debit: 0, credit: 100 },
      ],
    },
    {
      id: 'j3', entry_date: '2026-12-04', description: 'Listrik', reference_type: 'manual',
      lines: [
        { id: 'l5', account_id: 'opex', debit: 75, credit: 0 },
        { id: 'l6', account_id: 'kas-bisnis', debit: 0, credit: 75 },
      ],
    },
    {
      id: 'j4', entry_date: '2026-12-05', description: 'Pembalik listrik', reference_type: 'reversal', reference_id: 'j3',
      lines: [
        { id: 'l7', account_id: 'kas-bisnis', debit: 75, credit: 0 },
        { id: 'l8', account_id: 'opex', debit: 0, credit: 75 },
      ],
    },
  ];

  it('menghasilkan satu baris per baris kas dengan kategori & arah benar', () => {
    const { kasTransaksi, transactions } = mapJournalsToCashFlows(entries, ACCOUNTS);
    expect(kasTransaksi).toHaveLength(5);
    const termin = transactions.find(t => t.id === 'l1')!;
    expect(termin.kategori_id).toBe('cat-1');
    expect(termin.jumlah_masuk).toBe(500);
    expect(termin.project_id).toBe('p1');
    expect(termin.reversible).toBe(false);

    const trfOut = transactions.find(t => t.id === 'l4')!;
    expect(trfOut.jenis).toBe('transfer');
    expect(trfOut.jumlah_keluar).toBe(100);
    expect(kasTransaksi.find(k => k.id === 'l4')!.jenis).toBe('keluar');
  });

  it('menandai jurnal yang sudah dibalik sebagai batal & tidak bisa dibalik lagi', () => {
    const { transactions } = mapJournalsToCashFlows(entries, ACCOUNTS);
    const listrik = transactions.find(t => t.id === 'l6')!;
    expect(listrik.status).toBe('batal');
    expect(listrik.reversible).toBe(false);
    const pembalik = transactions.find(t => t.id === 'l7')!;
    expect(pembalik.reversible).toBe(false);
  });

  it('tren bulanan = laba rugi akrual, transfer tidak dihitung arus kas', () => {
    const trend = computeMonthlyTrend(entries, ACCOUNTS, ['2026-11', '2026-12']);
    expect(trend[0]).toMatchObject({ omzet: 0, profit: 0 });
    expect(trend[1]).toMatchObject({ omzet: 500, hpp: 0, opex: 0, profit: 500, kasMasuk: 575, kasKeluar: 75 });
  });
});

describe('BizFinance dbAdapter — operasional', () => {
  it('memisahkan hutang dagang/pajak/lain & menghitung sisa', () => {
    const base = { org_id: 'o', creditor_type: 'company', creditor_project_id: null, notes: null, created_at: '2026-12-01T00:00:00Z' };
    const r = mapPayables([
      { ...base, id: 'a', creditor_name: 'Toko Besi', category: 'dagang', amount: 1000, paid_amount: 400, due_date: '2026-12-20', status: 'partial' },
      { ...base, id: 'b', creditor_name: 'PPh 4(2)', category: 'pajak', amount: 300, paid_amount: 0, due_date: '2026-12-15', status: 'open' },
      { ...base, id: 'c', creditor_name: 'Bank', category: 'lain', amount: 5000, paid_amount: 5000, due_date: null, status: 'paid' },
    ]);
    expect(r.hutangDagang[0]).toMatchObject({ jumlah: 600, status: 'belum_lunas' });
    expect(r.hutangPajak[0]).toMatchObject({ jumlah: 300, status: 'belum_bayar', periode: '2026-12' });
    expect(r.hutangLainnya[0]).toMatchObject({ sisa_hutang: 0, status: 'lunas' });
  });

  it('piutang menampilkan sisa tagihan', () => {
    const [p] = mapReceivables([{ id: 'r', org_id: 'o', debtor_type: 'person', debtor_name: 'Pak Budi', debtor_project_id: null, amount: 900, paid_amount: 300, due_date: '2026-12-31', status: 'partial', notes: null, created_at: '2026-12-01T00:00:00Z' }]);
    expect(p).toMatchObject({ jumlah: 600, jenis: 'orang', status: 'belum_lunas' });
  });

  it('pos biaya per bulan dari kategori + anggaran + realisasi; id dapat diurai', () => {
    const pos = mapOpexToPosBiaya(
      [{ id: 'c1', org_id: 'o', name: 'Listrik', is_active: true, created_at: '' }],
      [{ id: 'b1', org_id: 'o', category_id: 'c1', period_month: 12, period_year: 2026, planned_amount: 1000, notes: null }],
      [{ id: 'x', org_id: 'o', category_id: 'c1', paid_date: '2026-12-05', amount: 400, source_account_id: 'kas-bisnis', notes: null, created_at: '' }],
      ['2026-11', '2026-12'],
    );
    expect(pos).toHaveLength(1);
    expect(pos[0]).toMatchObject({ nama: 'Listrik', anggaran: 1000, realisasi: 400, bulan: '2026-12' });
    expect(parsePosBiayaId(pos[0].id)).toEqual({ categoryId: 'c1', bulan: '2026-12' });
  });

  it('estimasi dividen hanya untuk investor bagi hasil yang belum dibayar periode ini', () => {
    const investors = [
      { id: 'i1', nama_investor: 'A', jenis_investasi: 'bagi_hasil' as const, jumlah_investasi: 0, persentase_bagi_hasil: 10, tanggal_masuk: '', status_aktif: true, catatan: '' },
      { id: 'i2', nama_investor: 'B', jenis_investasi: 'bagi_hasil' as const, jumlah_investasi: 0, persentase_bagi_hasil: 20, tanggal_masuk: '', status_aktif: true, catatan: '' },
    ];
    const d = mapDividends(investors, [
      { id: 't', investor_id: 'i2', type: 'dividend', amount: 50, trans_date: '2026-12-01', project_id: null, notes: null, created_at: '' },
    ], 1000, '2026-12');
    expect(d.filter(x => x.status === 'menunggu').map(x => [x.investor_id, x.jumlah_estimasi])).toEqual([['i1', 100]]);
    expect(d.filter(x => x.status === 'dibayar')).toHaveLength(1);
  });

  it('pra bayar menghitung total hari inklusif', () => {
    const [p] = mapPrepaid([{ id: 'p', org_id: 'o', name: 'Sewa', total_amount: 3100, start_date: '2026-12-01', end_date: '2026-12-31', remaining_value: 3100, account_id: null, notes: null, last_amortized_date: null, created_at: '' }]);
    expect(p.total_hari).toBe(31);
    expect(p.nilai_per_hari).toBe(100);
  });

  it('notifikasi terkelompok memunculkan neraca tidak seimbang, kas negatif, & meringkas 56 piutang terlambat menjadi 1 entri', () => {
    const ledger = { ...computeLedgerTotals(ACCOUNTS), isBalanced: false, selisih: 10 };
    const overdueList = Array.from({ length: 56 }, (_, idx) => ({
      id: `p-${idx}`,
      nama_peminjam: idx === 0 ? 'HANIF' : `Klien ${idx}`,
      jenis: 'orang' as const,
      jumlah: 100000,
      tanggal_pinjam: '2026-01-01',
      tanggal_jatuh_tempo: '2026-06-01',
      status: 'belum_lunas' as const,
      catatan: '',
    }));
    const n = buildNotifications({
      piutang: overdueList, hutangDagang: [], hutangPajak: [], stok: [], posBiaya: [],
      kas: [{ id: 'k', nama_akun: 'Kas X', jenis: 'bisnis', saldo: -5, mata_uang: 'IDR', is_active: true, created_at: '' }],
      ledger, today: '2026-12-08', readIds: new Set(['bizfin:kas-negatif']),
    });
    expect(n.map(x => x.id)).toEqual([
      'bizfin:ledger-unbalanced',
      'bizfin:piutang-overdue',
      'bizfin:kas-negatif',
    ]);
    expect(n.find(x => x.id === 'bizfin:piutang-overdue')!.title).toContain('56 Piutang');
    expect(n.find(x => x.id === 'bizfin:kas-negatif')!.dibaca).toBe(true);
  });
});

describe('BizFinance categories — pemetaan dua arah ke COA F1', () => {
  it('arah tulis', () => {
    expect(counterAccountForCategory('cat-1', 'masuk')).toMatchObject({ type: 'pendapatan_proyek', projectIncome: true });
    expect(counterAccountForCategory('cat-3', 'keluar')).toMatchObject({ type: 'hpp_material', projectCost: 'material' });
    expect(counterAccountForCategory('cat-6', 'keluar').type).toBe('beban_opex');
    expect(counterAccountForCategory('cat-10', 'masuk').type).toBe('modal_disetor');
    expect(counterAccountForCategory('cat-16', 'keluar')).toMatchObject({ type: 'beban_opex', needsReview: true });
  });

  it('arah baca', () => {
    expect(categoryForJournal('transfer', [])).toBe('cat-9');
    expect(categoryForJournal('manual', ['hpp_labor'])).toBe('cat-4');
    expect(categoryForJournal('payable_payment', ['hutang_dagang'])).toBe('cat-12');
    expect(categoryForJournal('manual', ['modal_disetor'])).toBe('cat-10');
  });

  it('label bebas & reversibility', () => {
    expect(categoryIdFromLabel('Bayar listrik kantor', 'keluar')).toBe('cat-6');
    expect(categoryIdFromLabel('Termin 2 proyek', 'masuk')).toBe('cat-1');
    expect(isReversibleReference('manual')).toBe(true);
    expect(isReversibleReference('project_income')).toBe(false);
  });
});

