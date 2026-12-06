import { describe, expect, it } from 'vitest';
import {
  buildHrPayrollDraftFromAttendance,
  detectAttendanceAnomalies,
  evaluateBonRequestControl,
  evaluateProjectGeofence,
  filterHrdRecordsByRole,
  type HrdWorkerPayRecord,
  type ProjectGeofence,
} from '@agent-core/hrAgent';
import { linesAreBalanced } from '../../../../packages/domain/src/journal.ts';

const ORG_ID = 'org-a6-test';
const PROJECT_A = 'proj-a6-alpha';
const PROJECT_GEOFENCE: ProjectGeofence = {
  projectId: PROJECT_A,
  latitude: -6.2,
  longitude: 106.816666,
  radiusMeters: 100,
};

describe('hrAgent: geofence anti-spoof & validation', () => {
  it('marks inside when coordinate is within configured project radius', () => {
    const res = evaluateProjectGeofence({
      attendanceRecordId: 'att-1',
      projectId: PROJECT_A,
      latitude: -6.2002,
      longitude: 106.816666,
      locationAccuracy: 15,
      clientIsOffsite: false,
      projectGeofence: PROJECT_GEOFENCE,
    });

    expect(res.status).toBe('inside');
    expect(res.serverIsOffsite).toBe(false);
    expect(res.spoofAttemptDetected).toBe(false);
    expect(res.distanceMeters).toBeLessThanOrEqual(100);
    expect(res.evidenceRefs).toEqual([
      'planner_attendance_records:att-1',
      `planner_projects:${PROJECT_A}`,
    ]);
  });

  it('overrides spoofed clientIsOffsite=false when coordinate is outside geofence', () => {
    const res = evaluateProjectGeofence({
      attendanceRecordId: 'att-2',
      projectId: PROJECT_A,
      latitude: -6.203,
      longitude: 106.816666,
      locationAccuracy: 10,
      clientIsOffsite: false,
      projectGeofence: PROJECT_GEOFENCE,
    });

    expect(res.status).toBe('offsite');
    expect(res.serverIsOffsite).toBe(true);
    expect(res.spoofAttemptDetected).toBe(true);
    expect(res.distanceMeters).toBeGreaterThan(300);
    expect(res.evidenceRefs.length).toBe(2);
  });

  it('flags gps_low_accuracy, offline_no_gps, and not_configured cleanly', () => {
    const lowAcc = evaluateProjectGeofence({
      attendanceRecordId: 'att-low',
      projectId: PROJECT_A,
      latitude: -6.2001,
      longitude: 106.816666,
      locationAccuracy: 180,
      projectGeofence: PROJECT_GEOFENCE,
    });
    expect(lowAcc.status).toBe('gps_low_accuracy');

    const offline = evaluateProjectGeofence({
      attendanceRecordId: 'att-offline',
      projectId: PROJECT_A,
      latitude: null,
      longitude: null,
      projectGeofence: PROJECT_GEOFENCE,
    });
    expect(offline.status).toBe('offline_no_gps');
    expect(offline.distanceMeters).toBeNull();

    const unconfigured = evaluateProjectGeofence({
      attendanceRecordId: 'att-none',
      projectId: 'proj-unconfigured',
      latitude: -6.2,
      longitude: 106.816666,
      projectGeofence: null,
    });
    expect(unconfigured.status).toBe('not_configured');
  });
});

describe('hrAgent: attendance anomaly detection', () => {
  it('detects buddy punch, impossible jump, reused photo, abnormal hours, geofence outside, gps low accuracy, offline no gps, and missing checkout', () => {
    const res = detectAttendanceAnomalies({
      orgId: ORG_ID,
      projectGeofencesByProjectId: { [PROJECT_A]: PROJECT_GEOFENCE },
      authorizedSharedDeviceIds: ['dev-mandor-approved'],
      knownPhotoHashes: ['dup-hash-xyz'],
      referenceTimeIso: '2026-12-06T23:00:00+07:00',
      missingCheckoutHoursThreshold: 14,
      historicalRecords: [
        {
          id: 'hist-1',
          orgId: ORG_ID,
          workerId: 'w-peer',
          projectId: PROJECT_A,
          deviceId: 'dev-personal-1',
          checkInAt: '2026-12-06T08:00:00+07:00',
          latitude: -6.2,
          longitude: 106.816666,
        },
        {
          id: 'hist-jump',
          orgId: ORG_ID,
          workerId: 'w-jump',
          projectId: PROJECT_A,
          checkInAt: '2026-12-06T08:00:00+07:00',
          latitude: -6.2,
          longitude: 106.816666,
        },
      ],
      records: [
        {
          // Buddy punch + geofence outside + reused photo + missing checkout (>14h)
          id: 'rec-buddy-offsite',
          orgId: ORG_ID,
          workerId: 'w-1',
          projectId: PROJECT_A,
          deviceId: 'dev-personal-1',
          checkInAt: '2026-12-06T08:03:00+07:00',
          checkOutAt: null,
          latitude: -6.204,
          longitude: 106.816666,
          locationAccuracy: 12,
          clientIsOffsite: false,
          photoSha256: 'dup-hash-xyz',
        },
        {
          // Shared mandor device approved -> should NOT raise buddy_punch_suspected
          id: 'rec-mandor-a',
          orgId: ORG_ID,
          workerId: 'w-2',
          projectId: PROJECT_A,
          deviceId: 'dev-mandor-approved',
          isSharedMandorDevice: true,
          sharedDeviceApproved: true,
          checkInAt: '2026-12-06T08:05:00+07:00',
          checkOutAt: '2026-12-06T17:00:00+07:00',
          latitude: -6.2001,
          longitude: 106.816666,
          locationAccuracy: 15,
        },
        {
          // Companion on approved mandor device + abnormal work hours (18h)
          id: 'rec-mandor-b',
          orgId: ORG_ID,
          workerId: 'w-3',
          projectId: PROJECT_A,
          deviceId: 'dev-mandor-approved',
          isSharedMandorDevice: true,
          sharedDeviceApproved: true,
          checkInAt: '2026-12-06T08:06:00+07:00',
          checkOutAt: '2026-12-07T02:06:00+07:00',
          reportedWorkHours: 18,
          latitude: -6.2001,
          longitude: 106.816666,
          locationAccuracy: 20,
        },
        {
          // Impossible location jump (Jakarta -> Bandung in 10 mins)
          id: 'rec-jump',
          orgId: ORG_ID,
          workerId: 'w-jump',
          projectId: PROJECT_A,
          checkInAt: '2026-12-06T08:10:00+07:00',
          checkOutAt: '2026-12-06T17:00:00+07:00',
          latitude: -6.9175,
          longitude: 107.6191,
          locationAccuracy: 15,
        },
        {
          // Low GPS accuracy
          id: 'rec-low-gps',
          orgId: ORG_ID,
          workerId: 'w-4',
          projectId: PROJECT_A,
          checkInAt: '2026-12-06T08:15:00+07:00',
          checkOutAt: '2026-12-06T17:00:00+07:00',
          latitude: -6.2001,
          longitude: 106.816666,
          locationAccuracy: 220,
        },
        {
          // Offline no GPS
          id: 'rec-offline',
          orgId: ORG_ID,
          workerId: 'w-5',
          projectId: PROJECT_A,
          checkInAt: '2026-12-06T08:20:00+07:00',
          checkOutAt: '2026-12-06T17:00:00+07:00',
          latitude: null,
          longitude: null,
        },
      ],
    });

    expect(res.ok).toBe(true);
    expect(res.countsByCode.buddy_punch_suspected).toBe(1);
    expect(res.countsByCode.geofence_outside).toBeGreaterThanOrEqual(2);
    expect(res.countsByCode.reused_photo_hash).toBe(1);
    expect(res.countsByCode.missing_checkout).toBe(1);
    expect(res.countsByCode.abnormal_work_hours).toBe(1);
    expect(res.countsByCode.impossible_location_jump).toBe(2);
    expect(res.countsByCode.gps_low_accuracy).toBe(1);
    expect(res.countsByCode.offline_no_gps).toBe(1);

    // Ensure approved shared mandor device records did not trigger buddy_punch_suspected
    const mandorBuddy = res.anomalies.filter(
      (a) => (a.workerId === 'w-2' || a.workerId === 'w-3') && a.anomalyCode === 'buddy_punch_suspected',
    );
    expect(mandorBuddy).toHaveLength(0);

    for (const anomaly of res.anomalies) {
      expect(anomaly.evidenceRefs.length).toBeGreaterThanOrEqual(1);
      expect(anomaly.idempotencyKey.startsWith('hr:')).toBe(true);
    }
  });
});

describe('hrAgent: attendance-based payroll draft & bon control', () => {
  const laborPolicy = {
    standardWorkDaysPerMonth: 25,
    standardHoursPerDay: 8,
    overtimeMultiplier: 1.5,
    maxKasbonDeductionPct: 30,
  };

  it('builds balanced payroll draft from attendance splits + kasbon cap, and always stays draft even at L3 (Aturan Besi #4)', () => {
    const result = buildHrPayrollDraftFromAttendance({
      orgId: ORG_ID,
      periodMonth: '2026-12',
      autonomy: 'L3',
      approvalLimitRupiah: 100_000_000,
      dailyCapRupiah: 500_000_000,
      attendanceSplits: [
        {
          id: 'split-1',
          workerId: 'w-tukang-1',
          workerName: 'Budi Tukang',
          partyId: 'party-w-1',
          role: 'tukang',
          projectId: PROJECT_A,
          projectName: 'Renovasi Kemang',
          workDate: '2026-12-06',
          dayFraction: 1,
          overtimeHours: 0,
        },
      ],
      officeEmployees: [
        {
          employeeId: 'emp-admin-1',
          employeeName: 'Sari Admin',
          partyId: 'party-emp-1',
          role: 'admin_proyek',
          prorateFactor: 1,
          allowancesRupiah: 500_000,
        },
      ],
      rateHistory: [
        {
          id: 'comp-w-1',
          workerId: 'w-tukang-1',
          rateType: 'daily',
          rateRupiah: 200_000,
          effectiveFrom: '2026-01-01',
        },
        {
          id: 'comp-emp-1',
          workerId: 'emp-admin-1',
          rateType: 'monthly',
          rateRupiah: 5_000_000,
          effectiveFrom: '2026-01-01',
        },
      ],
      laborPolicy,
      kasbonBalanceByWorker: {
        'w-tukang-1': 100_000, // 30% of 200_000 = max 60_000 deduction
      },
      bonRequestIdsByWorker: {
        'w-tukang-1': ['bon-1'],
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.status).toBe('draft_ready');
    expect(result.actionKey).toBe('payroll_final');
    // Aturan Besi #4: even L3 MUST stay draft!
    expect(result.actionStatus).toBe('draft');
    expect(result.balanced).toBe(true);
    expect(linesAreBalanced(result.ledgerLines)).toBe(true);

    const tukang = result.workers.find((w) => w.workerId === 'w-tukang-1');
    expect(tukang?.grossPayRupiah).toBe(200_000);
    expect(tukang?.kasbonDeductedRupiah).toBe(60_000);
    expect(tukang?.netCashPayableRupiah).toBe(140_000);

    const admin = result.workers.find((w) => w.workerId === 'emp-admin-1');
    expect(admin?.grossPayRupiah).toBe(5_500_000);
    expect(result.grossTotalRupiah).toBe(5_700_000);
    expect(result.kasbonDeductionTotalRupiah).toBe(60_000);
    expect(result.netPayableTotalRupiah).toBe(5_640_000);
    expect(result.evidenceRefs.length).toBeGreaterThanOrEqual(4);
  });

  it('returns perlu_data when worker compensation is missing (no guessed salary)', () => {
    const result = buildHrPayrollDraftFromAttendance({
      orgId: ORG_ID,
      periodMonth: '2026-12',
      attendanceSplits: [
        {
          id: 'split-missing',
          workerId: 'w-unrated',
          workerName: 'Pekerja Tanpa Tarif',
          partyId: 'party-w-unrated',
          role: 'kenek',
          projectId: PROJECT_A,
          workDate: '2026-12-06',
          dayFraction: 1,
        },
      ],
      rateHistory: [],
      laborPolicy,
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.status).toBe('perlu_data');
    expect(result.actionStatus).toBe('draft');
    expect(result.missingWorkers.length).toBe(1);
    expect(result.evidenceRefs.length).toBeGreaterThanOrEqual(2);
  });

  it('enforces kasbon policy ceiling and blocks excess requests with bon_limit_exceeded anomaly', () => {
    const missing = evaluateBonRequestControl({
      bonId: 'bon-missing',
      orgId: ORG_ID,
      workerId: 'w-1',
      requestedAmountRupiah: 500_000,
      existingKasbonBalanceRupiah: 0,
      monthlyBasePayRupiah: null,
      maxKasbonDeductionPct: 30,
    });
    expect(missing.ok).toBe(false);
    expect(missing.status).toBe('perlu_data');
    expect(missing.allowed).toBe(false);

    const exceeded = evaluateBonRequestControl({
      bonId: 'bon-over',
      orgId: ORG_ID,
      workerId: 'w-1',
      requestedAmountRupiah: 1_200_000,
      existingKasbonBalanceRupiah: 500_000,
      monthlyBasePayRupiah: 4_000_000, // 30% cap = 1_200_000, projected = 1_700_000
      maxKasbonDeductionPct: 30,
      autonomy: 'L2',
      approvalLimitRupiah: 5_000_000,
    });
    expect(exceeded.ok).toBe(true);
    if (!exceeded.ok) throw new Error('expected ok=true');
    expect(exceeded.status).toBe('limit_exceeded');
    expect(exceeded.allowed).toBe(false);
    expect(exceeded.actionStatus).toBe('draft');
    expect(exceeded.anomaly?.anomalyCode).toBe('bon_limit_exceeded');
    expect(exceeded.anomaly?.evidenceRefs.length).toBe(3);

    const withinLimit = evaluateBonRequestControl({
      bonId: 'bon-ok',
      orgId: ORG_ID,
      workerId: 'w-1',
      requestedAmountRupiah: 600_000,
      existingKasbonBalanceRupiah: 400_000,
      monthlyBasePayRupiah: 4_000_000, // projected 1_000_000 <= 1_200_000
      maxKasbonDeductionPct: 30,
      autonomy: 'L1',
      approvalLimitRupiah: 5_000_000,
    });
    expect(withinLimit.ok).toBe(true);
    if (!withinLimit.ok) throw new Error('expected ok=true');
    expect(withinLimit.status).toBe('approved_candidate');
    expect(withinLimit.allowed).toBe(true);
    expect(withinLimit.actionStatus).toBe('draft'); // L1 always draft
  });

  it('redacts sensitive salary fields from peer workers and mandor via filterHrdRecordsByRole', () => {
    const records: HrdWorkerPayRecord[] = [
      {
        id: 'pay-1',
        orgId: ORG_ID,
        workerId: 'w-1',
        workerName: 'Budi',
        projectId: PROJECT_A,
        workDate: '2026-12-06',
        dayFraction: 1,
        dailyRate: 200_000,
        grossSalary: 200_000,
        netSalary: 180_000,
        kasbonBalance: 100_000,
      },
      {
        id: 'pay-2',
        orgId: ORG_ID,
        workerId: 'w-2',
        workerName: 'Andi',
        projectId: PROJECT_A,
        workDate: '2026-12-06',
        dayFraction: 1,
        dailyRate: 250_000,
        grossSalary: 250_000,
        netSalary: 250_000,
        kasbonBalance: 0,
      },
    ];

    const workerView = filterHrdRecordsByRole(
      { userId: 'w-1', orgId: ORG_ID, role: 'worker' },
      records,
    );
    expect(workerView.records).toHaveLength(1);
    expect(workerView.records[0]?.workerId).toBe('w-1');

    const mandorView = filterHrdRecordsByRole(
      { userId: 'mandor-1', orgId: ORG_ID, role: 'mandor', teamWorkerIds: ['w-1', 'w-2'] },
      records,
    );
    expect(mandorView.records).toHaveLength(2);
    expect(mandorView.redactedRecordCount).toBe(2);
    expect(mandorView.records[0]?.grossSalary).toBeNull();
    expect(mandorView.records[0]?.netSalary).toBeNull();
  });
});
