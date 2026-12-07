import { monthRangeWib } from './dates';
import {
  buildMonthlyFinanceReport,
  type BuildMonthlyFinanceReportInput,
  type MonthlyFinanceReport,
} from './monthlyFinanceReport';
import {
  evaluateMonthCloseChecklist,
  type MonthCloseChecklistInput,
  type MonthCloseChecklistResult,
} from './proactiveFinance';

export type EndOfMonthOwnerDecision = {
  id: string;
  priority: 'kritis' | 'tinggi' | 'sedang';
  title: string;
  detail: string;
  actionHint: string;
};

export type EndOfMonthDraftCronInput = {
  orgId: string;
  orgName: string;
  periodMonth: string;
  asOfDate?: string;
  priorMonthClosed: boolean;
  hasPriorPeriodEntries: boolean;
  reportInput: Omit<BuildMonthlyFinanceReportInput, 'orgName' | 'periodMonth'>;
  checklistInput: Omit<MonthCloseChecklistInput, 'periodMonth'>;
};

export type EndOfMonthDraftCronOutput = {
  orgId: string;
  periodMonth: string;
  monthYm: string;
  /** Jaminan keras: cron akhir bulan TIDAK PERNAH menutup periode tanpa persetujuan pemilik. */
  autoClosed: false;
  requiresOwnerApproval: true;
  draftReport: MonthlyFinanceReport;
  closeGateChecklist: MonthCloseChecklistResult;
  readyForOwnerCloseApproval: boolean;
  /** Maksimal 5 hal paling mendesak yang perlu diputuskan pemilik sebelum tutup bulan. */
  ownerDecisions: EndOfMonthOwnerDecision[];
  summaryText: string;
};

/**
 * Penjadwalan akhir bulan deterministik per organisasi (multi-tenant terisolasi):
 * - Menghasilkan draf Laporan Bulanan (berstatus 'sementara', dengan hash SHA-256)
 * - Mengevaluasi gerbang tutup bulan (`evaluateMonthCloseChecklist` + wajib bulan sebelumnya tertutup)
 * - Merangkum maksimal 5 keputusan pemilik sebelum periode disetujui untuk ditutup
 * - Tidak pernah mengunci/menutup periode secara otomatis (`autoClosed: false`).
 */
export function runEndOfMonthDraftCronForOrg(
  input: EndOfMonthDraftCronInput,
): EndOfMonthDraftCronOutput {
  const orgId = String(input.orgId ?? '').trim();
  if (!orgId) throw new Error('orgId wajib diisi untuk cron akhir bulan');

  const range = monthRangeWib(input.periodMonth);

  const draftReport = buildMonthlyFinanceReport({
    ...input.reportInput,
    orgName: input.orgName,
    periodMonth: range.periodMonth,
  });

  const closeGateChecklist = evaluateMonthCloseChecklist({
    ...input.checklistInput,
    periodMonth: range.periodMonth,
    asOfDate: input.asOfDate ?? range.dateTo,
  });

  const decisions: EndOfMonthOwnerDecision[] = [];

  if (!draftReport.invariants.ok) {
    decisions.push({
      id: `dec-${orgId}-invariants`,
      priority: 'kritis',
      title: 'Perbaiki integritas buku besar sebelum tutup bulan',
      detail: draftReport.invariants.failedChecks.map((c) => c.detail).join(' '),
      actionHint: 'Tinjau banner merah di Laporan Bulanan dan selesaikan sumber selisih jurnal.',
    });
  }

  if (input.hasPriorPeriodEntries && !input.priorMonthClosed) {
    decisions.push({
      id: `dec-${orgId}-prior-close`,
      priority: 'kritis',
      title: `Tutup bulan sebelumnya (${draftReport.priorPeriodMonth.slice(0, 7)})`,
      detail: `Periode ${draftReport.priorPeriodMonth.slice(0, 7)} masih terbuka sedangkan sudah ada transaksi historis.`,
      actionHint: 'Tutup periode sebelumnya secara berurutan di menu Laporan Bulanan.',
    });
  }

  for (const item of closeGateChecklist.items) {
    if (decisions.length >= 5) break;
    if (item.status === 'block' || item.status === 'warn') {
      decisions.push({
        id: `dec-${orgId}-${item.code}`,
        priority: item.status === 'block' ? 'tinggi' : 'sedang',
        title: item.label,
        detail: item.detail,
        actionHint: `Selesaikan checklist tutup bulan "${item.label}".`,
      });
    }
  }

  if (decisions.length < 5 && draftReport.anomalies.length > 0) {
    const topAnomaly = draftReport.anomalies[0];
    decisions.push({
      id: `dec-${orgId}-anomaly`,
      priority: topAnomaly.severity === 'high' ? 'tinggi' : 'sedang',
      title: `Tinjau anomali: ${topAnomaly.title}`,
      detail: topAnomaly.detail,
      actionHint: 'Konfirmasi kewajaran atau buat jurnal pembalik bila duplikat/salah catat.',
    });
  }

  const unrecognizedTotal = draftReport.projects.reduce((s, p) => s + p.unrecognizedDp, 0);
  if (decisions.length < 5 && unrecognizedTotal > 0) {
    decisions.push({
      id: `dec-${orgId}-dp-recog`,
      priority: 'sedang',
      title: 'Tinjau pengakuan pendapatan DP proyek berjalan',
      detail: `Masih terdapat Rp ${unrecognizedTotal.toLocaleString('id-ID')} DP di Uang Muka Klien.`,
      actionHint: 'Jalankan pengakuan DP berbasis progres/termin sebelum tutup periode.',
    });
  }

  const ownerDecisions = decisions.slice(0, 5);
  const readyForOwnerCloseApproval =
    draftReport.invariants.ok
    && closeGateChecklist.readyToClose
    && (!input.hasPriorPeriodEntries || input.priorMonthClosed);

  const summaryText = readyForOwnerCloseApproval
    ? `Draf Laporan ${range.periodMonth.slice(0, 7)} siap disetujui pemilik untuk tutup bulan (Laba Rp ${draftReport.profitLoss.netProfit.toLocaleString('id-ID')}, Kas Akhir Rp ${draftReport.cashFlow.closingBalance.toLocaleString('id-ID')}).`
    : `Draf Laporan ${range.periodMonth.slice(0, 7)} memerlukan ${ownerDecisions.length} keputusan/tindakan pemilik sebelum dapat ditutup.`;

  return {
    orgId,
    periodMonth: range.periodMonth,
    monthYm: range.monthYm,
    autoClosed: false,
    requiresOwnerApproval: true,
    draftReport,
    closeGateChecklist,
    readyForOwnerCloseApproval,
    ownerDecisions,
    summaryText,
  };
}
