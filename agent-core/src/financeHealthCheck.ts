import {
  buildMonthlyFinanceReport,
  type BuildMonthlyFinanceReportInput,
  type MonthlyFinanceReport,
} from '../../packages/domain/src/monthlyFinanceReport.ts';
import {
  verifyNarrativeNumbersMatchSource,
  type NarrativeVerificationResult,
} from '../../packages/domain/src/advisorNarrationGuard.ts';
import { toRupiah } from '../../packages/domain/src/journal.ts';
import type { InvariantCheckResult } from '../../packages/domain/src/reportInvariants.ts';

export type FinanceHealthMetricWithProvenance = {
  key: string;
  label: string;
  value: number;
  unit: 'idr' | 'count';
  source: string;
  period: string;
};

export type AgentFinanceHealthResult =
  | {
      status: 'refused_invariant_failed';
      canConclude: false;
      refusedReason: string;
      failedInvariants: InvariantCheckResult[];
      metrics: [];
      narrative: string;
      narrationVerified: true;
      provenance: {
        source: 'k1_invariants_gate';
        periodMonth: string;
        asOfDate: string;
        deterministicHash: string;
      };
    }
  | {
      status: 'ok';
      canConclude: true;
      healthStatus: MonthlyFinanceReport['health']['status'];
      reasons: string[];
      metrics: FinanceHealthMetricWithProvenance[];
      anomalyCount: number;
      narrative: string;
      narrationVerified: boolean;
      narrationGuard: NarrativeVerificationResult;
      provenance: {
        source: 'laporan_bulanan_buku_besar_k1';
        periodMonth: string;
        statusBadge: MonthlyFinanceReport['status'];
        asOfDate: string;
        deterministicHash: string;
      };
    };

function fmtRp(n: number): string {
  const val = toRupiah(n);
  const abs = Math.abs(val).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return val < 0 ? `-Rp ${abs}` : `Rp ${abs}`;
}

/**
 * Handler Agent Keuangan 08c (A5) untuk intent `"cek kesehatan bulan ini"`:
 * 1. Menjalankan cek invarian K1 terlebih dahulu melalui `buildMonthlyFinanceReport`.
 * 2. Menolak menyimpulkan kondisi kesehatan keuangan apabila ada invarian K1 yang gagal.
 * 3. Mengembalikan angka dengan provenance sumber + periode, lalu memverifikasi narasi
 *    memakai `verifyNarrativeNumbersMatchSource` (`advisorNarrationGuard.ts`).
 */
export function evaluateMonthlyFinanceHealthForAgent(
  input: BuildMonthlyFinanceReportInput,
): AgentFinanceHealthResult {
  const report = buildMonthlyFinanceReport(input);

  if (!report.invariants.ok) {
    const failedList = report.invariants.failedChecks
      .map((f) => `${f.label} (selisih ${fmtRp(f.diffRupiah)})`)
      .join('; ');
    const refusedReason = `Analisis kesehatan ${report.periodLabel} DITOLAK karena ${report.invariants.failedChecks.length} invarian integritas akuntansi gagal: ${failedList}.`;
    return {
      status: 'refused_invariant_failed',
      canConclude: false,
      refusedReason,
      failedInvariants: report.invariants.failedChecks,
      metrics: [],
      narrative: `${refusedReason} Sumber cek: buku besar (${report.monthYm}), hash ${report.deterministicHash.slice(0, 12)}. Perbaiki selisih buku besar sebelum mengambil kesimpulan.`,
      narrationVerified: true,
      provenance: {
        source: 'k1_invariants_gate',
        periodMonth: report.monthYm,
        asOfDate: report.dateTo,
        deterministicHash: report.deterministicHash,
      },
    };
  }

  const metrics: FinanceHealthMetricWithProvenance[] = [
    {
      key: 'revenue',
      label: 'Pendapatan bulan ini',
      value: report.profitLoss.revenue,
      unit: 'idr',
      source: 'buku_besar_pendapatan',
      period: report.monthYm,
    },
    {
      key: 'net_profit',
      label: 'Laba bersih akuntansi',
      value: report.profitLoss.netProfit,
      unit: 'idr',
      source: 'buku_besar_laba_rugi',
      period: report.monthYm,
    },
    {
      key: 'closing_cash',
      label: 'Kas akhir bulan',
      value: report.cashFlow.closingBalance,
      unit: 'idr',
      source: 'buku_besar_kas',
      period: report.monthYm,
    },
    {
      key: 'receivables_overdue',
      label: 'Piutang jatuh tempo',
      value: report.aging.receivables.totalOverdue,
      unit: 'idr',
      source: 'aging_piutang',
      period: report.dateTo,
    },
    {
      key: 'anomalies',
      label: 'Anomali jurnal',
      value: report.anomalies.length,
      unit: 'count',
      source: 'deteksi_anomali_bulanan',
      period: report.monthYm,
    },
  ];

  const narrative = [
    `Status Kesehatan (${report.statusLabel}) per ${report.dateTo}: ${report.health.status}.`,
    `Pendapatan ${fmtRp(report.profitLoss.revenue)}, Laba Bersih ${fmtRp(report.profitLoss.netProfit)}, Kas Akhir ${fmtRp(report.cashFlow.closingBalance)}, Piutang Jatuh Tempo ${fmtRp(report.aging.receivables.totalOverdue)}, Anomali ${report.anomalies.length}.`,
    `Sumber: buku besar periode berjalan per ${report.dateTo}.`,
  ].join(' ');

  const allowedSourceNumbers = metrics.map((m) => m.value);

  const guard = verifyNarrativeNumbersMatchSource(narrative, allowedSourceNumbers);

  return {
    status: 'ok',
    canConclude: true,
    healthStatus: report.health.status,
    reasons: report.health.reasons,
    metrics,
    anomalyCount: report.anomalies.length,
    narrative: guard.ok ? narrative : `Kesehatan ${report.periodLabel}: ${report.health.status}. Lihat metrik terverifikasi pada tabel (sumber buku besar ${report.monthYm}).`,
    narrationVerified: guard.ok,
    narrationGuard: guard,
    provenance: {
      source: 'laporan_bulanan_buku_besar_k1',
      periodMonth: report.monthYm,
      statusBadge: report.status,
      asOfDate: report.dateTo,
      deterministicHash: report.deterministicHash,
    },
  };
}

