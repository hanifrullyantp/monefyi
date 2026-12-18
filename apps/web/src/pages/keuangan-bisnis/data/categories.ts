/**
 * Kategori transaksi Keuangan Bisnis + pemetaan dua arah ke Chart of Accounts F1.
 *
 * - Arah tulis  : kategori modul → tipe akun lawan (counter account) di buku besar.
 * - Arah baca   : baris jurnal (reference_type + tipe akun lawan) → kategori tampilan.
 *
 * Semua posting tetap lewat `createJournalEntry` / layanan F1 sehingga
 * invarian K1 (jurnal seimbang, single-source ledger) tidak dilanggar.
 */
import type { TransactionCategory } from '../types';
import type { AccountType, JournalReferenceType } from '../../../types/financeV2';

export const BIZ_CATEGORIES: TransactionCategory[] = [
  { id: 'cat-1', nama: 'Pendapatan Project', jenis: 'masuk', warna: '#2E7D32', icon: '💰' },
  { id: 'cat-2', nama: 'Pendapatan Lainnya', jenis: 'masuk', warna: '#388E3C', icon: '📈' },
  { id: 'cat-3', nama: 'Material/Bahan', jenis: 'keluar', warna: '#C62828', icon: '📦' },
  { id: 'cat-4', nama: 'Biaya Tenaga Kerja', jenis: 'keluar', warna: '#AD1457', icon: '👷' },
  { id: 'cat-5', nama: 'Gaji Karyawan', jenis: 'keluar', warna: '#6A1B9A', icon: '👥' },
  { id: 'cat-6', nama: 'Sewa & Utilitas', jenis: 'keluar', warna: '#1565C0', icon: '🏠' },
  { id: 'cat-7', nama: 'Operasional', jenis: 'keluar', warna: '#0277BD', icon: '💼' },
  { id: 'cat-8', nama: 'Pajak', jenis: 'keluar', warna: '#4E342E', icon: '🧾' },
  { id: 'cat-9', nama: 'Transfer Antar Kas', jenis: 'keduanya', warna: '#1A237E', icon: '🔄' },
  { id: 'cat-10', nama: 'Modal / Saldo Awal', jenis: 'masuk', warna: '#00695C', icon: '🏛️' },
  { id: 'cat-11', nama: 'Pinjaman Diterima', jenis: 'masuk', warna: '#5D4037', icon: '🏦' },
  { id: 'cat-12', nama: 'Piutang & Hutang', jenis: 'keduanya', warna: '#455A64', icon: '🧾' },
  { id: 'cat-13', nama: 'Aset & Stok', jenis: 'keluar', warna: '#6D4C41', icon: '🏗️' },
  { id: 'cat-14', nama: 'Dividen / Prive', jenis: 'keluar', warna: '#8E24AA', icon: '💎' },
  { id: 'cat-15', nama: 'HPP Proyek Lainnya', jenis: 'keluar', warna: '#B71C1C', icon: '🧱' },
  { id: 'cat-16', nama: 'Lainnya', jenis: 'keduanya', warna: '#757575', icon: '📌' },
];

/** Kategori yang boleh dipilih user saat mencatat transaksi kas langsung. */
export const POSTABLE_CATEGORY_IDS = new Set([
  'cat-1', 'cat-2', 'cat-3', 'cat-4', 'cat-5', 'cat-6', 'cat-7', 'cat-8',
  'cat-10', 'cat-11', 'cat-14', 'cat-16',
]);

export function categoryById(id: string | undefined): TransactionCategory | undefined {
  return BIZ_CATEGORIES.find(c => c.id === id);
}

export interface CounterAccountRule {
  type: AccountType;
  needsReview: boolean;
  /** true → kategori biaya proyek yang sebaiknya dicatat lewat realisasi biaya proyek. */
  projectCost?: 'material' | 'labor' | 'other';
  /** true → pemasukan proyek yang sebaiknya dicatat lewat pemasukan proyek. */
  projectIncome?: boolean;
}

/**
 * Arah tulis: kategori modul → akun lawan F1.
 * `jenis` = arah kas (masuk = kas debit, keluar = kas kredit).
 */
export function counterAccountForCategory(
  categoryId: string,
  jenis: 'masuk' | 'keluar',
): CounterAccountRule {
  switch (categoryId) {
    case 'cat-1': return { type: 'pendapatan_proyek', needsReview: false, projectIncome: true };
    case 'cat-2': return { type: 'pendapatan_proyek', needsReview: true };
    case 'cat-3': return { type: 'hpp_material', needsReview: false, projectCost: 'material' };
    case 'cat-4': return { type: 'hpp_labor', needsReview: false, projectCost: 'labor' };
    case 'cat-15': return { type: 'hpp_other', needsReview: false, projectCost: 'other' };
    case 'cat-5':
    case 'cat-6':
    case 'cat-7':
    case 'cat-8': return { type: 'beban_opex', needsReview: false };
    case 'cat-10': return { type: 'modal_disetor', needsReview: false };
    case 'cat-11': return { type: 'hutang_lain', needsReview: false };
    case 'cat-14': return { type: 'dividen', needsReview: false };
    default:
      return jenis === 'masuk'
        ? { type: 'pendapatan_proyek', needsReview: true }
        : { type: 'beban_opex', needsReview: true };
  }
}

/** Kategori teks bebas (dari modal Kas / Agent) → id kategori. */
export function categoryIdFromLabel(label: string, jenis: 'masuk' | 'keluar'): string {
  const l = label.toLowerCase();
  if (/pendapatan project|termin|pembayaran project|pendapatan proyek/.test(l)) return 'cat-1';
  if (/pendapatan/.test(l)) return 'cat-2';
  if (/material|bahan/.test(l)) return 'cat-3';
  if (/tenaga|tukang|upah/.test(l)) return 'cat-4';
  if (/gaji/.test(l)) return 'cat-5';
  if (/sewa|utilitas|listrik|air|internet/.test(l)) return 'cat-6';
  if (/operasional|transport|biaya/.test(l)) return 'cat-7';
  if (/pajak|pph|ppn/.test(l)) return 'cat-8';
  if (/modal|saldo awal|setoran/.test(l)) return 'cat-10';
  if (/pinjam/.test(l)) return 'cat-11';
  if (/dividen|prive/.test(l)) return 'cat-14';
  return jenis === 'masuk' ? 'cat-16' : 'cat-16';
}

const PAYROLL_REFS: JournalReferenceType[] = ['payroll_disbursement', 'bon_disbursement', 'payroll_accrual'];

/**
 * Arah baca: baris kas jurnal → kategori tampilan.
 * `counterTypes` = tipe akun dari baris non-kas di jurnal yang sama.
 */
export function categoryForJournal(
  referenceType: JournalReferenceType | null,
  counterTypes: AccountType[],
): string {
  if (referenceType === 'transfer' || counterTypes.length === 0) return 'cat-9';
  if (referenceType === 'opening') return 'cat-10';
  if (referenceType && PAYROLL_REFS.includes(referenceType)) return 'cat-5';
  if (
    referenceType === 'receivable_receipt'
    || referenceType === 'payable_payment'
    || referenceType === 'payable_accrual'
    || referenceType === 'receivable_accrual'
  ) return 'cat-12';
  if (referenceType === 'dividend') return 'cat-14';
  if (referenceType === 'opex') return 'cat-7';

  const has = (t: AccountType) => counterTypes.includes(t);
  if (has('pendapatan_proyek') || has('uang_muka_klien') || has('piutang_retensi')) return 'cat-1';
  if (has('hpp_material')) return 'cat-3';
  if (has('hpp_labor')) return 'cat-4';
  if (counterTypes.some(t => t.startsWith('hpp_'))) return 'cat-15';
  if (has('beban_opex') || has('beban_penyusutan')) return 'cat-7';
  if (has('hutang_gaji')) return 'cat-5';
  if (has('hutang_pajak')) return 'cat-8';
  if (has('modal_disetor')) return 'cat-10';
  if (has('hutang_lain')) return 'cat-11';
  if (has('piutang') || has('hutang_dagang')) return 'cat-12';
  if (has('stok') || has('aset_tetap') || has('prabayar')) return 'cat-13';
  if (has('dividen') || has('laba_ditahan')) return 'cat-14';
  // Jurnal legacy (lawan = akun 'laba') → pakai reference_type sebagai petunjuk.
  if (referenceType === 'project_income' || referenceType === 'revenue_recognition') return 'cat-1';
  if (referenceType === 'project_expense') return 'cat-15';
  return 'cat-16';
}

/** Jurnal yang boleh dibatalkan (jurnal balik) dari modul ini — tanpa dokumen sumber di tabel lain. */
export function isReversibleReference(referenceType: JournalReferenceType | null): boolean {
  return referenceType === 'manual' || referenceType === 'transfer' || referenceType === null;
}

