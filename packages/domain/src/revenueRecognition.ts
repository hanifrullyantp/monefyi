import { toRupiah, type TemplateLine } from './journal';

export type RevenueRecognitionMethod = 'termin' | 'progress_pct';
export type RevenueRecognitionBasis = 'accrual' | 'cash_limited';

export type ComputeRecognizableRevenueInput = {
  method?: RevenueRecognitionMethod | string | null;
  contractValue?: number | null;
  dpReceivedTotal: number;
  dpAlreadyRecognized?: number | null;
  progressPct?: number | null;
  completedTerminPct?: number | null;
  explicitTerminAmount?: number | null;
  /** accrual = nilai kontrak x progres (PSAK 72, default); cash_limited = hanya sampai DP diterima. */
  basis?: RevenueRecognitionBasis | string | null;
};

export type RevenueRecognitionProvenance = {
  method: RevenueRecognitionMethod;
  contractValue: number;
  dpReceivedTotal: number;
  dpAlreadyRecognized: number;
  appliedPct: number | null;
  explicitTerminAmount: number | null;
  basis: 'progress_pct' | 'completed_termin_pct' | 'explicit_termin';
  recognitionBasis: RevenueRecognitionBasis;
  recognizedFromDp: number;
  recognizedAsReceivable: number;
};

export type ComputeRecognizableRevenueResult = {
  recognizableAmount: number;
  remainingDpLiability: number;
  targetCumulative: number;
  recognizedFromDp: number;
  recognizedAsReceivable: number;
  journalLines: TemplateLine[];
  provenance: RevenueRecognitionProvenance;
};

export type ScheduledRecognitionProjectInput = ComputeRecognizableRevenueInput & {
  projectId: string;
  projectName?: string | null;
};

export type ScheduledRecognitionPlanItem = {
  projectId: string;
  projectName: string | null;
  periodMonth: string;
  method: RevenueRecognitionMethod;
  progressPct: number | null;
  amountRupiah: number;
  remainingDpLiability: number;
  targetCumulative: number;
  recognizedFromDp: number;
  recognizedAsReceivable: number;
  journalLines: TemplateLine[];
  provenance: RevenueRecognitionProvenance;
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function normalizeRevenueRecognitionBasis(
  basis?: RevenueRecognitionBasis | string | null,
): RevenueRecognitionBasis {
  const normalized = String(basis || '').trim().toLowerCase();
  return normalized === 'cash_limited' || normalized === 'cash' || normalized === 'konservatif'
    ? 'cash_limited'
    : 'accrual';
}

export function normalizeRevenueRecognitionMethod(
  method?: RevenueRecognitionMethod | string | null,
): RevenueRecognitionMethod {
  const normalized = String(method || '').trim().toLowerCase();
  return normalized === 'progress_pct' ? 'progress_pct' : 'termin';
}

/**
 * Resolusi kebijakan pengakuan pendapatan DP (Q-05):
 * - Bila proyek memiliki RAP aktif atau progres > 0 dan belum memilih `'termin'` secara eksplisit,
 *   sistem memilih `'progress_pct'` agar pendapatan terakui sebanding progres/biaya (mencegah laba minus semu).
 * - `'termin'` dipakai hanya jika diatur eksplisit atau proyek belum memiliki RAP/progres.
 */
export function resolveEffectiveRevenueRecognitionMethod(input: {
  configuredMethod?: RevenueRecognitionMethod | string | null;
  explicitOverride?: boolean;
  hasRap?: boolean;
  progressPct?: number | null;
}): RevenueRecognitionMethod {
  const raw = String(input.configuredMethod ?? '').trim().toLowerCase();
  if (raw === 'progress_pct') return 'progress_pct';
  if (raw === 'termin' && input.explicitOverride) return 'termin';
  if (input.hasRap || Number(input.progressPct ?? 0) > 0) {
    return 'progress_pct';
  }
  return 'termin';
}

export function normalizePeriodMonth(periodMonth: string): string {
  const trimmed = String(periodMonth || '').trim();
  if (/^\d{4}-\d{2}$/.test(trimmed)) return `${trimmed}-01`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return `${trimmed.slice(0, 7)}-01`;
  throw new Error(`Format periodMonth tidak valid: ${periodMonth}`);
}

function recognitionLines(total: number, dpApplied: number): TemplateLine[] {
  if (total <= 0) return [];
  const fromDp = Math.min(total, Math.max(0, dpApplied));
  const receivable = total - fromDp;
  const lines: TemplateLine[] = [];
  if (fromDp > 0) lines.push({ role: 'uang_muka_klien', debit: fromDp, credit: 0 });
  if (receivable > 0) lines.push({ role: 'piutang', debit: receivable, credit: 0 });
  lines.push({ role: 'pendapatan_proyek', debit: 0, credit: total });
  return lines;
}

/**
 * Menghitung nominal pengakuan pendapatan proyek dalam bilangan bulat rupiah.
 * Default `accrual` (PSAK 72): pendapatan kumulatif = nilai kontrak x progres, melebihi DP
 * diakui sebagai piutang. `cash_limited` mempertahankan basis konservatif: maksimal sebesar DP diterima.
 */
export function computeRecognizableRevenue(
  input: ComputeRecognizableRevenueInput,
): ComputeRecognizableRevenueResult {
  const method = normalizeRevenueRecognitionMethod(input.method);
  const recognitionBasis = normalizeRevenueRecognitionBasis(input.basis);
  const contractValue = Math.max(0, toRupiah(input.contractValue ?? 0));
  const dpReceived = Math.max(0, toRupiah(input.dpReceivedTotal ?? 0));
  const priorRaw = Math.max(0, toRupiah(input.dpAlreadyRecognized ?? 0));
  const maxCumulative = recognitionBasis === 'cash_limited'
    ? dpReceived
    : Math.max(contractValue, dpReceived);
  const dpAlreadyRecognized = Math.min(maxCumulative, priorRaw);
  const remainingDp = Math.max(0, dpReceived - Math.min(dpAlreadyRecognized, dpReceived));

  let targetCumulative = dpAlreadyRecognized;
  let recognizableAmount = 0;
  let appliedPct: number | null = null;
  let explicitAmountUsed: number | null = null;
  let basis: RevenueRecognitionProvenance['basis'] = 'completed_termin_pct';

  if (recognitionBasis === 'cash_limited') {
    if (method === 'progress_pct') {
      const pct = clamp(Number(input.progressPct ?? 0), 0, 100);
      appliedPct = pct;
      basis = 'progress_pct';
      targetCumulative = Math.min(dpReceived, toRupiah((dpReceived * pct) / 100));
      recognizableAmount = Math.min(remainingDp, Math.max(0, targetCumulative - dpAlreadyRecognized));
    } else if (input.explicitTerminAmount != null) {
      const rawExplicit = Math.max(0, toRupiah(input.explicitTerminAmount));
      explicitAmountUsed = rawExplicit;
      basis = 'explicit_termin';
      recognizableAmount = Math.min(remainingDp, rawExplicit);
      targetCumulative = Math.min(dpReceived, dpAlreadyRecognized + recognizableAmount);
    } else {
      const pct = clamp(Number(input.completedTerminPct ?? 0), 0, 100);
      appliedPct = pct;
      basis = 'completed_termin_pct';
      targetCumulative = Math.min(dpReceived, toRupiah((dpReceived * pct) / 100));
      recognizableAmount = Math.min(remainingDp, Math.max(0, targetCumulative - dpAlreadyRecognized));
    }
  } else if (method === 'progress_pct') {
    const pct = clamp(Number(input.progressPct ?? 0), 0, 100);
    appliedPct = pct;
    basis = 'progress_pct';
    targetCumulative = Math.min(maxCumulative, toRupiah((contractValue * pct) / 100));
    recognizableAmount = Math.max(0, targetCumulative - dpAlreadyRecognized);
  } else if (input.explicitTerminAmount != null) {
    const rawExplicit = Math.max(0, toRupiah(input.explicitTerminAmount));
    explicitAmountUsed = rawExplicit;
    basis = 'explicit_termin';
    recognizableAmount = Math.min(Math.max(0, maxCumulative - dpAlreadyRecognized), rawExplicit);
    targetCumulative = dpAlreadyRecognized + recognizableAmount;
  } else {
    const pct = clamp(Number(input.completedTerminPct ?? 0), 0, 100);
    appliedPct = pct;
    basis = 'completed_termin_pct';
    targetCumulative = Math.min(maxCumulative, toRupiah((contractValue * pct) / 100));
    recognizableAmount = Math.max(0, targetCumulative - dpAlreadyRecognized);
  }

  const recognizedFromDp = Math.min(recognizableAmount, remainingDp);
  const recognizedAsReceivable = recognizableAmount - recognizedFromDp;
  const remainingDpLiability = Math.max(0, remainingDp - recognizedFromDp);
  const journalLines = recognitionLines(recognizableAmount, recognizedFromDp);

  return {
    recognizableAmount,
    remainingDpLiability,
    targetCumulative,
    recognizedFromDp,
    recognizedAsReceivable,
    journalLines,
    provenance: {
      method,
      contractValue,
      dpReceivedTotal: dpReceived,
      dpAlreadyRecognized,
      appliedPct,
      explicitTerminAmount: explicitAmountUsed,
      basis,
      recognitionBasis,
      recognizedFromDp,
      recognizedAsReceivable,
    },
  };
}

/**
 * Menyusun rencana pengakuan pendapatan DP terjadwal per proyek untuk satu bulan periode.
 * Proyek dengan recognizableAmount <= 0 dilewati.
 */
export function buildScheduledRecognitionPlan(
  projects: ScheduledRecognitionProjectInput[],
  periodMonth: string,
): ScheduledRecognitionPlanItem[] {
  const normalizedPeriod = normalizePeriodMonth(periodMonth);
  const plan: ScheduledRecognitionPlanItem[] = [];

  for (const project of projects) {
    const result = computeRecognizableRevenue(project);
    if (result.recognizableAmount <= 0) continue;

    plan.push({
      projectId: project.projectId,
      projectName: project.projectName ?? null,
      periodMonth: normalizedPeriod,
      method: result.provenance.method,
      progressPct: result.provenance.appliedPct,
      amountRupiah: result.recognizableAmount,
      remainingDpLiability: result.remainingDpLiability,
      targetCumulative: result.targetCumulative,
      recognizedFromDp: result.recognizedFromDp,
      recognizedAsReceivable: result.recognizedAsReceivable,
      journalLines: result.journalLines,
      provenance: result.provenance,
    });
  }

  return plan;
}
