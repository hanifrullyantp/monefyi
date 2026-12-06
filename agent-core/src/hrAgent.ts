import {
  ATTENDANCE_FRAUD_FLAGS,
  HRD_VIEWER_ROLES,
  calculateHaversineDistanceMeters,
  evaluateAttendanceFraudSignals,
  filterHrdRecordsByRole,
  type AttendanceCheckRecord,
  type AttendanceFraudContext,
  type AttendanceFraudEvaluation,
  type AttendanceFraudFlag,
  type HrdRoleFilterResult,
  type HrdViewerContext,
  type HrdWorkerPayRecord,
  type ProjectGeofence,
} from '../../packages/domain/src/hrdGovernance.ts';
import {
  buildDailyProjectLaborAccruals,
  buildOfficeMonthlyPayrollAccrual,
  computeKasbonSettlement,
  type AccruedJournalLine,
  type AttendanceProjectSplitInput,
  type CompensationRateRecord,
  type KasbonSettlementResult,
  type LaborPolicy,
  type OfficeEmployeePayrollInput,
  type PayrollStatutoryConfig,
} from '../../packages/domain/src/hrdPayroll.ts';
import { linesAreBalanced, toRupiah } from '../../packages/domain/src/journal.ts';
import {
  decideActionStatus,
  type ActionStatus,
  type Autonomy,
} from './runtime.ts';

export {
  ATTENDANCE_FRAUD_FLAGS,
  HRD_VIEWER_ROLES,
  filterHrdRecordsByRole,
  type AttendanceCheckRecord,
  type AttendanceFraudContext,
  type AttendanceFraudEvaluation,
  type AttendanceFraudFlag,
  type HrdRoleFilterResult,
  type HrdViewerContext,
  type HrdWorkerPayRecord,
  type ProjectGeofence,
};

export const HR_ANOMALY_CODES = [
  'buddy_punch_suspected',
  'impossible_location_jump',
  'abnormal_work_hours',
  'reused_photo_hash',
  'geofence_outside',
  'gps_low_accuracy',
  'offline_no_gps',
  'missing_checkout',
  'bon_limit_exceeded',
] as const;

export type HrAnomalyCode = (typeof HR_ANOMALY_CODES)[number];
export type HrGeofenceStatus =
  | 'inside'
  | 'offsite'
  | 'gps_low_accuracy'
  | 'offline_no_gps'
  | 'not_configured';
export type HrSeverity = 'low' | 'medium' | 'high' | 'critical';

export const DEFAULT_GEOFENCE_RADIUS_METERS = 150;
export const MAX_TRUSTED_GPS_ACCURACY_METERS = 100;
export const DEFAULT_MISSING_CHECKOUT_HOURS = 14;

export interface GeofenceEvaluationInput {
  attendanceRecordId?: string | null;
  projectId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  locationAccuracy?: number | null;
  clientIsOffsite?: boolean | null;
  projectGeofence?: ProjectGeofence | null;
}

export interface GeofenceEvaluationResult {
  status: HrGeofenceStatus;
  distanceMeters: number | null;
  effectiveRadiusMeters: number | null;
  serverIsOffsite: boolean;
  spoofAttemptDetected: boolean;
  evidenceRefs: string[];
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

function uniqueStrings(items: Array<string | null | undefined>): string[] {
  return Array.from(new Set(items.filter((x): x is string => Boolean(x && x.trim()))));
}

/** Evaluasi posisi absensi terhadap geofence proyek secara deterministik dan anti-spoof. */
export function evaluateProjectGeofence(input: GeofenceEvaluationInput): GeofenceEvaluationResult {
  const attendanceRef = input.attendanceRecordId
    ? `planner_attendance_records:${input.attendanceRecordId}`
    : 'planner_attendance_records:pending';
  const projectRef = input.projectId ? `planner_projects:${input.projectId}` : null;
  const evidenceRefs = uniqueStrings([attendanceRef, projectRef]);

  const hasCoords =
    typeof input.latitude === 'number' &&
    Number.isFinite(input.latitude) &&
    typeof input.longitude === 'number' &&
    Number.isFinite(input.longitude);

  const geofence = input.projectGeofence;
  const hasGeofence =
    Boolean(geofence) &&
    typeof geofence?.latitude === 'number' &&
    Number.isFinite(geofence.latitude) &&
    typeof geofence?.longitude === 'number' &&
    Number.isFinite(geofence.longitude);

  if (!hasCoords) {
    return {
      status: 'offline_no_gps',
      distanceMeters: null,
      effectiveRadiusMeters: hasGeofence
        ? geofence!.radiusMeters > 0
          ? geofence!.radiusMeters
          : DEFAULT_GEOFENCE_RADIUS_METERS
        : null,
      serverIsOffsite: false,
      spoofAttemptDetected: false,
      evidenceRefs,
    };
  }

  if (!hasGeofence) {
    const fallbackOffsite = Boolean(input.clientIsOffsite);
    return {
      status: 'not_configured',
      distanceMeters: null,
      effectiveRadiusMeters: null,
      serverIsOffsite: fallbackOffsite,
      spoofAttemptDetected: false,
      evidenceRefs,
    };
  }

  const effectiveRadius =
    geofence!.radiusMeters > 0 ? geofence!.radiusMeters : DEFAULT_GEOFENCE_RADIUS_METERS;
  const rawDistance = calculateHaversineDistanceMeters(
    input.latitude!,
    input.longitude!,
    geofence!.latitude,
    geofence!.longitude,
  );
  const distanceMeters = roundTwo(rawDistance);
  const beyondRadius = distanceMeters > effectiveRadius;

  if (
    typeof input.locationAccuracy === 'number' &&
    Number.isFinite(input.locationAccuracy) &&
    input.locationAccuracy > MAX_TRUSTED_GPS_ACCURACY_METERS
  ) {
    return {
      status: 'gps_low_accuracy',
      distanceMeters,
      effectiveRadiusMeters: effectiveRadius,
      serverIsOffsite: beyondRadius,
      spoofAttemptDetected: input.clientIsOffsite === false && beyondRadius,
      evidenceRefs,
    };
  }

  if (!beyondRadius) {
    return {
      status: 'inside',
      distanceMeters,
      effectiveRadiusMeters: effectiveRadius,
      serverIsOffsite: false,
      spoofAttemptDetected: false,
      evidenceRefs,
    };
  }

  return {
    status: 'offsite',
    distanceMeters,
    effectiveRadiusMeters: effectiveRadius,
    serverIsOffsite: true,
    spoofAttemptDetected: input.clientIsOffsite === false,
    evidenceRefs,
  };
}

export interface HrAttendanceAnomalyInput extends AttendanceCheckRecord {
  locationAccuracy?: number | null;
  clientIsOffsite?: boolean | null;
}

export interface HrAnomalyItem {
  idempotencyKey: string;
  orgId: string;
  projectId: string | null;
  workerId: string;
  attendanceRecordId: string | null;
  anomalyCode: HrAnomalyCode;
  severity: HrSeverity;
  title: string;
  description: string;
  metrics: Record<string, unknown>;
  evidenceRefs: string[];
  actionStatus: ActionStatus;
}

export interface DetectAttendanceAnomaliesInput {
  orgId: string;
  records: HrAttendanceAnomalyInput[];
  historicalRecords?: AttendanceCheckRecord[];
  projectGeofencesByProjectId?: Record<string, ProjectGeofence>;
  authorizedSharedDeviceIds?: string[] | Set<string>;
  knownPhotoHashes?: string[] | Set<string>;
  referenceTimeIso?: string;
  missingCheckoutHoursThreshold?: number;
  autonomy?: Autonomy;
  approvalLimitRupiah?: number;
}

export interface DetectAttendanceAnomaliesResult {
  ok: true;
  anomalies: HrAnomalyItem[];
  countsByCode: Record<HrAnomalyCode, number>;
  countsBySeverity: Record<HrSeverity, number>;
  requiresOwnerReviewCount: number;
  evidenceRefs: string[];
}

function emptyCountsByCode(): Record<HrAnomalyCode, number> {
  return {
    buddy_punch_suspected: 0,
    impossible_location_jump: 0,
    abnormal_work_hours: 0,
    reused_photo_hash: 0,
    geofence_outside: 0,
    gps_low_accuracy: 0,
    offline_no_gps: 0,
    missing_checkout: 0,
    bon_limit_exceeded: 0,
  };
}

const FLAG_SEVERITY_MAP: Record<AttendanceFraudFlag, HrSeverity> = {
  buddy_punch_suspected: 'high',
  impossible_location_jump: 'high',
  abnormal_work_hours: 'medium',
  reused_photo_hash: 'critical',
};

const FLAG_TITLE_MAP: Record<AttendanceFraudFlag, string> = {
  buddy_punch_suspected: 'Indikasi Titip Absen Perangkat Sama',
  impossible_location_jump: 'Perpindahan Lokasi Tidak Wajar',
  abnormal_work_hours: 'Jam Kerja / Shift Abnormal',
  reused_photo_hash: 'Foto Absensi Duplikat Terdeteksi',
};

/** Deteksi anomali absensi menyeluruh (geofence, buddy punch, jam kerja, foto, dan checkout menggantung). */
export function detectAttendanceAnomalies(
  input: DetectAttendanceAnomaliesInput,
): DetectAttendanceAnomaliesResult {
  const autonomy: Autonomy = input.autonomy ?? 'L1';
  const approvalLimit = input.approvalLimitRupiah ?? 0;
  const thresholdHours = input.missingCheckoutHoursThreshold ?? DEFAULT_MISSING_CHECKOUT_HOURS;
  const refMs = input.referenceTimeIso ? Date.parse(input.referenceTimeIso) : Date.now();

  const anomalies: HrAnomalyItem[] = [];
  const seenKeys = new Set<string>();
  const allEvidence: string[] = [];

  const allCombinedRecent: AttendanceCheckRecord[] = [
    ...(input.historicalRecords ?? []),
    ...input.records,
  ];

  const context: AttendanceFraudContext = {
    recentRecords: allCombinedRecent,
    projectGeofencesByProjectId: input.projectGeofencesByProjectId,
    authorizedSharedDeviceIds: input.authorizedSharedDeviceIds,
    knownPhotoHashes: input.knownPhotoHashes,
  };

  function pushAnomaly(item: HrAnomalyItem) {
    if (seenKeys.has(item.idempotencyKey)) return;
    seenKeys.add(item.idempotencyKey);
    anomalies.push(item);
    allEvidence.push(...item.evidenceRefs);
  }

  for (const record of input.records) {
    const recKey = record.id ?? `${record.workerId}:${record.checkInAt}`;
    const baseEvidence = uniqueStrings([
      `planner_attendance_records:${recKey}`,
      record.projectId ? `planner_projects:${record.projectId}` : null,
    ]);
    allEvidence.push(...baseEvidence);

    const fraudEval = evaluateAttendanceFraudSignals(record, context);
    for (const flag of fraudEval.flags) {
      const severity = FLAG_SEVERITY_MAP[flag];
      const risk = severity === 'critical' ? 'critical' : severity === 'high' ? 'commit' : 'prepare';
      pushAnomaly({
        idempotencyKey: `hr:${flag}:${input.orgId}:${record.workerId}:${recKey}`,
        orgId: input.orgId,
        projectId: record.projectId ?? null,
        workerId: record.workerId,
        attendanceRecordId: record.id ?? null,
        anomalyCode: flag,
        severity,
        title: FLAG_TITLE_MAP[flag],
        description: fraudEval.reasons.join(' | ') || FLAG_TITLE_MAP[flag],
        metrics: {
          ...fraudEval.metrics,
          deviceId: record.deviceId ?? null,
        },
        evidenceRefs: baseEvidence,
        actionStatus: decideActionStatus(autonomy, risk, 0, approvalLimit, false, {
          actionKey: `hr_anomaly_${flag}`,
        }),
      });
    }

    const projectGeofence =
      record.projectId && input.projectGeofencesByProjectId
        ? input.projectGeofencesByProjectId[record.projectId] ?? null
        : null;

    const geofenceEval = evaluateProjectGeofence({
      attendanceRecordId: record.id ?? recKey,
      projectId: record.projectId,
      latitude: record.latitude,
      longitude: record.longitude,
      locationAccuracy: record.locationAccuracy,
      clientIsOffsite: record.clientIsOffsite,
      projectGeofence,
    });

    if (geofenceEval.status === 'offsite') {
      pushAnomaly({
        idempotencyKey: `hr:geofence_outside:${input.orgId}:${record.workerId}:${recKey}`,
        orgId: input.orgId,
        projectId: record.projectId ?? null,
        workerId: record.workerId,
        attendanceRecordId: record.id ?? null,
        anomalyCode: 'geofence_outside',
        severity: geofenceEval.spoofAttemptDetected ? 'high' : 'medium',
        title: geofenceEval.spoofAttemptDetected
          ? 'Absensi Di Luar Geofence (Klaim Klien Ditolak Server)'
          : 'Absensi Di Luar Radius Geofence Proyek',
        description: `Jarak ${geofenceEval.distanceMeters}m melebihi radius ${geofenceEval.effectiveRadiusMeters}m.`,
        metrics: {
          distanceMeters: geofenceEval.distanceMeters,
          effectiveRadiusMeters: geofenceEval.effectiveRadiusMeters,
          spoofAttemptDetected: geofenceEval.spoofAttemptDetected,
        },
        evidenceRefs: geofenceEval.evidenceRefs,
        actionStatus: decideActionStatus(autonomy, 'prepare', 0, approvalLimit, false, {
          actionKey: 'hr_anomaly_geofence_outside',
        }),
      });
    } else if (geofenceEval.status === 'gps_low_accuracy') {
      pushAnomaly({
        idempotencyKey: `hr:gps_low_accuracy:${input.orgId}:${record.workerId}:${recKey}`,
        orgId: input.orgId,
        projectId: record.projectId ?? null,
        workerId: record.workerId,
        attendanceRecordId: record.id ?? null,
        anomalyCode: 'gps_low_accuracy',
        severity: 'medium',
        title: 'Akurasi GPS Rendah Saat Absensi',
        description: `Akurasi GPS ${record.locationAccuracy}m melewati ambang ${MAX_TRUSTED_GPS_ACCURACY_METERS}m.`,
        metrics: {
          locationAccuracyMeters: record.locationAccuracy ?? null,
          distanceMeters: geofenceEval.distanceMeters,
        },
        evidenceRefs: geofenceEval.evidenceRefs,
        actionStatus: decideActionStatus(autonomy, 'prepare', 0, approvalLimit, false, {
          actionKey: 'hr_anomaly_gps_low_accuracy',
        }),
      });
    } else if (geofenceEval.status === 'offline_no_gps' && record.projectId) {
      pushAnomaly({
        idempotencyKey: `hr:offline_no_gps:${input.orgId}:${record.workerId}:${recKey}`,
        orgId: input.orgId,
        projectId: record.projectId,
        workerId: record.workerId,
        attendanceRecordId: record.id ?? null,
        anomalyCode: 'offline_no_gps',
        severity: 'medium',
        title: 'Absensi Offline Tanpa Koordinat GPS',
        description: 'Absensi tercatat tanpa latitude/longitude; butuh verifikasi mandor/HR.',
        metrics: {
          projectId: record.projectId,
        },
        evidenceRefs: geofenceEval.evidenceRefs,
        actionStatus: decideActionStatus(autonomy, 'prepare', 0, approvalLimit, false, {
          actionKey: 'hr_anomaly_offline_no_gps',
        }),
      });
    }

    const checkInMs = Date.parse(record.checkInAt);
    if (!record.checkOutAt && Number.isFinite(checkInMs) && Number.isFinite(refMs)) {
      const elapsedHours = (refMs - checkInMs) / 3_600_000;
      if (elapsedHours >= thresholdHours) {
        pushAnomaly({
          idempotencyKey: `hr:missing_checkout:${input.orgId}:${record.workerId}:${recKey}`,
          orgId: input.orgId,
          projectId: record.projectId ?? null,
          workerId: record.workerId,
          attendanceRecordId: record.id ?? null,
          anomalyCode: 'missing_checkout',
          severity: 'medium',
          title: 'Belum Check-Out Melewati Batas Jam Kerja',
          description: `Check-in sejak ${record.checkInAt} belum ditutup (${roundTwo(elapsedHours)} jam).`,
          metrics: {
            elapsedHours: roundTwo(elapsedHours),
            thresholdHours,
          },
          evidenceRefs: baseEvidence,
          actionStatus: decideActionStatus(autonomy, 'prepare', 0, approvalLimit, false, {
            actionKey: 'hr_anomaly_missing_checkout',
          }),
        });
      }
    }
  }

  const countsByCode = emptyCountsByCode();
  const countsBySeverity: Record<HrSeverity, number> = { low: 0, medium: 0, high: 0, critical: 0 };
  for (const item of anomalies) {
    countsByCode[item.anomalyCode] += 1;
    countsBySeverity[item.severity] += 1;
  }

  return {
    ok: true,
    anomalies,
    countsByCode,
    countsBySeverity,
    requiresOwnerReviewCount: anomalies.filter((a) => a.actionStatus === 'draft').length,
    evidenceRefs: uniqueStrings(allEvidence),
  };
}

export interface BuildHrPayrollDraftInput {
  orgId: string;
  periodMonth: string;
  attendanceSplits: AttendanceProjectSplitInput[];
  officeEmployees?: OfficeEmployeePayrollInput[];
  rateHistory: CompensationRateRecord[];
  laborPolicy: LaborPolicy;
  statutoryConfig?: PayrollStatutoryConfig | null;
  kasbonBalanceByWorker?: Record<string, number>;
  bonRequestIdsByWorker?: Record<string, string[]>;
  autonomy?: Autonomy;
  approvalLimitRupiah?: number;
  dailyCapRupiah?: number | null;
  dailyUsedRupiah?: number;
}

export interface HrPayrollWorkerDraftLine {
  workerId: string;
  workerName: string;
  grossPayRupiah: number;
  kasbonOpeningRupiah: number;
  kasbonDeductedRupiah: number;
  netCashPayableRupiah: number;
  kasbonSettlement: KasbonSettlementResult;
  evidenceRefs: string[];
}

export type HrPayrollDraftResult =
  | {
      ok: false;
      status: 'perlu_data';
      actionKey: 'payroll_final';
      actionStatus: 'draft';
      reason: string;
      validationErrors: string[];
      missingQuestions: string[];
      missingWorkers: Array<{ workerId: string; workerName: string; role: string; question: string }>;
      evidenceRefs: string[];
    }
  | {
      ok: true;
      status: 'draft_ready';
      actionKey: 'payroll_final';
      actionStatus: ActionStatus;
      periodMonth: string;
      grossTotalRupiah: number;
      kasbonDeductionTotalRupiah: number;
      netPayableTotalRupiah: number;
      workers: HrPayrollWorkerDraftLine[];
      ledgerLines: AccruedJournalLine[];
      balanced: boolean;
      evidenceRefs: string[];
    };

/** Menyusun draft payroll berbasis absensi aktual; selalu mengembalikan draft (Aturan Besi #4) dan menolak estimasi saat tarif hilang. */
export function buildHrPayrollDraftFromAttendance(
  input: BuildHrPayrollDraftInput,
): HrPayrollDraftResult {
  const autonomy: Autonomy = input.autonomy ?? 'L1';
  const approvalLimit = input.approvalLimitRupiah ?? 0;

  const daily = buildDailyProjectLaborAccruals(
    input.attendanceSplits,
    input.rateHistory,
    input.laborPolicy,
  );

  const office =
    input.officeEmployees && input.officeEmployees.length > 0
      ? buildOfficeMonthlyPayrollAccrual(
          input.officeEmployees,
          input.periodMonth,
          input.rateHistory,
          input.statutoryConfig,
        )
      : null;

  const splitRefs = input.attendanceSplits.map((s) =>
    s.id ? `planner_attendance_project_splits:${s.id}` : `planner_attendance_project_splits:${s.workerId}:${s.workDate}`,
  );
  const policyRef = `planner_org_labor_policies:${input.orgId}`;
  const rateRefs = input.rateHistory
    .filter((r) => Boolean(r.id))
    .map((r) => `planner_member_compensation:${r.id}`);
  const officeRefs = (input.officeEmployees ?? []).map((e) => `planner_org_members:${e.employeeId}`);

  if (daily.status !== 'ready' || (office && office.status !== 'ready')) {
    const validationErrors = [...daily.validationErrors, ...(office?.validationErrors ?? [])];
    const missingQuestions = uniqueStrings([
      ...daily.missingRateQuestions,
      ...(office?.missingRateQuestions ?? []),
    ]);
    const officePresentIds = new Set((office?.entries ?? []).map((e) => e.employeeId));
    const missingOfficeWorkers = (input.officeEmployees ?? [])
      .filter((e) => !officePresentIds.has(e.employeeId))
      .map((e, idx) => ({
        workerId: e.employeeId,
        workerName: e.employeeName ?? e.employeeId,
        role: e.role,
        question:
          office?.missingRateQuestions[idx] ??
          `Tarif kompensasi pegawai ${e.employeeName ?? e.employeeId} belum diatur.`,
      }));
    const missingWorkers = [
      ...daily.missingRateSplits.map((m) => ({
        workerId: m.workerId,
        workerName: m.workerName,
        role: m.role,
        question: m.question,
      })),
      ...missingOfficeWorkers,
    ];

    return {
      ok: false,
      status: 'perlu_data',
      actionKey: 'payroll_final',
      actionStatus: 'draft',
      reason:
        validationErrors.length > 0
          ? 'Validasi data absensi atau kebijakan tenaga kerja belum lengkap.'
          : 'Kompensasi pekerja/pegawai belum diatur; agen dilarang mengira nominal gaji.',
      validationErrors,
      missingQuestions,
      missingWorkers,
      evidenceRefs: uniqueStrings([policyRef, ...splitRefs, ...officeRefs, ...rateRefs]),
    };
  }

  const workerMap = new Map<
    string,
    { workerName: string; gross: number; evidence: string[] }
  >();

  for (const entry of daily.entries) {
    const prev = workerMap.get(entry.workerId) ?? {
      workerName: entry.workerName,
      gross: 0,
      evidence: [],
    };
    prev.gross += toRupiah(entry.totalWageRupiah);
    prev.evidence.push(
      entry.splitId
        ? `planner_attendance_project_splits:${entry.splitId}`
        : `planner_attendance_project_splits:${entry.workerId}:${entry.workDate}`,
      `planner_projects:${entry.projectId}`,
    );
    workerMap.set(entry.workerId, prev);
  }

  if (office) {
    for (const entry of office.entries) {
      const prev = workerMap.get(entry.employeeId) ?? {
        workerName: entry.employeeName,
        gross: 0,
        evidence: [],
      };
      prev.gross += toRupiah(entry.grossSalaryRupiah);
      prev.evidence.push(`planner_org_members:${entry.employeeId}`);
      workerMap.set(entry.employeeId, prev);
    }
  }

  const workers: HrPayrollWorkerDraftLine[] = [];
  let grossTotalRupiah = 0;
  let kasbonDeductionTotalRupiah = 0;
  let netPayableTotalRupiah = 0;
  const bonRefs: string[] = [];

  for (const [workerId, info] of workerMap.entries()) {
    const openingKasbon = Math.max(0, toRupiah(input.kasbonBalanceByWorker?.[workerId] ?? 0));
    const settlement = computeKasbonSettlement(
      openingKasbon,
      info.gross,
      input.laborPolicy.maxKasbonDeductionPct,
    );
    const workerBonRefs = (input.bonRequestIdsByWorker?.[workerId] ?? []).map(
      (id) => `planner_bon_requests:${id}`,
    );
    bonRefs.push(...workerBonRefs);

    grossTotalRupiah += info.gross;
    kasbonDeductionTotalRupiah += settlement.deductedAmount;
    netPayableTotalRupiah += settlement.netCashPayout;

    workers.push({
      workerId,
      workerName: info.workerName,
      grossPayRupiah: info.gross,
      kasbonOpeningRupiah: settlement.openingKasbonBalance,
      kasbonDeductedRupiah: settlement.deductedAmount,
      netCashPayableRupiah: settlement.netCashPayout,
      kasbonSettlement: settlement,
      evidenceRefs: uniqueStrings([...info.evidence, policyRef, ...workerBonRefs]),
    });
  }

  const ledgerLines: AccruedJournalLine[] = [
    ...daily.ledgerLines,
    ...(office?.ledgerLines ?? []),
  ];
  const balanced = ledgerLines.length === 0 || linesAreBalanced(ledgerLines);

  // Aturan Besi #4: payroll_final TIDAK PERNAH otonom bahkan pada level L3.
  const actionStatus = decideActionStatus(
    autonomy,
    'critical',
    netPayableTotalRupiah,
    approvalLimit,
    balanced,
    {
      actionKey: 'payroll_final',
      dailyCapRupiah: input.dailyCapRupiah,
      dailyUsedRupiah: input.dailyUsedRupiah,
    },
  );

  return {
    ok: true,
    status: 'draft_ready',
    actionKey: 'payroll_final',
    actionStatus,
    periodMonth: input.periodMonth,
    grossTotalRupiah,
    kasbonDeductionTotalRupiah,
    netPayableTotalRupiah,
    workers,
    ledgerLines,
    balanced,
    evidenceRefs: uniqueStrings([policyRef, ...splitRefs, ...officeRefs, ...rateRefs, ...bonRefs]),
  };
}

export interface EvaluateBonRequestControlInput {
  bonId: string;
  orgId: string;
  workerId: string;
  requestedAmountRupiah: number;
  existingKasbonBalanceRupiah: number;
  monthlyBasePayRupiah: number | null | undefined;
  maxKasbonDeductionPct: number;
  autonomy?: Autonomy;
  approvalLimitRupiah?: number;
  dailyCapRupiah?: number | null;
  dailyUsedRupiah?: number;
}

export type BonRequestControlResult =
  | {
      ok: false;
      status: 'perlu_data';
      allowed: false;
      actionStatus: 'draft';
      reason: string;
      evidenceRefs: string[];
    }
  | {
      ok: true;
      status: 'approved_candidate' | 'limit_exceeded';
      allowed: boolean;
      actionStatus: ActionStatus;
      maxAllowedKasbonRupiah: number;
      projectedKasbonRupiah: number;
      anomaly: HrAnomalyItem | null;
      evidenceRefs: string[];
    };

/** Evaluasi kontrol batas kasbon pekerja berdasarkan kebijakan organisasi sebelum persetujuan/eksekusi. */
export function evaluateBonRequestControl(
  input: EvaluateBonRequestControlInput,
): BonRequestControlResult {
  const evidenceRefs = uniqueStrings([
    `planner_bon_requests:${input.bonId}`,
    `planner_org_labor_policies:${input.orgId}`,
    `planner_member_compensation:${input.workerId}`,
  ]);

  if (
    input.monthlyBasePayRupiah == null ||
    !Number.isFinite(input.monthlyBasePayRupiah) ||
    input.monthlyBasePayRupiah <= 0
  ) {
    return {
      ok: false,
      status: 'perlu_data',
      allowed: false,
      actionStatus: 'draft',
      reason: 'Gaji pokok atau tarif dasar pekerja belum tersedia untuk menghitung plafon kasbon.',
      evidenceRefs,
    };
  }

  const basePay = toRupiah(input.monthlyBasePayRupiah);
  const existing = Math.max(0, toRupiah(input.existingKasbonBalanceRupiah));
  const requested = Math.max(0, toRupiah(input.requestedAmountRupiah));
  const pct = Number.isFinite(input.maxKasbonDeductionPct)
    ? Math.min(100, Math.max(0, input.maxKasbonDeductionPct))
    : 0;
  const maxAllowedKasbonRupiah = Math.round((basePay * pct) / 100);
  const projectedKasbonRupiah = existing + requested;
  const exceeded = requested <= 0 || projectedKasbonRupiah > maxAllowedKasbonRupiah;

  const autonomy: Autonomy = input.autonomy ?? 'L1';
  const approvalLimit = input.approvalLimitRupiah ?? 0;

  if (exceeded) {
    const anomaly: HrAnomalyItem = {
      idempotencyKey: `hr:bon_limit_exceeded:${input.orgId}:${input.workerId}:${input.bonId}`,
      orgId: input.orgId,
      projectId: null,
      workerId: input.workerId,
      attendanceRecordId: null,
      anomalyCode: 'bon_limit_exceeded',
      severity: 'high',
      title: 'Pengajuan Kasbon Melebihi Plafon Kebijakan',
      description: `Total kasbon Rp ${projectedKasbonRupiah.toLocaleString('id-ID')} melebihi batas ${pct}% (Rp ${maxAllowedKasbonRupiah.toLocaleString('id-ID')}).`,
      metrics: {
        requestedAmountRupiah: requested,
        existingKasbonBalanceRupiah: existing,
        projectedKasbonRupiah,
        maxAllowedKasbonRupiah,
        maxKasbonDeductionPct: pct,
      },
      evidenceRefs,
      actionStatus: 'draft',
    };
    return {
      ok: true,
      status: 'limit_exceeded',
      allowed: false,
      actionStatus: 'draft',
      maxAllowedKasbonRupiah,
      projectedKasbonRupiah,
      anomaly,
      evidenceRefs,
    };
  }

  const actionStatus = decideActionStatus(
    autonomy,
    'commit',
    requested,
    approvalLimit,
    true,
    {
      actionKey: 'bon_approval',
      dailyCapRupiah: input.dailyCapRupiah,
      dailyUsedRupiah: input.dailyUsedRupiah,
    },
  );

  return {
    ok: true,
    status: 'approved_candidate',
    allowed: true,
    actionStatus,
    maxAllowedKasbonRupiah,
    projectedKasbonRupiah,
    anomaly: null,
    evidenceRefs,
  };
}
