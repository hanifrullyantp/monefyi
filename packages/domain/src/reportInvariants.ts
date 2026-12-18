import { toRupiah } from './journal';
import {
  aggregateAccountBalancesFromLines,
  type LedgerIntegrityWarning,
  type LedgerReportLine,
} from './ledgerReportEngine';

export type InvariantCheckCode =
  | 'balanced_journals'
  | 'pl_matches_account_balances'
  | 'opening_equals_prior_closing'
  | 'balance_sheet_balanced'
  | 'current_balance_matches_replay'
  | 'no_missing_account_lines'
  | 'no_negative_cash';

export type InvariantCheckResult = {
  code: InvariantCheckCode;
  label: string;
  passed: boolean;
  /** `unverifiable` berarti data pembanding tidak tersedia; bukan lulus dan bukan kegagalan. */
  status?: 'passed' | 'failed' | 'unverifiable';
  severity?: 'error' | 'warning';
  expectedRupiah: number;
  actualRupiah: number;
  diffRupiah: number;
  detail: string;
};

export type ReportInvariantsSummary = {
  ok: boolean;
  checks: InvariantCheckResult[];
  failedChecks: InvariantCheckResult[];
  warnings: LedgerIntegrityWarning[];
  bannerMessage: string | null;
};

export type EvaluateReportInvariantsInput = {
  /** Baris jurnal periode laporan (untuk cek debit=kredit & laba P&L) */
  periodLines: LedgerReportLine[];
  /** Net profit yang ditampilkan di laporan P&L */
  reportedNetProfit: number;
  /** Total aktiva & pasiva pada laporan Neraca */
  totalAktiva: number;
  totalPasiva: number;
  /** Saldo awal Arus Kas periode ini vs saldo akhir bulan sebelumnya (opsional bila bulan N-1 tersedia) */
  openingCash?: number;
  priorClosingCash?: number | null;
  /** Pembanding current_balance live vs replay penuh buku besar sampai hari ini (opsional) */
  accountsLive?: Array<{ id: string; name: string; type?: string; is_active?: boolean; current_balance: number }>;
  allLinesReplay?: LedgerReportLine[];
  /** Akun kas aktif untuk validasi kas tidak minus (`no_negative_cash`) */
  kasAccounts?: Array<{ id: string; name: string; current_balance: number; is_active?: boolean }>;
  /** Peringatan integritas dari loader (mis. baris tanpa akun / query terpotong / laba legacy) */
  loaderWarnings?: LedgerIntegrityWarning[];
};

/**
 * Mengevaluasi seluruh invarian kebenaran akuntansi Froyek secara otomatis pada setiap laporan:
 * (a) total debit == total kredit (total & per jurnal),
 * (b) laba P&L periode == SUM(pendapatan) - SUM(beban) dari saldo akun,
 * (c) saldo awal bulan N+1 == saldo akhir bulan N,
 * (d) Total Aktiva == Total Pasiva,
 * (e) accounts.current_balance == hasil replay penuh jurnal,
 * (f) tidak ada baris jurnal terbuang diam-diam (akun null / legacy 'laba' tak tereklasifikasi).
 */
export function evaluateReportInvariants(
  input: EvaluateReportInvariantsInput,
): ReportInvariantsSummary {
  const checks: InvariantCheckResult[] = [];
  const warnings = [...(input.loaderWarnings ?? [])];

  // (a) Total Debit == Total Kredit (keseluruhan & per jurnal)
  let totalDebit = 0;
  let totalCredit = 0;
  const perJournalDiff = new Map<string, number>();

  for (const line of input.periodLines) {
    const dr = toRupiah(line.debit);
    const cr = toRupiah(line.credit);
    totalDebit = toRupiah(totalDebit + dr);
    totalCredit = toRupiah(totalCredit + cr);
    perJournalDiff.set(line.journalId, toRupiah((perJournalDiff.get(line.journalId) ?? 0) + dr - cr));
  }
  const unbalancedJournals = [...perJournalDiff.entries()].filter(([, diff]) => Math.abs(diff) > 0);
  const debitCreditDiff = toRupiah(totalDebit - totalCredit);
  const balancedOk = debitCreditDiff === 0 && unbalancedJournals.length === 0;
  checks.push({
    code: 'balanced_journals',
    label: 'Keseimbangan Debit = Kredit',
    passed: balancedOk,
    expectedRupiah: totalDebit,
    actualRupiah: totalCredit,
    diffRupiah: debitCreditDiff,
    detail: balancedOk
      ? `Seluruh ${perJournalDiff.size} jurnal periode seimbang (Debit = Kredit = Rp ${totalDebit.toLocaleString('id-ID')}).`
      : `Ditemukan ${unbalancedJournals.length} jurnal tidak seimbang (selisih total Debit - Kredit = Rp ${debitCreditDiff.toLocaleString('id-ID')}).`,
  });

  // (b) Laba P&L periode == SUM(pendapatan) - SUM(beban) dari saldo akun kategori nominal
  const agg = aggregateAccountBalancesFromLines(input.periodLines, { excludeEquityTransfers: true });
  let sumPendapatan = 0;
  let sumBeban = 0;
  for (const a of agg.values()) {
    if (a.accountCategory === 'pendapatan') sumPendapatan = toRupiah(sumPendapatan + a.balance);
    else if (a.accountCategory === 'beban') sumBeban = toRupiah(sumBeban + a.balance);
  }
  const expectedNetProfit = toRupiah(sumPendapatan - sumBeban);
  const actualNetProfit = toRupiah(input.reportedNetProfit);
  const plDiff = toRupiah(actualNetProfit - expectedNetProfit);
  const plOk = plDiff === 0;
  checks.push({
    code: 'pl_matches_account_balances',
    label: 'Konsistensi Laba P&L vs Saldo Akun (Pendapatan - Beban)',
    passed: plOk,
    expectedRupiah: expectedNetProfit,
    actualRupiah: actualNetProfit,
    diffRupiah: plDiff,
    detail: plOk
      ? `Laba P&L cocok persis dengan SUM(pendapatan) - SUM(beban) = Rp ${expectedNetProfit.toLocaleString('id-ID')}.`
      : `Selisih P&L Rp ${plDiff.toLocaleString('id-ID')}: laporan mencatat Rp ${actualNetProfit.toLocaleString('id-ID')} padahal saldo akun kategori berjumlah Rp ${expectedNetProfit.toLocaleString('id-ID')}.`,
  });

  // (c) Saldo awal bulan N+1 == Saldo akhir bulan N (bila priorClosingCash tersedia)
  if (input.priorClosingCash != null && input.openingCash != null) {
    const prior = toRupiah(input.priorClosingCash);
    const opening = toRupiah(input.openingCash);
    const carryDiff = toRupiah(opening - prior);
    const carryOk = carryDiff === 0;
    checks.push({
      code: 'opening_equals_prior_closing',
      label: 'Kesinambungan Saldo Awal = Saldo Akhir Bulan Sebelumnya',
      passed: carryOk,
      expectedRupiah: prior,
      actualRupiah: opening,
      diffRupiah: carryDiff,
      detail: carryOk
        ? `Saldo awal periode (Rp ${opening.toLocaleString('id-ID')}) sama persis dengan saldo akhir periode sebelumnya.`
        : `Saldo awal periode (Rp ${opening.toLocaleString('id-ID')}) berbeda Rp ${carryDiff.toLocaleString('id-ID')} dari saldo akhir bulan sebelumnya (Rp ${prior.toLocaleString('id-ID')}).`,
    });
  } else {
    checks.push({
      code: 'opening_equals_prior_closing',
      label: 'Kesinambungan Saldo Awal = Saldo Akhir Bulan Sebelumnya',
      passed: false,
      status: 'unverifiable',
      expectedRupiah: toRupiah(input.priorClosingCash ?? 0),
      actualRupiah: toRupiah(input.openingCash ?? 0),
      diffRupiah: 0,
      detail: 'Tidak dapat diverifikasi: saldo kas awal periode dan/atau saldo akhir bulan sebelumnya tidak tersedia.',
    });
  }

  // (d) Aktiva == Pasiva
  const totalAktiva = toRupiah(input.totalAktiva);
  const totalPasiva = toRupiah(input.totalPasiva);
  const bsDiff = toRupiah(totalAktiva - totalPasiva);
  const bsOk = bsDiff === 0;
  checks.push({
    code: 'balance_sheet_balanced',
    label: 'Persamaan Neraca (Aktiva = Pasiva & Ekuitas)',
    passed: bsOk,
    expectedRupiah: totalAktiva,
    actualRupiah: totalPasiva,
    diffRupiah: bsDiff,
    detail: bsOk
      ? `Neraca seimbang: Aktiva = Pasiva = Rp ${totalAktiva.toLocaleString('id-ID')}.`
      : `Neraca TIDAK SEIMBANG: Aktiva Rp ${totalAktiva.toLocaleString('id-ID')} vs Pasiva Rp ${totalPasiva.toLocaleString('id-ID')} (selisih Rp ${bsDiff.toLocaleString('id-ID')}).`,
  });

  // (e) current_balance live == replay jurnal penuh per akun
  if (input.accountsLive && input.allLinesReplay) {
    const replayAgg = aggregateAccountBalancesFromLines(input.allLinesReplay, { excludeEquityTransfers: false });
    const driftedAccounts: Array<{ name: string; diff: number }> = [];
    let liveSum = 0;
    let replaySum = 0;
    for (const acc of input.accountsLive) {
      const liveBal = toRupiah(acc.current_balance);
      const repBal = toRupiah(replayAgg.get(acc.id)?.balance ?? 0);
      liveSum = toRupiah(liveSum + liveBal);
      replaySum = toRupiah(replaySum + repBal);
      const d = toRupiah(liveBal - repBal);
      if (d !== 0) {
        driftedAccounts.push({ name: acc.name, diff: d });
      }
    }
    const maxAbsDrift = driftedAccounts.reduce((sum, item) => toRupiah(sum + Math.abs(item.diff)), 0);
    const replayOk = driftedAccounts.length === 0;
    checks.push({
      code: 'current_balance_matches_replay',
      label: 'Keselarasan Saldo Akun Live vs Replay Jurnal',
      passed: replayOk,
      expectedRupiah: replaySum,
      actualRupiah: liveSum,
      diffRupiah: maxAbsDrift,
      detail: replayOk
        ? `Seluruh ${input.accountsLive.length} akun cocok 100% antara current_balance dan replay buku besar.`
        : `Ditemukan ${driftedAccounts.length} akun menyimpang antara current_balance vs replay (${driftedAccounts.slice(0, 3).map((d) => `${d.name}: Rp ${d.diff.toLocaleString('id-ID')}`).join(', ')}).`,
    });
  }

  // (f) Tidak ada baris jurnal hilang / terpotong / legacy 'laba' tak tereklasifikasi
  const errorWarnings = warnings.filter((w) => w.severity === 'error');
  const warningLinesOk = errorWarnings.length === 0;
  checks.push({
    code: 'no_missing_account_lines',
    label: 'Kelengkapan Baris Jurnal & Validitas Akun COA',
    passed: warningLinesOk,
    expectedRupiah: 0,
    actualRupiah: errorWarnings.reduce((s, w) => s + w.count, 0),
    diffRupiah: errorWarnings.reduce((s, w) => toRupiah(s + (w.amountRupiah ?? 0)), 0),
    detail: warningLinesOk
      ? 'Tidak ada baris jurnal yatim (missing account), pemotongan query, atau akun legacy tak tereklasifikasi.'
      : errorWarnings.map((w) => w.message).join(' '),
  });

  // (g) Kas tidak boleh minus (severity: warning; mencegah false-pass "Invarian K1 Lulus" saat kas negatif)
  const kasList =
    input.kasAccounts ??
    (input.accountsLive
      ? input.accountsLive.filter((a) => a.type === 'kas' && a.is_active !== false)
      : undefined);
  if (kasList && kasList.length > 0) {
    const activeKas = kasList.filter((k) => k.is_active !== false);
    const totalKas = toRupiah(activeKas.reduce((s, k) => s + toRupiah(k.current_balance), 0));
    const negativeKas = activeKas.filter((k) => toRupiah(k.current_balance) < 0);
    const kasOk = totalKas >= 0 && negativeKas.length === 0;
    checks.push({
      code: 'no_negative_cash',
      label: 'Saldo Kas Tidak Negatif',
      passed: kasOk,
      severity: 'warning',
      expectedRupiah: 0,
      actualRupiah: totalKas,
      diffRupiah: totalKas < 0 ? totalKas : 0,
      detail: kasOk
        ? `Seluruh ${activeKas.length} akun kas bersaldo positif/nol (Total Kas Rp ${totalKas.toLocaleString('id-ID')}).`
        : `Kas negatif — data belum lengkap (${negativeKas.length} akun minus, total kas Rp ${totalKas.toLocaleString('id-ID')}). Lengkapi pemasukan/saldo awal/pendanaan.`,
    });
  }

  const failedChecks = checks.filter((c) => !c.passed && c.status !== 'unverifiable');
  const ok = failedChecks.length === 0;
  const bannerMessage = ok
    ? null
    : `PERINGATAN INTEGRITAS AKUNTANSI (${failedChecks.length} invarian gagal): ${failedChecks.map((f) => `${f.label} — ${f.detail}`).join(' | ')}`;

  return {
    ok,
    checks,
    failedChecks,
    warnings,
    bannerMessage,
  };
}

