import { toRupiah } from './journal';

export type LedgerAccountCategory = 'aktiva' | 'pasiva' | 'pendapatan' | 'beban';

export type LedgerReportLine = {
  journalId: string;
  entryDate: string;
  description: string | null;
  referenceType: string | null;
  referenceId: string | null;
  accountId: string;
  accountName: string;
  accountType: string;
  accountCategory: LedgerAccountCategory | string;
  projectId: string | null;
  partyId?: string | null;
  debit: number;
  credit: number;
};

export type HppRapBucketKey = 'material' | 'labor' | 'equipment' | 'overhead' | 'other' | 'uncategorized';

export type LedgerAccountAggregate = {
  accountId: string;
  accountName: string;
  accountType: string;
  accountCategory: LedgerAccountCategory;
  projectId: string | null;
  debitTotal: number;
  creditTotal: number;
  /** Saldo berjalan sesuai saldo normal akun */
  balance: number;
};

export type LedgerIntegrityWarning = {
  code: 'missing_account_join' | 'legacy_laba_unreclassified' | 'truncated_query';
  severity: 'error' | 'warning';
  message: string;
  count: number;
  amountRupiah?: number;
};

export type SingleSourceProfitLoss = {
  revenue: number;
  hpp: number;
  grossProfit: number;
  opex: number;
  otherExpense: number;
  netProfit: number;
  revenueByProject: { projectId: string | null; projectName: string; amount: number }[];
  hppBreakdown: { label: string; amount: number }[];
  hppByRapType: Record<HppRapBucketKey, number>;
  opexBreakdown: { categoryId: string; categoryName: string; amount: number }[];
  integrityWarnings: LedgerIntegrityWarning[];
};

export type SingleSourceProjectProfitRow = {
  projectId: string;
  projectName: string;
  /** Pendapatan akuntansi (pendapatan_proyek) */
  revenue: number;
  /** Beban pokok proyek akuntansi (hpp_*) */
  expense: number;
  /** Laba akuntansi (Pendapatan - HPP) */
  net: number;
  /** Alias eksplisit untuk UI agar tidak rancu dengan kas */
  accountingProfit: number;
  /** Uang Muka Klien (DP) belum diakui ke pendapatan (uang_muka_klien) */
  unrecognizedDp: number;
  /** Total arus kas masuk proyek (debit akun kas ber-project_id) */
  cashInflow: number;
  /** Total arus kas keluar proyek (credit akun kas ber-project_id) */
  cashOutflow: number;
  /** Posisi Kas Proyek (Kas masuk - Kas keluar / DP diterima - biaya terbayar) */
  cashPosition: number;
  /** Penjelasan naratif Indonesia saat laba akuntansi berbeda dari kas atau benar-benar rugi */
  profitExplanation: string;
};

const EQUITY_TRANSFER_REFS = new Set(['project_close', 'period_close', 'dividend']);
const RECLASSIFICATION_REF = 'reclassification';

export function normalizeCategoryForType(accountType: string, rawCategory?: string | null): LedgerAccountCategory {
  if (rawCategory === 'aktiva' || rawCategory === 'pasiva' || rawCategory === 'pendapatan' || rawCategory === 'beban') {
    // Jika masih ada fixture F1 lama yang menandai pendapatan_proyek/hpp_*/beban_* sebagai 'pasiva'/'aktiva',
    // pastikan tipe F1 tetap dipetakan secara konsisten ke kategori nominalnya untuk P&L & Neraca.
    if (accountType === 'pendapatan_proyek') return 'pendapatan';
    if (accountType.startsWith('hpp_') || accountType === 'beban_opex' || accountType === 'beban_penyusutan') return 'beban';
    return rawCategory;
  }
  if (accountType === 'pendapatan_proyek' || accountType === 'pendapatan_lain') return 'pendapatan';
  if (accountType.startsWith('hpp_') || accountType === 'beban_opex' || accountType === 'beban_penyusutan' || accountType === 'beban_lain') {
    return 'beban';
  }
  if (
    accountType === 'hutang_dagang'
    || accountType === 'hutang_gaji'
    || accountType === 'uang_muka_klien'
    || accountType === 'modal_disetor'
    || accountType === 'laba_ditahan'
    || accountType === 'laba'
    || accountType === 'dividen'
  ) {
    return 'pasiva';
  }
  return 'aktiva';
}

export function categoryNormalBalance(category: LedgerAccountCategory, debit: number, credit: number): number {
  const dr = toRupiah(debit);
  const cr = toRupiah(credit);
  return category === 'aktiva' || category === 'beban' ? toRupiah(dr - cr) : toRupiah(cr - dr);
}

export function hppBucketForAccountType(accountType: string): HppRapBucketKey {
  if (accountType === 'hpp_material') return 'material';
  if (accountType === 'hpp_labor') return 'labor';
  if (accountType === 'hpp_equipment') return 'equipment';
  if (accountType === 'hpp_overhead') return 'overhead';
  if (accountType === 'hpp_other') return 'other';
  return 'uncategorized';
}

function isEquityTransferLine(line: LedgerReportLine): boolean {
  return Boolean(line.referenceType && EQUITY_TRANSFER_REFS.has(line.referenceType));
}

/**
 * Mengagregasi baris jurnal menjadi saldo per akun berbasis kategori akuntansi standar.
 * Seluruh nominal dibulatkan ke bilangan bulat rupiah (`toRupiah`).
 */
export function aggregateAccountBalancesFromLines(
  lines: LedgerReportLine[],
  opts?: { excludeEquityTransfers?: boolean },
): Map<string, LedgerAccountAggregate> {
  const map = new Map<string, LedgerAccountAggregate>();
  const excludeEquity = Boolean(opts?.excludeEquityTransfers);

  for (const line of lines) {
    if (excludeEquity && isEquityTransferLine(line)) continue;

    const category = normalizeCategoryForType(line.accountType, line.accountCategory);
    const dr = toRupiah(line.debit);
    const cr = toRupiah(line.credit);
    const existing = map.get(line.accountId) ?? {
      accountId: line.accountId,
      accountName: line.accountName,
      accountType: line.accountType,
      accountCategory: category,
      projectId: line.projectId ?? null,
      debitTotal: 0,
      creditTotal: 0,
      balance: 0,
    };

    existing.debitTotal = toRupiah(existing.debitTotal + dr);
    existing.creditTotal = toRupiah(existing.creditTotal + cr);
    existing.balance = categoryNormalBalance(category, existing.debitTotal, existing.creditTotal);
    map.set(line.accountId, existing);
  }

  return map;
}

/**
 * Fungsi tunggal Laba/Rugi berbasis saldo akun per kategori akuntansi:
 * - Kategori `pendapatan`: total = SUM(credit - debit)
 * - Kategori `beban`:
 *   - `hpp_*`: HPP per bucket RAP
 *   - `beban_opex`: Beban Operasional
 *   - `beban_penyusutan` / beban lainnya: Beban Lainnya
 * - Tidak ada tebakan `referenceType` dan tidak ada cabang `else -> otherExpense`.
 * - Jika masih ada baris operasional di akun `'laba'` legacy yang belum direklasifikasi oleh migrasi K1,
 *   fungsi mengeluarkan `integrityWarnings` agar terdeteksi (tidak menebak bucket).
 */
export function computeSingleSourceProfitLoss(input: {
  lines: LedgerReportLine[];
  projectNames?: Record<string, string>;
  opexCategoryNames?: Record<string, string>;
  opexRealizationCategory?: Record<string, string>;
}): SingleSourceProfitLoss {
  const projectNames = input.projectNames ?? {};
  const opexCategoryNames = input.opexCategoryNames ?? {};
  const opexRealizationCategory = input.opexRealizationCategory ?? {};

  const revenueByProjectMap: Record<string, number> = {};
  const hppMap: Record<string, number> = {};
  const hppByRapType: Record<HppRapBucketKey, number> = {
    material: 0,
    labor: 0,
    equipment: 0,
    overhead: 0,
    other: 0,
    uncategorized: 0,
  };
  const opexMap: Record<string, number> = {};

  let legacyLabaLineCount = 0;
  let legacyLabaNet = 0;

  // Agregasi per akun untuk invarian b (SUM(pendapatan) - SUM(beban))
  const accountAgg = aggregateAccountBalancesFromLines(input.lines, { excludeEquityTransfers: true });

  for (const line of input.lines) {
    if (isEquityTransferLine(line)) continue;
    // Jangan hitung baris reklasifikasi legacy satu kali jika bersifat penyeimbang laba->ekuitas,
    // tetapi bila reklasifikasi memindahkan pendapatan/beban dari 'laba', akun pendapatan/beban tetap ikut terhitung.
    if (line.accountType === 'laba') {
      if (line.referenceType !== RECLASSIFICATION_REF) {
        legacyLabaLineCount += 1;
        legacyLabaNet = toRupiah(legacyLabaNet + toRupiah(line.credit) - toRupiah(line.debit));
      }
      continue;
    }

    const category = normalizeCategoryForType(line.accountType, line.accountCategory);
    if (category === 'pendapatan') {
      const amt = toRupiah(toRupiah(line.credit) - toRupiah(line.debit));
      const key = line.projectId || '_none';
      revenueByProjectMap[key] = toRupiah((revenueByProjectMap[key] || 0) + amt);
      continue;
    }

    if (category === 'beban') {
      const amt = toRupiah(toRupiah(line.debit) - toRupiah(line.credit));
      if (line.accountType.startsWith('hpp_')) {
        const bucket = hppBucketForAccountType(line.accountType);
        hppByRapType[bucket] = toRupiah(hppByRapType[bucket] + amt);
        const hppLabel = line.projectId ? (projectNames[line.projectId] || 'Biaya Proyek') : 'Biaya Proyek';
        hppMap[hppLabel] = toRupiah((hppMap[hppLabel] || 0) + amt);
      } else if (line.accountType === 'beban_opex') {
        if (line.referenceId) {
          const catKey = opexRealizationCategory[line.referenceId] || line.referenceId;
          opexMap[catKey] = toRupiah((opexMap[catKey] || 0) + amt);
        } else {
          opexMap['_umum'] = toRupiah((opexMap['_umum'] || 0) + amt);
        }
      }
    }
  }

  let revenue = 0;
  let hpp = 0;
  let opex = 0;
  let otherExpense = 0;

  for (const agg of accountAgg.values()) {
    if (agg.accountCategory === 'pendapatan') {
      revenue = toRupiah(revenue + agg.balance);
    } else if (agg.accountCategory === 'beban') {
      if (agg.accountType.startsWith('hpp_')) {
        hpp = toRupiah(hpp + agg.balance);
      } else if (agg.accountType === 'beban_opex') {
        opex = toRupiah(opex + agg.balance);
      } else {
        otherExpense = toRupiah(otherExpense + agg.balance);
      }
    }
  }

  const grossProfit = toRupiah(revenue - hpp);
  const netProfit = toRupiah(revenue - hpp - opex - otherExpense);

  const integrityWarnings: LedgerIntegrityWarning[] = [];
  if (legacyLabaLineCount > 0 && legacyLabaNet !== 0) {
    integrityWarnings.push({
      code: 'legacy_laba_unreclassified',
      severity: 'error',
      count: legacyLabaLineCount,
      amountRupiah: legacyLabaNet,
      message: `Ditemukan ${legacyLabaLineCount} baris jurnal operasional di akun 'laba' legacy (selisih neto ${legacyLabaNet}) yang belum direklasifikasi ke COA pendapatan/beban F1. Jalankan RPC migrasi reklasifikasi satu kali K1.`,
    });
  }

  return {
    revenue,
    hpp,
    grossProfit,
    opex,
    otherExpense,
    netProfit,
    revenueByProject: Object.entries(revenueByProjectMap)
      .filter(([, amount]) => toRupiah(amount) !== 0)
      .map(([key, amount]) => ({
        projectId: key === '_none' ? null : key,
        projectName: key === '_none' ? 'Umum' : (projectNames[key] || key.slice(0, 8)),
        amount: toRupiah(amount),
      }))
      .sort((a, b) => b.amount - a.amount),
    hppBreakdown: Object.entries(hppMap)
      .filter(([, amount]) => toRupiah(amount) !== 0)
      .map(([label, amount]) => ({
        label,
        amount: toRupiah(amount),
      })),
    hppByRapType,
    opexBreakdown: Object.entries(opexMap)
      .filter(([, amount]) => toRupiah(amount) !== 0)
      .map(([categoryId, amount]) => ({
        categoryId,
        categoryName: categoryId === '_umum' ? 'Beban Operasional Umum' : (opexCategoryNames[categoryId] || 'Opex'),
        amount: toRupiah(amount),
      })),
    integrityWarnings,
  };
}

/**
 * Menghitung profitabilitas proyek akuntansi + posisi kas proyek secara berdampingan.
 * - Akuntansi (`revenue`, `expense`, `net`): HANYA dari kategori `pendapatan` & `hpp_*` (tidak pernah menghitung `kas` atau DP `uang_muka_klien` sebagai pendapatan!).
 * - Posisi Kas (`cashInflow`, `cashOutflow`, `cashPosition`): dari pergerakan akun `kas` milik proyek agar minus akibat DP tertunda tidak menyesatkan pengguna.
 */
export function computeSingleSourceProjectReports(
  lines: LedgerReportLine[],
  projectNames: Record<string, string>,
): SingleSourceProjectProfitRow[] {
  const map: Record<string, {
    revenue: number;
    expense: number;
    unrecognizedDp: number;
    cashInflow: number;
    cashOutflow: number;
  }> = {};

  for (const line of lines) {
    const pid = line.projectId;
    if (!pid) continue;
    if (!map[pid]) {
      map[pid] = { revenue: 0, expense: 0, unrecognizedDp: 0, cashInflow: 0, cashOutflow: 0 };
    }
    const dr = toRupiah(line.debit);
    const cr = toRupiah(line.credit);

    if (isEquityTransferLine(line)) {
      if (line.accountType === 'kas') {
        map[pid].cashInflow = toRupiah(map[pid].cashInflow + dr);
        map[pid].cashOutflow = toRupiah(map[pid].cashOutflow + cr);
      }
      continue;
    }

    const category = normalizeCategoryForType(line.accountType, line.accountCategory);
    if (category === 'pendapatan') {
      map[pid].revenue = toRupiah(map[pid].revenue + (cr - dr));
    } else if (category === 'beban' && line.accountType.startsWith('hpp_')) {
      map[pid].expense = toRupiah(map[pid].expense + (dr - cr));
    } else if (line.accountType === 'uang_muka_klien') {
      map[pid].unrecognizedDp = toRupiah(map[pid].unrecognizedDp + (cr - dr));
    } else if (line.accountType === 'kas') {
      map[pid].cashInflow = toRupiah(map[pid].cashInflow + dr);
      map[pid].cashOutflow = toRupiah(map[pid].cashOutflow + cr);
    }
  }

  return Object.entries(map)
    .map(([projectId, v]) => {
      const revenue = toRupiah(v.revenue);
      const expense = toRupiah(v.expense);
      const net = toRupiah(revenue - expense);
      const unrecognizedDp = Math.max(0, toRupiah(v.unrecognizedDp));
      const cashInflow = toRupiah(v.cashInflow);
      const cashOutflow = toRupiah(v.cashOutflow);
      const cashPosition = toRupiah(cashInflow - cashOutflow);

      let profitExplanation: string;
      if (net < 0 && unrecognizedDp > 0) {
        profitExplanation = cashPosition >= 0
          ? `Laba akuntansi minus karena DP Rp ${unrecognizedDp.toLocaleString('id-ID')} masih di Uang Muka Klien (belum diakui sesuai progres/termin), namun Posisi Kas Proyek positif Rp ${cashPosition.toLocaleString('id-ID')}.`
          : `Laba akuntansi minus dan Posisi Kas defisit; terdapat DP Rp ${unrecognizedDp.toLocaleString('id-ID')} belum diakui serta biaya terealisasi Rp ${expense.toLocaleString('id-ID')}.`;
      } else if (net < 0) {
        profitExplanation = 'Rugi aktual: realisasi HPP proyek melebihi pendapatan proyek yang diakui.';
      } else if (unrecognizedDp > 0) {
        profitExplanation = `Terdapat sisa Uang Muka Klien (DP) belum diakui sebesar Rp ${unrecognizedDp.toLocaleString('id-ID')}.`;
      } else {
        profitExplanation = 'Pendapatan akuntansi dan HPP proyek selaras di buku besar.';
      }

      return {
        projectId,
        projectName: projectNames[projectId] || projectId.slice(0, 8),
        revenue,
        expense,
        net,
        accountingProfit: net,
        unrecognizedDp,
        cashInflow,
        cashOutflow,
        cashPosition,
        profitExplanation,
      };
    })
    .sort((a, b) => b.net - a.net || b.cashPosition - a.cashPosition);
}

