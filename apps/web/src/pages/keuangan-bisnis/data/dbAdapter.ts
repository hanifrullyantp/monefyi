/**
 * Adapter murni (tanpa I/O) dari skema database Froyek (F1 COA + tabel planner_*)
 * ke tipe domain modul Keuangan Bisnis (BizFinance ERP).
 *
 * Prinsip:
 * - Nilai neraca (total*) diambil dari saldo buku besar `planner_finance_accounts`
 *   (single-source ledger K1), BUKAN dari penjumlahan tabel operasional, sehingga
 *   identitas Aset = Kewajiban + Modal dijamin oleh double-entry, bukan oleh "plug".
 * - Daftar rinci (piutang, stok, aset, dsb.) diambil dari tabel operasional.
 */
import type {
  FinanceAccount, Receivable, Payable, InventoryItem, FixedAsset, PrepaidItem,
  Investor as DbInvestor, InvestorTransaction, OpexCategory, OpexBudget, OpexRealization,
  AccountType, JournalReferenceType,
} from '../../../types/financeV2';
import type { Project as DbProject } from '../../../store/appStore';
import type {
  KasAkun, KasTransaksi, Piutang, StokBahan, Properti, PraBayar, HutangDagang, HutangPajak,
  HutangLainnya, Investor, LabaDitahan, PosBiaya, Project, Notifikasi, Dividen, Transaction,
} from '../types';
import { getBusinessCashPosition } from '@domain/cashPosition';
import { categoryById, categoryForJournal, isReversibleReference } from './categories';

export const toRp = (v: number | null | undefined): number => Math.round(Number(v) || 0);

// ───────────────────────── LEDGER TOTALS ─────────────────────────

export interface LedgerTotals {
  totalKasBisnis: number;
  totalKasProject: number;
  totalPiutang: number;
  totalStok: number;
  totalProperti: number;
  totalPraBayar: number;
  totalHutangDagang: number;
  totalHutangPajak: number;
  totalHutangLainnya: number;
  totalModalInvestor: number;
  totalLabaDitahan: number;
  /** Laba periode berjalan dari buku besar (pendapatan − beban + akun laba legacy). */
  labaBerjalan: number;
  totalPendapatan: number;
  totalBeban: number;
  totalAktiva: number;
  totalPasiva: number;
  selisih: number;
  isBalanced: boolean;
}

const AKTIVA_BUCKET: Partial<Record<AccountType, keyof LedgerTotals>> = {
  piutang: 'totalPiutang',
  piutang_retensi: 'totalPiutang',
  stok: 'totalStok',
  aset_tetap: 'totalProperti',
  akumulasi_penyusutan: 'totalProperti',
  prabayar: 'totalPraBayar',
};

const PASIVA_BUCKET: Partial<Record<AccountType, keyof LedgerTotals>> = {
  akumulasi_penyusutan: 'totalProperti',
  hutang_dagang: 'totalHutangDagang',
  hutang_pajak: 'totalHutangPajak',
  hutang_gaji: 'totalHutangLainnya',
  hutang_lain: 'totalHutangLainnya',
  uang_muka_klien: 'totalHutangLainnya',
  modal_disetor: 'totalModalInvestor',
  dividen: 'totalModalInvestor',
  laba_ditahan: 'totalLabaDitahan',
};

export function computeLedgerTotals(accounts: FinanceAccount[]): LedgerTotals {
  const t: LedgerTotals = {
    totalKasBisnis: 0, totalKasProject: 0, totalPiutang: 0, totalStok: 0, totalProperti: 0,
    totalPraBayar: 0, totalHutangDagang: 0, totalHutangPajak: 0, totalHutangLainnya: 0,
    totalModalInvestor: 0, totalLabaDitahan: 0, labaBerjalan: 0, totalPendapatan: 0,
    totalBeban: 0, totalAktiva: 0, totalPasiva: 0, selisih: 0, isBalanced: true,
  };
  let legacyLaba = 0;
  const cashPos = getBusinessCashPosition({ accounts });
  t.totalKasBisnis = cashPos.all.kasBisnis;
  t.totalKasProject = cashPos.all.kasProyek;

  for (const a of accounts) {
    const bal = toRp(a.current_balance);
    if (a.category === 'aktiva') {
      t.totalAktiva += bal;
      if (a.type !== 'kas') {
        const key = AKTIVA_BUCKET[a.type] ?? 'totalProperti';
        (t[key] as number) += bal;
      }
    } else if (a.category === 'pasiva') {
      if (a.type === 'laba') { legacyLaba += bal; continue; }
      t.totalPasiva += bal;
      const key = PASIVA_BUCKET[a.type];
      if (!key) throw new Error(`Tipe akun pasiva tidak dikenal: ${a.type} (${a.name || a.id})`);
      (t[key] as number) += bal;
    } else if (a.category === 'pendapatan') {
      t.totalPendapatan += bal;
    } else if (a.category === 'beban') {
      t.totalBeban += bal;
    }
  }
  t.labaBerjalan = toRp(legacyLaba + t.totalPendapatan - t.totalBeban);
  t.totalPasiva = toRp(t.totalPasiva + t.labaBerjalan);
  t.totalAktiva = toRp(t.totalAktiva);
  t.selisih = toRp(t.totalAktiva - t.totalPasiva);
  t.isBalanced = Math.abs(t.selisih) <= 1;
  return t;
}

/**
 * Hitung Neraca as-of akhir bulan `ym` (`YYYY-MM`) dari replay jurnal,
 * memecah `labaBerjalan` (khusus bulan `ym`) dan `totalLabaDitahan` (akumulasi sebelum `ym`).
 */
export function computeLedgerTotalsForMonth(
  accounts: FinanceAccount[],
  journals: RawJournalEntry[],
  ym: string,
): LedgerTotals {
  const byAcc = new Map<string, number>();
  let monthPendapatan = 0;
  let monthBeban = 0;
  let priorPendapatan = 0;
  let priorBeban = 0;
  let priorLegacyLaba = 0;
  const accMap = new Map(accounts.map(a => [a.id, a]));

  for (const j of journals) {
    const d = (j.entry_date || '').slice(0, 10);
    const jYm = d.slice(0, 7);
    if (jYm > ym) continue;
    const isThisMonth = jYm === ym;
    for (const l of j.lines || []) {
      const a = accMap.get(l.account_id);
      if (!a) continue;
      const dr = toRp(l.debit);
      const cr = toRp(l.credit);
      const normalCredit = a.category === 'pasiva' || a.category === 'pendapatan';
      const delta = normalCredit ? cr - dr : dr - cr;
      byAcc.set(a.id, toRp((byAcc.get(a.id) ?? 0) + delta));
      if (a.category === 'pendapatan') {
        if (isThisMonth) monthPendapatan += delta; else priorPendapatan += delta;
      } else if (a.category === 'beban') {
        if (isThisMonth) monthBeban += delta; else priorBeban += delta;
      } else if (a.type === 'laba') {
        priorLegacyLaba += delta;
      }
    }
  }

  const syntheticAccounts: FinanceAccount[] = accounts.map(a => ({
    ...a,
    current_balance: byAcc.get(a.id) ?? 0,
  }));
  const base = computeLedgerTotals(syntheticAccounts);
  const labaBulanIni = toRp(monthPendapatan - monthBeban);
  const labaDitahanPrior = toRp(base.totalLabaDitahan + priorLegacyLaba + priorPendapatan - priorBeban);
  return {
    ...base,
    totalPendapatan: toRp(monthPendapatan),
    totalBeban: toRp(monthBeban),
    labaBerjalan: labaBulanIni,
    totalLabaDitahan: labaDitahanPrior,
  };
}

// ───────────────────────── KAS ─────────────────────────

export function mapKasAccounts(accounts: FinanceAccount[]): KasAkun[] {
  return accounts
    .filter(a => a.type === 'kas')
    .map(a => ({
      id: a.id,
      nama_akun: a.name,
      jenis: a.project_id ? 'project' as const : 'bisnis' as const,
      project_id: a.project_id ?? undefined,
      saldo: toRp(a.current_balance),
      mata_uang: 'IDR',
      is_active: a.is_active,
      created_at: (a.created_at || '').slice(0, 10),
    }))
    .sort((x, y) => (x.jenis === y.jenis ? y.saldo - x.saldo : x.jenis === 'bisnis' ? -1 : 1));
}

// ───────────────────────── JURNAL → MUTASI ─────────────────────────

export interface RawJournalLine {
  id: string;
  account_id: string;
  debit: number;
  credit: number;
  notes?: string | null;
  project_id?: string | null;
}

export interface RawJournalEntry {
  id: string;
  entry_date: string;
  description: string | null;
  reference_type: JournalReferenceType | null;
  reference_id?: string | null;
  created_at?: string;
  lines: RawJournalLine[];
}

export function mapJournalsToCashFlows(
  entries: RawJournalEntry[],
  accounts: FinanceAccount[],
): { kasTransaksi: KasTransaksi[]; transactions: Transaction[] } {
  const byId = new Map(accounts.map(a => [a.id, a]));
  const reversedIds = new Set(
    entries.filter(e => e.reference_type === 'reversal' && e.reference_id).map(e => e.reference_id as string),
  );
  const kasTransaksi: KasTransaksi[] = [];
  const transactions: Transaction[] = [];

  for (const e of entries) {
    const lines = e.lines || [];
    const kasLines = lines.filter(l => byId.get(l.account_id)?.type === 'kas');
    if (kasLines.length === 0) continue;
    const counterTypes = lines
      .filter(l => byId.get(l.account_id)?.type !== 'kas')
      .map(l => byId.get(l.account_id)?.type)
      .filter((t): t is AccountType => Boolean(t));
    const isTransfer = counterTypes.length === 0;
    const catId = categoryForJournal(e.reference_type, counterTypes);
    const catName = categoryById(catId)?.nama ?? 'Lainnya';
    const projectId = lines.find(l => l.project_id)?.project_id ?? undefined;
    const isReversed = reversedIds.has(e.id);

    for (const l of kasLines) {
      const net = toRp(l.debit) - toRp(l.credit);
      if (net === 0) continue;
      const jenis = net > 0 ? 'masuk' as const : 'keluar' as const;
      const deskripsi = e.description || l.notes || catName;
      kasTransaksi.push({
        id: l.id,
        kas_id: l.account_id,
        jenis,
        jumlah: Math.abs(net),
        kategori: isTransfer ? `Transfer ${jenis === 'masuk' ? 'masuk' : 'keluar'}` : catName,
        deskripsi,
        tanggal: e.entry_date,
        referensi_id: e.id,
        referensi_tipe: e.reference_type ?? 'manual',
      });
      transactions.push({
        id: l.id,
        tanggal: e.entry_date,
        keterangan: deskripsi,
        kategori_id: catId,
        akun_kas_id: l.account_id,
        project_id: projectId,
        jumlah_masuk: jenis === 'masuk' ? Math.abs(net) : 0,
        jumlah_keluar: jenis === 'keluar' ? Math.abs(net) : 0,
        jenis: isTransfer ? 'transfer' : jenis,
        no_referensi: e.id.slice(0, 8).toUpperCase(),
        status: isReversed ? 'batal' : 'aktif',
        created_by: 'Buku Besar',
        updated_at: e.created_at,
        journal_id: e.id,
        reference_type: e.reference_type,
        reversible: !isReversed && e.reference_type !== 'reversal' && isReversibleReference(e.reference_type),
      });
    }
  }
  const byDate = (a: { tanggal: string }, b: { tanggal: string }) => b.tanggal.localeCompare(a.tanggal);
  kasTransaksi.sort(byDate);
  transactions.sort(byDate);
  return { kasTransaksi, transactions };
}

// ───────────────────────── TREN BULANAN (LABA RUGI) ─────────────────────────

export interface MonthlyTrendPoint {
  /** YYYY-MM */
  periode: string;
  /** Label pendek (Jan, Feb, …) untuk grafik. */
  bulan: string;
  omzet: number;
  hpp: number;
  opex: number;
  profit: number;
  kasMasuk: number;
  kasKeluar: number;
}

const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/**
 * Laba rugi bulanan dari baris jurnal (akrual): pendapatan = kredit − debit akun
 * kategori `pendapatan`; HPP & opex = debit − kredit akun kategori `beban`.
 * Jurnal `period_close` diabaikan agar penutupan bulan tidak menihilkan tren.
 */
export function computeMonthlyTrend(
  entries: RawJournalEntry[],
  accounts: FinanceAccount[],
  months: string[],
): MonthlyTrendPoint[] {
  const byId = new Map(accounts.map(a => [a.id, a]));
  const map = new Map<string, MonthlyTrendPoint>(months.map(m => [m, {
    periode: m, bulan: BULAN_PENDEK[Number(m.slice(5, 7)) - 1] ?? m,
    omzet: 0, hpp: 0, opex: 0, profit: 0, kasMasuk: 0, kasKeluar: 0,
  }]));
  for (const e of entries) {
    if (e.reference_type === 'period_close') continue;
    const p = map.get((e.entry_date || '').slice(0, 7));
    if (!p) continue;
    const lines = e.lines || [];
    const isTransfer = lines.every(l => byId.get(l.account_id)?.type === 'kas');
    for (const l of lines) {
      const acc = byId.get(l.account_id);
      if (!acc) continue;
      const debit = toRp(l.debit);
      const credit = toRp(l.credit);
      if (acc.category === 'pendapatan') p.omzet += credit - debit;
      else if (acc.category === 'beban') {
        if (acc.type.startsWith('hpp_')) p.hpp += debit - credit; else p.opex += debit - credit;
      } else if (acc.type === 'kas' && !isTransfer) {
        p.kasMasuk += debit;
        p.kasKeluar += credit;
      }
    }
  }
  return months.map(m => {
    const p = map.get(m)!;
    return { ...p, profit: toRp(p.omzet - p.hpp - p.opex) };
  });
}

// ───────────────────────── PIUTANG & HUTANG ─────────────────────────

export function mapReceivables(rows: Receivable[]): Piutang[] {
  return rows.map(r => ({
    id: r.id,
    party_id: r.party_id ?? undefined,
    nama_peminjam: r.debtor_name,
    jenis: r.debtor_type === 'person' ? 'orang' : r.debtor_type === 'project' ? 'project' : 'instansi',
    project_id: r.debtor_project_id ?? undefined,
    pokok: toRp(r.amount),
    dibayar: toRp(r.paid_amount),
    jumlah: Math.max(0, toRp(r.amount) - toRp(r.paid_amount)),
    tanggal_pinjam: (r.created_at || '').slice(0, 10),
    tanggal_jatuh_tempo: r.due_date || (r.created_at || '').slice(0, 10),
    status: r.status === 'paid' ? 'lunas' : 'belum_lunas',
    catatan: r.notes || '',
  }));
}

export function mapPayables(rows: Payable[]): {
  hutangDagang: HutangDagang[]; hutangPajak: HutangPajak[]; hutangLainnya: HutangLainnya[];
} {
  const hutangDagang: HutangDagang[] = [];
  const hutangPajak: HutangPajak[] = [];
  const hutangLainnya: HutangLainnya[] = [];
  for (const p of rows) {
    const sisa = Math.max(0, toRp(p.amount) - toRp(p.paid_amount));
    const created = (p.created_at || '').slice(0, 10);
    if (p.category === 'pajak') {
      hutangPajak.push({
        id: p.id,
        party_id: p.party_id ?? undefined,
        jenis_pajak: p.creditor_name,
        periode: (p.due_date || created).slice(0, 7),
        pokok: toRp(p.amount),
        dibayar: toRp(p.paid_amount),
        jumlah: sisa,
        status: p.status === 'paid' ? 'sudah_bayar' : 'belum_bayar',
      });
    } else if (p.category === 'lain') {
      hutangLainnya.push({
        id: p.id,
        party_id: p.party_id ?? undefined,
        nama_pemberi_pinjaman: p.creditor_name,
        jumlah: toRp(p.amount),
        dibayar: toRp(p.paid_amount),
        bunga: 0,
        cicilan_per_bulan: 0,
        sisa_hutang: sisa,
        tanggal_pinjam: created,
        jatuh_tempo: p.due_date || created,
        status: p.status === 'paid' ? 'lunas' : 'aktif',
      });
    } else {
      hutangDagang.push({
        id: p.id,
        party_id: p.party_id ?? undefined,
        project_id: p.creditor_project_id ?? undefined,
        nama_kreditur: p.creditor_name,
        pokok: toRp(p.amount),
        dibayar: toRp(p.paid_amount),
        jumlah: sisa,
        tanggal_hutang: created,
        jatuh_tempo: p.due_date || created,
        status: p.status === 'paid' ? 'lunas' : 'belum_lunas',
        catatan: p.notes || '',
      });
    }
  }
  return { hutangDagang, hutangPajak, hutangLainnya };
}

// ───────────────────────── ASET ─────────────────────────

export function mapInventory(rows: InventoryItem[]): StokBahan[] {
  return rows.map(i => ({
    id: i.id,
    nama_bahan: i.name,
    satuan: i.unit,
    jumlah: Number(i.qty) || 0,
    harga_satuan: toRp(i.unit_cost),
    total_nilai: toRp(i.total_value || (Number(i.qty) || 0) * (Number(i.unit_cost) || 0)),
    tanggal_update: (i.updated_at || '').slice(0, 10),
    stok_minimum: Number(i.min_stock) || 0,
    catatan: i.location || '',
  }));
}

export function mapFixedAssets(rows: FixedAsset[]): Properti[] {
  return rows.map(a => {
    const life = a.useful_life_months || 0;
    const perBulan = a.depreciation_method === 'straight' && life > 0 ? toRp(a.purchase_value / life) : 0;
    return {
      id: a.id,
      nama_aset: a.name,
      kategori: a.category || 'Peralatan',
      nilai_beli: toRp(a.purchase_value),
      nilai_sekarang: toRp(a.current_value),
      tanggal_beli: a.purchase_date || (a.created_at || '').slice(0, 10),
      umur_pakai_bulan: life,
      penyusutan_per_bulan: perBulan,
      kondisi: 'Baik' as const,
      foto: a.photo_url ?? undefined,
      catatan: a.notes || '',
    };
  });
}

const DAY = 86_400_000;

export function mapPrepaid(rows: PrepaidItem[]): PraBayar[] {
  return rows.map(p => {
    const totalHari = Math.max(1, Math.round((Date.parse(p.end_date) - Date.parse(p.start_date)) / DAY) + 1);
    return {
      id: p.id,
      nama_item: p.name,
      total_bayar: toRp(p.total_amount),
      tanggal_mulai: p.start_date,
      tanggal_selesai: p.end_date,
      total_hari: totalHari,
      nilai_per_hari: Math.round(toRp(p.total_amount) / totalHari),
      catatan: p.notes || '',
    };
  });
}

// ───────────────────────── MODAL & INVESTOR ─────────────────────────

export function mapInvestors(rows: DbInvestor[]): Investor[] {
  return rows.map(i => ({
    id: i.id,
    nama_investor: i.name,
    jenis_investasi: i.investment_type === 'project_based' ? 'per_project'
      : i.investment_type === 'profit_share' ? 'bagi_hasil' : 'per_tahun',
    jumlah_investasi: toRp(i.total_invested),
    persentase_bagi_hasil: Number(i.share_pct) || 0,
    tanggal_masuk: i.joined_date || (i.created_at || '').slice(0, 10),
    status_aktif: i.is_active,
    catatan: i.notes || '',
  }));
}

export function investmentTypeToDb(j: Investor['jenis_investasi']): DbInvestor['investment_type'] {
  if (j === 'per_project') return 'project_based';
  if (j === 'bagi_hasil' || j === 'return_tetap') return 'profit_share';
  return 'equity';
}

/** Dividen realisasi dari transaksi investor + estimasi periode berjalan per investor aktif. */
export function mapDividends(
  investors: Investor[],
  txs: InvestorTransaction[],
  labaBerjalan: number,
  periode: string,
): Dividen[] {
  const realisasi: Dividen[] = txs
    .filter(t => t.type === 'dividend')
    .map(t => ({
      id: t.id,
      investor_id: t.investor_id,
      project_id: t.project_id ?? undefined,
      periode: (t.trans_date || '').slice(0, 7),
      jumlah_estimasi: toRp(t.amount),
      jumlah_realisasi: toRp(t.amount),
      status: 'dibayar' as const,
      tanggal_bayar: t.trans_date,
    }));
  const paidPeriode = new Map<string, number>();
  const paidTahunIni = new Map<string, number>();
  for (const d of realisasi) {
    if (!d.periode) continue;
    paidTahunIni.set(d.investor_id, (paidTahunIni.get(d.investor_id) || 0) + d.jumlah_realisasi);
    if (d.periode === periode) {
      paidPeriode.set(d.investor_id, (paidPeriode.get(d.investor_id) || 0) + d.jumlah_realisasi);
    }
  }
  const estimasi: Dividen[] = labaBerjalan > 0
    ? investors
      .filter(i =>
        i.status_aktif
        && i.persentase_bagi_hasil > 0
        // per_project/return_tetap punya basis distribusi sendiri; yang sudah dibayar periode ini tidak diestimasi ulang.
        && i.jenis_investasi !== 'per_project'
        && i.jenis_investasi !== 'return_tetap'
        && !paidPeriode.has(i.id),
      )
      .map(i => {
        // Estimasi = laba periode berjalan × %, dikurangi dividen yang sudah dibayar tahun berjalan.
        const paid = Math.max(0, paidTahunIni.get(i.id) || 0);
        const estimasiBersih = Math.max(0, toRp((labaBerjalan * i.persentase_bagi_hasil) / 100) - paid);
        return {
          id: `est-${i.id}-${periode}`,
          investor_id: i.id,
          periode,
          jumlah_estimasi: estimasiBersih,
          jumlah_realisasi: 0,
          status: 'menunggu' as const,
        };
      })
      .filter(d => d.jumlah_estimasi > 0)
    : [];
  return [...estimasi, ...realisasi];
}

export function mapLabaDitahan(accounts: FinanceAccount[]): LabaDitahan[] {
  return accounts
    .filter(a => a.type === 'laba_ditahan' && toRp(a.current_balance) !== 0)
    .map(a => ({
      id: a.id,
      periode: (a.updated_at || a.created_at || '').slice(0, 7),
      jumlah: toRp(a.current_balance),
      keterangan: a.name,
      tanggal: (a.updated_at || a.created_at || '').slice(0, 10),
    }));
}

// ───────────────────────── OPERASIONAL (BUDGET) ─────────────────────────

export function mapOpexToPosBiaya(
  categories: OpexCategory[],
  budgets: OpexBudget[],
  realizations: OpexRealization[],
  months: string[],
): PosBiaya[] {
  const out: PosBiaya[] = [];
  for (const bulan of months) {
    const [y, m] = bulan.split('-').map(Number);
    for (const c of categories.filter(x => x.is_active)) {
      const budget = budgets.find(b => b.category_id === c.id && b.period_year === y && b.period_month === m);
      const pays = realizations.filter(r => r.category_id === c.id && r.paid_date.slice(0, 7) === bulan);
      if (!budget && pays.length === 0) continue;
      out.push({
        id: `${c.id}|${bulan}`,
        nama: c.name,
        icon: '💼',
        anggaran: toRp(budget?.planned_amount),
        realisasi: toRp(pays.reduce((s, p) => s + Number(p.amount || 0), 0)),
        bulan,
        pembayaran: pays.map(p => ({
          id: p.id,
          pos_id: `${c.id}|${bulan}`,
          tanggal: p.paid_date,
          jumlah: toRp(p.amount),
          kas_id: p.source_account_id || '',
          catatan: p.notes || '',
        })),
      });
    }
  }
  return out;
}

export function parsePosBiayaId(posId: string): { categoryId: string; bulan: string } {
  const [categoryId, bulan] = posId.split('|');
  return { categoryId, bulan };
}

// ───────────────────────── PROJECT ─────────────────────────

export function mapProjects(projects: DbProject[], kas: KasAkun[]): Project[] {
  return projects
    .filter(p => p.status !== 'archived')
    .map(p => {
      const closed = p.finance_status === 'finance_closed' || p.status === 'completed';
      return {
        id: p.id,
        nama: p.name,
        klien: p.client_name || '-',
        nilai_kontrak: toRp(p.contract_value || p.total_budget_planned),
        hpp_estimasi: toRp(p.total_budget_planned),
        hpp_realisasi: toRp(p.spent_amount),
        tanggal_mulai: p.start_date,
        tanggal_selesai: closed ? (p.closed_at || p.end_date || '').slice(0, 10) : undefined,
        status: closed ? 'selesai' as const : p.status === 'on_hold' ? 'hold' as const : 'berjalan' as const,
        kas_id: kas.find(k => k.project_id === p.id)?.id || '',
        investor_ids: [],
        catatan: p.description || '',
        progress: Math.round(Number(p.progress_percentage) || 0),
      };
    });
}

// ───────────────────────── NOTIFIKASI ─────────────────────────

export interface GroupedFinanceNotif extends Notifikasi {
  title: string;
  action_url: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
}

const rpLabel = (n: number) => `Rp ${Math.abs(Math.round(n)).toLocaleString('id-ID')}`;

/**
 * Menghasilkan ringkasan notifikasi keuangan terkelompok (maks ~7 item)
 * agar tidak membanjiri panel notifikasi utama Froyek maupun kartu Dashboard.
 */
export function buildNotifications(input: {
  piutang: Piutang[];
  hutangDagang: HutangDagang[];
  hutangPajak: HutangPajak[];
  stok: StokBahan[];
  kas: KasAkun[];
  posBiaya: PosBiaya[];
  ledger: LedgerTotals;
  today: string;
  readIds: Set<string>;
}): GroupedFinanceNotif[] {
  const out: GroupedFinanceNotif[] = [];
  const add = (
    id: string,
    tipe: Notifikasi['tipe'],
    priority: GroupedFinanceNotif['priority'],
    title: string,
    pesan: string,
    action_url: string,
  ) =>
    out.push({
      id,
      tipe,
      priority,
      title,
      pesan,
      action_url,
      tanggal: input.today,
      dibaca: input.readIds.has(id),
    });

  if (!input.ledger.isBalanced) {
    add(
      'bizfin:ledger-unbalanced',
      'urgent',
      'critical',
      'Neraca Buku Besar Tidak Seimbang',
      `Terdapat selisih ${rpLabel(input.ledger.selisih)} antara Aktiva dan Pasiva. Periksa kesehatan buku besar di Laporan.`,
      '/app/finance-v2/laporan',
    );
  }

  const overduePiutang = input.piutang.filter(
    p => p.status !== 'lunas' && p.tanggal_jatuh_tempo < input.today,
  );
  if (overduePiutang.length > 0) {
    const total = overduePiutang.reduce((s, p) => s + p.jumlah, 0);
    const sample = Array.from(new Set(overduePiutang.map(p => p.nama_peminjam))).slice(0, 2).join(', ');
    add(
      'bizfin:piutang-overdue',
      'urgent',
      'high',
      `${overduePiutang.length} Piutang Lewat Jatuh Tempo`,
      `Total ${rpLabel(total)} belum tertagih (${sample}${overduePiutang.length > 2 ? ', dll.' : ''}).`,
      '/app/finance-v2/bisnis/piutang-hutang',
    );
  }

  const dueHutang = input.hutangDagang.filter(h => {
    if (h.status === 'lunas') return false;
    const d = Math.ceil((Date.parse(h.jatuh_tempo) - Date.parse(input.today)) / DAY);
    return d <= 7;
  });
  if (dueHutang.length > 0) {
    const total = dueHutang.reduce((s, h) => s + h.jumlah, 0);
    const hasOverdue = dueHutang.some(h => h.jatuh_tempo < input.today);
    add(
      'bizfin:hutang-due',
      hasOverdue ? 'urgent' : 'warning',
      hasOverdue ? 'high' : 'medium',
      `${dueHutang.length} Hutang Jatuh Tempo ≤ 7 Hari`,
      `Kewajiban supplier sebesar ${rpLabel(total)} perlu segera dijadwalkan pembayarannya.`,
      '/app/finance-v2/bisnis/piutang-hutang',
    );
  }

  const negKas = input.kas.filter(k => k.is_active && k.saldo < 0);
  if (negKas.length > 0) {
    const totalNeg = negKas.reduce((s, k) => s + k.saldo, 0);
    add(
      'bizfin:kas-negatif',
      'urgent',
      'high',
      `${negKas.length} Akun Kas Bersaldo Negatif`,
      `Total saldo minus -${rpLabel(totalNeg)} (${negKas.slice(0, 2).map(k => k.nama_akun).join(', ')}). Periksa pencatatan atau rekonsiliasi bank.`,
      '/app/finance-v2/bisnis/kas',
    );
  }

  const openPajak = input.hutangPajak.filter(t => t.status === 'belum_bayar');
  if (openPajak.length > 0) {
    const total = openPajak.reduce((s, t) => s + t.jumlah, 0);
    add(
      'bizfin:pajak-open',
      'warning',
      'medium',
      `${openPajak.length} Kewajiban Pajak Belum Disetor`,
      `Total tagihan pajak tercatat ${rpLabel(total)}. Cek jadwal & penyetoran di Tax Center.`,
      '/app/finance-v2/bisnis/tax-center',
    );
  }

  const lowStok = input.stok.filter(s => s.stok_minimum > 0 && s.jumlah <= s.stok_minimum);
  if (lowStok.length > 0) {
    add(
      'bizfin:stok-low',
      'warning',
      'medium',
      `${lowStok.length} Bahan Mencapai Stok Minimum`,
      `Segera restock: ${lowStok.slice(0, 3).map(s => s.nama_bahan).join(', ')}.`,
      '/app/finance-v2/bisnis/aset',
    );
  }

  const bulan = input.today.slice(0, 7);
  const overBudget = input.posBiaya.filter(
    x => x.bulan === bulan && x.anggaran > 0 && x.realisasi > x.anggaran,
  );
  if (overBudget.length > 0) {
    add(
      'bizfin:budget-over',
      'warning',
      'medium',
      `${overBudget.length} Pos Biaya Melebihi Anggaran`,
      `Pos over budget bulan ini: ${overBudget.slice(0, 3).map(x => x.nama).join(', ')}.`,
      '/app/finance-v2/bisnis/operasional',
    );
  }

  return out;
}
