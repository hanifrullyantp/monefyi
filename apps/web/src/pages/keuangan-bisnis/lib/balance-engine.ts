// src/lib/balance-engine.ts

import type {
  BalanceData, DoubleEntry,
  BalanceChange, ValidationResult,
  AutoCorrection, EngineConfig, TransactionCategory
} from '../types/balance.types'

// ─────────────────────────────────────────
// KONFIGURASI DEFAULT
// ─────────────────────────────────────────
export const ENGINE_CONFIG: EngineConfig = {
  toleranceRp: 1,
  autoFixComponent: 'none',
  maxAutoFixRp: 5000,
  blockOnMajor: true,
  majorThresholdRp: 1_000_000,
  warnOnMinor: true,
  saveHistory: true,
}

// ─────────────────────────────────────────
// KALKULASI TOTAL
// ─────────────────────────────────────────
export function calcTotalAktiva(a: BalanceData['aktiva']): number {
  return (a.kasUtama ?? 0) + (a.kasProyek ?? 0) + (a.piutang ?? 0) + (a.stok ?? 0) +
         (a.properti ?? 0) + (a.praBayar ?? 0)
}

export function calcTotalPasiva(p: BalanceData['pasiva']): number {
  return (p.dagang ?? 0) + (p.pajak ?? 0) + (p.lainnya ?? 0) +
         (p.modal ?? 0) + (p.simpanan ?? 0) + (p.laba ?? 0)
}

export function calcSelisih(data: BalanceData): number {
  return calcTotalAktiva(data.aktiva) - calcTotalPasiva(data.pasiva)
}

export function checkBalance(
  data: BalanceData,
  cfg: EngineConfig = ENGINE_CONFIG
): { ok: boolean; selisih: number; level: 'ok' | 'tolerance' | 'minor' | 'major' | 'critical' } {
  const s = calcSelisih(data)
  const abs = Math.abs(s)
  return {
    ok: abs <= cfg.toleranceRp,
    selisih: s,
    level: abs === 0 ? 'ok'
      : abs <= cfg.toleranceRp ? 'tolerance'
      : abs <= 100_000 ? 'minor'
      : abs <= cfg.majorThresholdRp ? 'major'
      : 'critical'
  }
}

// ─────────────────────────────────────────
// DOUBLE ENTRY MAP
// Setiap jenis transaksi → 2 entri yang seimbang
// ─────────────────────────────────────────
export const DOUBLE_ENTRY_MAP: Record<
  TransactionCategory,
  (amount: number) => DoubleEntry
> = {
  income_project: (n) => ({
    debit:  { key: 'kasUtama', side: 'aktiva', amount: n, reason: 'Kas masuk dari project' },
    credit: { key: 'laba',     side: 'pasiva', amount: n, reason: 'Laba bertambah dari project' },
    description: 'Pendapatan project diterima', category: 'income_project', isBalanced: true,
  }),
  income_service: (n) => ({
    debit:  { key: 'kasUtama', side: 'aktiva', amount: n, reason: 'Kas masuk dari jasa' },
    credit: { key: 'laba',     side: 'pasiva', amount: n, reason: 'Laba bertambah dari jasa' },
    description: 'Pendapatan jasa diterima', category: 'income_service', isBalanced: true,
  }),
  income_other: (n) => ({
    debit:  { key: 'kasUtama', side: 'aktiva', amount: n, reason: 'Kas masuk pendapatan lain' },
    credit: { key: 'laba',     side: 'pasiva', amount: n, reason: 'Laba bertambah' },
    description: 'Pendapatan lain-lain', category: 'income_other', isBalanced: true,
  }),
  expense_material: (n) => ({
    debit:  { key: 'stok',     side: 'aktiva', amount: n,  reason: 'Stok bertambah' },
    credit: { key: 'kasUtama', side: 'aktiva', amount: -n, reason: 'Kas berkurang beli material' },
    description: 'Beli material tunai', category: 'expense_material', isBalanced: true,
  }),
  expense_labor: (n) => ({
    debit:  { key: 'laba',     side: 'pasiva', amount: -n, reason: 'HPP tenaga kurangi laba' },
    credit: { key: 'kasUtama', side: 'aktiva', amount: -n, reason: 'Kas berkurang bayar tenaga' },
    description: 'Bayar tenaga kerja', category: 'expense_labor', isBalanced: true,
  }),
  expense_operational: (n) => ({
    debit:  { key: 'laba',     side: 'pasiva', amount: -n, reason: 'Biaya ops kurangi laba' },
    credit: { key: 'kasUtama', side: 'aktiva', amount: -n, reason: 'Kas berkurang operasional' },
    description: 'Biaya operasional', category: 'expense_operational', isBalanced: true,
  }),
  expense_salary: (n) => ({
    debit:  { key: 'laba',     side: 'pasiva', amount: -n, reason: 'Gaji kurangi laba' },
    credit: { key: 'kasUtama', side: 'aktiva', amount: -n, reason: 'Kas berkurang bayar gaji' },
    description: 'Pembayaran gaji', category: 'expense_salary', isBalanced: true,
  }),
  expense_rent: (n) => ({
    debit:  { key: 'praBayar', side: 'aktiva', amount: n,  reason: 'Sewa dibayar di muka' },
    credit: { key: 'kasUtama', side: 'aktiva', amount: -n, reason: 'Kas berkurang bayar sewa' },
    description: 'Bayar sewa di muka', category: 'expense_rent', isBalanced: true,
  }),
  expense_tax: (n) => ({
    debit:  { key: 'pajak',    side: 'pasiva', amount: -n, reason: 'Hutang pajak berkurang' },
    credit: { key: 'kasUtama', side: 'aktiva', amount: -n, reason: 'Kas berkurang bayar pajak' },
    description: 'Bayar pajak', category: 'expense_tax', isBalanced: true,
  }),
  purchase_credit: (n) => ({
    debit:  { key: 'stok',     side: 'aktiva', amount: n, reason: 'Stok bertambah beli kredit' },
    credit: { key: 'dagang',   side: 'pasiva', amount: n, reason: 'Hutang dagang bertambah' },
    description: 'Beli material kredit', category: 'purchase_credit', isBalanced: true,
  }),
  pay_supplier: (n) => ({
    debit:  { key: 'dagang',   side: 'pasiva', amount: -n, reason: 'Hutang dagang berkurang' },
    credit: { key: 'kasUtama', side: 'aktiva', amount: -n, reason: 'Kas berkurang bayar supplier' },
    description: 'Bayar hutang supplier', category: 'pay_supplier', isBalanced: true,
  }),
  borrow_money: (n) => ({
    debit:  { key: 'kasUtama', side: 'aktiva', amount: n, reason: 'Kas bertambah dari pinjaman' },
    credit: { key: 'lainnya',  side: 'pasiva', amount: n, reason: 'Hutang lain bertambah' },
    description: 'Pinjam uang', category: 'borrow_money', isBalanced: true,
  }),
  pay_loan: (n) => ({
    debit:  { key: 'lainnya',  side: 'pasiva', amount: -n, reason: 'Hutang berkurang' },
    credit: { key: 'kasUtama', side: 'aktiva', amount: -n, reason: 'Kas berkurang cicilan' },
    description: 'Bayar cicilan pinjaman', category: 'pay_loan', isBalanced: true,
  }),
  investor_capital: (n) => ({
    debit:  { key: 'kasUtama', side: 'aktiva', amount: n, reason: 'Kas masuk modal investor' },
    credit: { key: 'modal',    side: 'pasiva', amount: n, reason: 'Modal disetor bertambah' },
    description: 'Setoran modal investor', category: 'investor_capital', isBalanced: true,
  }),
  pay_dividend: (n) => ({
    debit:  { key: 'simpanan', side: 'pasiva', amount: -n, reason: 'Laba ditahan berkurang' },
    credit: { key: 'kasUtama', side: 'aktiva', amount: -n, reason: 'Kas berkurang dividen' },
    description: 'Bayar dividen', category: 'pay_dividend', isBalanced: true,
  }),
  buy_asset: (n) => ({
    debit:  { key: 'properti', side: 'aktiva', amount: n,  reason: 'Properti bertambah' },
    credit: { key: 'kasUtama', side: 'aktiva', amount: -n, reason: 'Kas berkurang beli aset' },
    description: 'Beli aset tetap', category: 'buy_asset', isBalanced: true,
  }),
  sell_asset: (n) => ({
    debit:  { key: 'kasUtama', side: 'aktiva', amount: n,  reason: 'Kas masuk jual aset' },
    credit: { key: 'properti', side: 'aktiva', amount: -n, reason: 'Properti berkurang' },
    description: 'Jual aset tetap', category: 'sell_asset', isBalanced: true,
  }),
  depreciation: (n) => ({
    debit:  { key: 'laba',     side: 'pasiva', amount: -n, reason: 'Penyusutan kurangi laba' },
    credit: { key: 'properti', side: 'aktiva', amount: -n, reason: 'Nilai properti turun' },
    description: 'Penyusutan aset', category: 'depreciation', isBalanced: true,
  }),
  stock_in: (n) => ({
    debit:  { key: 'stok',     side: 'aktiva', amount: n,  reason: 'Stok masuk' },
    credit: { key: 'kasUtama', side: 'aktiva', amount: -n, reason: 'Kas berkurang beli stok' },
    description: 'Stok masuk (tunai)', category: 'stock_in', isBalanced: true,
  }),
  use_stock: (n) => ({
    debit:  { key: 'laba',     side: 'pasiva', amount: -n, reason: 'HPP stok kurangi laba' },
    credit: { key: 'stok',     side: 'aktiva', amount: -n, reason: 'Stok berkurang dipakai' },
    description: 'Pakai stok untuk project', category: 'use_stock', isBalanced: true,
  }),
  create_receivable: (n) => ({
    debit:  { key: 'piutang',  side: 'aktiva', amount: n, reason: 'Piutang bertambah' },
    credit: { key: 'laba',     side: 'pasiva', amount: n, reason: 'Pendapatan diakui' },
    description: 'Tagihan ke klien (belum dibayar)', category: 'create_receivable', isBalanced: true,
  }),
  settle_receivable: (n) => ({
    debit:  { key: 'kasUtama', side: 'aktiva', amount: n,  reason: 'Kas masuk pelunasan' },
    credit: { key: 'piutang',  side: 'aktiva', amount: -n, reason: 'Piutang berkurang lunas' },
    description: 'Piutang lunas dibayar', category: 'settle_receivable', isBalanced: true,
  }),
  create_payable: (n) => ({
    debit:  { key: 'stok',     side: 'aktiva', amount: n, reason: 'Aset/stok diterima' },
    credit: { key: 'lainnya',  side: 'pasiva', amount: n, reason: 'Hutang bertambah' },
    description: 'Hutang baru', category: 'create_payable', isBalanced: true,
  }),
  settle_payable: (n) => ({
    debit:  { key: 'lainnya',  side: 'pasiva', amount: -n, reason: 'Hutang berkurang' },
    credit: { key: 'kasUtama', side: 'aktiva', amount: -n, reason: 'Kas berkurang bayar hutang' },
    description: 'Bayar hutang', category: 'settle_payable', isBalanced: true,
  }),
  tax_payable: (n) => ({
    debit:  { key: 'laba',     side: 'pasiva', amount: -n, reason: 'Beban pajak kurangi laba' },
    credit: { key: 'pajak',    side: 'pasiva', amount: n,  reason: 'Hutang pajak bertambah' },
    description: 'Pajak terutang', category: 'tax_payable', isBalanced: true,
  }),
  pay_tax: (n) => ({
    debit:  { key: 'pajak',    side: 'pasiva', amount: -n, reason: 'Hutang pajak berkurang' },
    credit: { key: 'kasUtama', side: 'aktiva', amount: -n, reason: 'Kas berkurang bayar pajak' },
    description: 'Bayar pajak', category: 'pay_tax', isBalanced: true,
  }),
  retained_earnings: (n) => ({
    debit:  { key: 'laba',     side: 'pasiva', amount: -n, reason: 'Laba berjalan dipindah' },
    credit: { key: 'simpanan', side: 'pasiva', amount: n,  reason: 'Laba ditahan bertambah' },
    description: 'Tutup buku: pindah laba ke simpanan', category: 'retained_earnings', isBalanced: true,
  }),
  transfer: (n) => ({
    debit:  { key: 'kasProyek', side: 'aktiva', amount: n,  reason: 'Transfer kas bisnis ke kas proyek' },
    credit: { key: 'kasUtama',  side: 'aktiva', amount: -n, reason: 'Kas bisnis berkurang untuk transfer' },
    description: 'Transfer antar akun kas (bisnis → proyek)', category: 'transfer', isBalanced: true,
  }),
  adjustment: (n) => ({
    debit:  { key: 'laba',     side: 'pasiva', amount: n,  reason: 'Penyesuaian manual laba' },
    credit: { key: 'simpanan', side: 'pasiva', amount: -n, reason: 'Penyeimbang dalam ekuitas' },
    description: 'Penyesuaian manual (tidak mengubah kas)', category: 'adjustment', isBalanced: true,
  }),
};

export function generateDoubleEntry(category: TransactionCategory, amount: number): DoubleEntry {
  const factory = DOUBLE_ENTRY_MAP[category];
  if (!factory) throw new Error(`Unknown category: ${category}`);
  return factory(Math.abs(amount));
}

export function applyDoubleEntry(current: BalanceData, entry: DoubleEntry): { result: BalanceData; changes: BalanceChange[] } {
  const next: BalanceData = JSON.parse(JSON.stringify(current));
  const changes: BalanceChange[] = [];
  
  const apply = (e: any) => {
    if (e.side === 'aktiva') (next.aktiva as any)[e.key] += e.amount;
    else (next.pasiva as any)[e.key] += e.amount;
    changes.push({ key: e.key, side: e.side, delta: e.amount, reason: e.reason });
  };

  apply(entry.debit);
  apply(entry.credit);

  next.totalAktiva = calcTotalAktiva(next.aktiva);
  next.totalPasiva = calcTotalPasiva(next.pasiva);
  next.selisih = next.totalAktiva - next.totalPasiva;
  next.isBalanced = Math.abs(next.selisih) <= 1;

  return { result: next, changes };
}

export function validateEntry(current: BalanceData, entry: DoubleEntry, cfg: EngineConfig = ENGINE_CONFIG): ValidationResult {
  const { result: projected, changes } = applyDoubleEntry(current, entry);
  const { ok, selisih, level } = checkBalance(projected, cfg);

  return {
    isValid: level !== 'critical',
    willBalance: ok,
    projectedSelisih: selisih,
    warnings: !ok ? [{
      level: level === 'critical' ? 'block' : 'warn',
      title: 'Neraca Tidak Seimbang',
      message: `Selisih Rp ${Math.abs(selisih).toLocaleString()}`,
      detail: 'Setiap transaksi harus mempengaruhi minimal 2 sisi.',
      affectedEntries: changes.map(c => ({ key: c.key, before: 0, after: 0, delta: c.delta })),
      suggestions: ['Periksa kategori transaksi'],
      canAutoFix: false,
      autoFixComponent: 'none',
      autoFixAmount: 0
    }] : [],
    canAutoFix: false,
    autoFixDescription: '',
    projectedData: projected
  };
}

export function recalculate(data: BalanceData, cfg = ENGINE_CONFIG): BalanceData {
  const next: BalanceData = JSON.parse(JSON.stringify(data));
  next.totalAktiva = calcTotalAktiva(next.aktiva);
  next.totalPasiva = calcTotalPasiva(next.pasiva);
  next.selisih = next.totalAktiva - next.totalPasiva;
  next.isBalanced = Math.abs(next.selisih) <= cfg.toleranceRp;
  next.lastUpdated = new Date().toISOString();
  return next;
}

export function autoCorrect(data: BalanceData, cfg = ENGINE_CONFIG): { corrected: boolean; result: BalanceData; correction?: AutoCorrection } {
  const { ok, selisih } = checkBalance(data, cfg);
  if (cfg.autoFixComponent === 'none' || ok || Math.abs(selisih) > cfg.maxAutoFixRp) {
    return { corrected: false, result: data };
  }

  const next = JSON.parse(JSON.stringify(data));
  (next.pasiva as any)[cfg.autoFixComponent] += selisih;
  const result = recalculate(next, cfg);
  
  return {
    corrected: true,
    result,
    correction: { applied: true, component: cfg.autoFixComponent as any, amount: selisih, description: 'Auto-fix balancing', reason: 'Rounding correction' }
  };
}

export function integrityCheck(data: BalanceData, cfg = ENGINE_CONFIG): { passed: boolean; issues: string[]; score: number } {
  const issues: string[] = [];
  if (Math.abs(data.totalAktiva - data.totalPasiva) > cfg.toleranceRp) issues.push('Balance mismatch');
  return { passed: issues.length === 0, issues, score: issues.length === 0 ? 100 : 0 };
}
