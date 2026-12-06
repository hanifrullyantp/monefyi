/**
 * Mesin pengukuran KPI Pilot & evaluasi kesiapan kandidat org (Fase A12 / 08h).
 * 100% deterministik, ES2020-aman (tanpa replaceAll), bebas angka tebakan/NaN.
 */

export const PILOT_MIN_ACTIVE_DAYS = 14;

export const PILOT_KPI_TARGETS = {
  minWorkerOnTimeRate: 0.85,
  maxProgressDeviationRate: 0.05,
  maxFinanceCorrectionRate: 0.03,
  maxOwnerDailyMinutes: 15,
  maxAiCostPerOrgPerDayRupiah: 15_000,
  maxCriticalIncidents: 0,
} as const;

export type PilotRawTelemetry = {
  onTimeResponses: number;
  totalPrompts: number;
  deviatedClaims: number;
  verifiedProgressClaims: number;
  ownerCorrectedEntries: number;
  totalFinanceEntries: number;
  totalOwnerReviewMinutes: number;
  activePilotDays: number;
  totalAiCostRupiah: number;
  activeOrgDays: number;
  criticalIncidentCount: number;
};

export type PilotKpiSnapshot = {
  workerOnTimeResponseRate: number | null;
  progressDeviationRate: number | null;
  financeCorrectionRate: number | null;
  ownerDailyMinutes: number | null;
  aiCostPerOrgPerDayRupiah: number | null;
  criticalIncidentCount: number | null;
  missingKpis: string[];
};

export type PilotKpiCheck = {
  key:
    | 'workerOnTimeResponseRate'
    | 'progressDeviationRate'
    | 'financeCorrectionRate'
    | 'ownerDailyMinutes'
    | 'aiCostPerOrgPerDayRupiah'
    | 'criticalIncidentCount';
  actual: number | null;
  targetDescription: string;
  passed: boolean | null;
};

export type PilotGoNoGoDecision = {
  decision: 'go' | 'no_go' | 'perlu_data_pilot';
  checks: PilotKpiCheck[];
  blockingReasons: string[];
  evidenceRefs: string[];
};

export type PilotOrgReadinessInput = {
  orgKey: string;
  activeProjects: number;
  workItems: number;
  rapItems: number;
  costRealizations: number;
  attendanceRecords: number;
  journalEntries: number;
  receivables: number;
  hasCompanyProfile: boolean;
  hasTelegramLink: boolean;
};

export type PilotOrgCandidateScore = {
  orgKey: string;
  readinessScore: number;
  tier: 'siap_kandidat' | 'butuh_onboarding_ringan' | 'belum_cocok';
  signalsPresent: string[];
  missingPrerequisites: string[];
};

function isFiniteNonNeg(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

function floor4(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.floor(val * 10000) / 10000;
}

function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

function safeRate(numerator: number, denominator: number): number | null {
  if (!isFiniteNonNeg(numerator) || !isFiniteNonNeg(denominator) || denominator <= 0) {
    return null;
  }
  if (numerator > denominator) {
    return null;
  }
  return floor4(numerator / denominator);
}

/**
 * Menghitung 6 KPI pilot dari telemetri SQL/operasional mentah.
 * Pembagi nol atau angka tidak valid menghasilkan null + tercatat pada missingKpis.
 */
export function computePilotKpiSnapshot(raw: PilotRawTelemetry): PilotKpiSnapshot {
  const missingKpis: string[] = [];

  const workerOnTimeResponseRate = safeRate(raw.onTimeResponses, raw.totalPrompts);
  if (workerOnTimeResponseRate === null) missingKpis.push('workerOnTimeResponseRate');

  const progressDeviationRate = safeRate(raw.deviatedClaims, raw.verifiedProgressClaims);
  if (progressDeviationRate === null) missingKpis.push('progressDeviationRate');

  const financeCorrectionRate = safeRate(raw.ownerCorrectedEntries, raw.totalFinanceEntries);
  if (financeCorrectionRate === null) missingKpis.push('financeCorrectionRate');

  const ownerDailyMinutes =
    isFiniteNonNeg(raw.totalOwnerReviewMinutes) && isFiniteNonNeg(raw.activePilotDays) && raw.activePilotDays > 0
      ? round2(raw.totalOwnerReviewMinutes / raw.activePilotDays)
      : null;
  if (ownerDailyMinutes === null) missingKpis.push('ownerDailyMinutes');

  const aiCostPerOrgPerDayRupiah =
    isFiniteNonNeg(raw.totalAiCostRupiah) && isFiniteNonNeg(raw.activeOrgDays) && raw.activeOrgDays > 0
      ? Math.ceil(raw.totalAiCostRupiah / raw.activeOrgDays)
      : null;
  if (aiCostPerOrgPerDayRupiah === null) missingKpis.push('aiCostPerOrgPerDayRupiah');

  const criticalIncidentCount =
    typeof raw.criticalIncidentCount === 'number'
    && Number.isInteger(raw.criticalIncidentCount)
    && raw.criticalIncidentCount >= 0
      ? raw.criticalIncidentCount
      : null;
  if (criticalIncidentCount === null) missingKpis.push('criticalIncidentCount');

  return {
    workerOnTimeResponseRate,
    progressDeviationRate,
    financeCorrectionRate,
    ownerDailyMinutes,
    aiCostPerOrgPerDayRupiah,
    criticalIncidentCount,
    missingKpis,
  };
}

/**
 * Mengevaluasi keputusan go / no_go / perlu_data_pilot secara ketat berdasarkan 6 KPI,
 * minimal hari pilot aktif (default 14 hari), dan kelengkapan evidenceRefs.
 */
export function evaluatePilotGoNoGo(
  snapshot: PilotKpiSnapshot,
  opts: { activePilotDays: number; minPilotDays?: number; evidenceRefs: readonly string[] },
): PilotGoNoGoDecision {
  const minPilotDays =
    typeof opts.minPilotDays === 'number' && Number.isFinite(opts.minPilotDays) && opts.minPilotDays > 0
      ? opts.minPilotDays
      : PILOT_MIN_ACTIVE_DAYS;

  const validRefs = Array.isArray(opts.evidenceRefs)
    ? opts.evidenceRefs.filter((ref): ref is string => typeof ref === 'string' && ref.trim().length > 0)
    : [];

  const checks: PilotKpiCheck[] = [
    {
      key: 'workerOnTimeResponseRate',
      actual: snapshot.workerOnTimeResponseRate,
      targetDescription: '>= 85%',
      passed:
        snapshot.workerOnTimeResponseRate === null
          ? null
          : snapshot.workerOnTimeResponseRate >= PILOT_KPI_TARGETS.minWorkerOnTimeRate,
    },
    {
      key: 'progressDeviationRate',
      actual: snapshot.progressDeviationRate,
      targetDescription: '<= 5%',
      passed:
        snapshot.progressDeviationRate === null
          ? null
          : snapshot.progressDeviationRate <= PILOT_KPI_TARGETS.maxProgressDeviationRate,
    },
    {
      key: 'financeCorrectionRate',
      actual: snapshot.financeCorrectionRate,
      targetDescription: '<= 3%',
      passed:
        snapshot.financeCorrectionRate === null
          ? null
          : snapshot.financeCorrectionRate <= PILOT_KPI_TARGETS.maxFinanceCorrectionRate,
    },
    {
      key: 'ownerDailyMinutes',
      actual: snapshot.ownerDailyMinutes,
      targetDescription: '<= 15 menit/hari',
      passed:
        snapshot.ownerDailyMinutes === null
          ? null
          : snapshot.ownerDailyMinutes <= PILOT_KPI_TARGETS.maxOwnerDailyMinutes,
    },
    {
      key: 'aiCostPerOrgPerDayRupiah',
      actual: snapshot.aiCostPerOrgPerDayRupiah,
      targetDescription: '<= Rp 15.000/org/hari',
      passed:
        snapshot.aiCostPerOrgPerDayRupiah === null
          ? null
          : snapshot.aiCostPerOrgPerDayRupiah <= PILOT_KPI_TARGETS.maxAiCostPerOrgPerDayRupiah,
    },
    {
      key: 'criticalIncidentCount',
      actual: snapshot.criticalIncidentCount,
      targetDescription: '= 0 insiden kritis',
      passed:
        snapshot.criticalIncidentCount === null
          ? null
          : snapshot.criticalIncidentCount <= PILOT_KPI_TARGETS.maxCriticalIncidents,
    },
  ];

  const hardBreaches: string[] = [];
  for (const chk of checks) {
    if (chk.passed === false) {
      hardBreaches.push('kpi_breach:' + chk.key);
    }
  }

  const blockingReasons: string[] = [...hardBreaches];
  const hasValidDays = isFiniteNonNeg(opts.activePilotDays) && opts.activePilotDays >= minPilotDays;
  if (!hasValidDays) {
    blockingReasons.push('pilot_days_below_minimum');
  }
  if (snapshot.missingKpis.length > 0) {
    blockingReasons.push('missing_kpi_data:' + snapshot.missingKpis.join(','));
  }
  if (validRefs.length === 0) {
    blockingReasons.push('missing_evidence_refs');
  }

  // Insiden kritis atau KPI melewati ambang batas langsung memicu no_go walau hari pilot < 14
  if (hardBreaches.length > 0) {
    return {
      decision: 'no_go',
      checks,
      blockingReasons,
      evidenceRefs: validRefs,
    };
  }

  // Belum cukup hari pilot atau data KPI masih kosong
  if (!hasValidDays || snapshot.missingKpis.length > 0) {
    return {
      decision: 'perlu_data_pilot',
      checks,
      blockingReasons,
      evidenceRefs: validRefs,
    };
  }

  // Hari & KPI lengkap, tetapi tanpa evidenceRefs yang sah -> tolak go
  if (validRefs.length === 0) {
    return {
      decision: 'no_go',
      checks,
      blockingReasons,
      evidenceRefs: validRefs,
    };
  }

  return {
    decision: 'go',
    checks,
    blockingReasons: [],
    evidenceRefs: validRefs,
  };
}

/**
 * Memberi peringkat deterministik (0-100) kesiapan organisasi kandidat pilot dari sinyal operasional read-only.
 */
export function rankPilotCandidateOrgs(orgs: readonly PilotOrgReadinessInput[]): PilotOrgCandidateScore[] {
  const scored = (orgs ?? []).map((org): PilotOrgCandidateScore => {
    let score = 0;
    const signalsPresent: string[] = [];
    const missingPrerequisites: string[] = [];

    if (org.activeProjects > 0) {
      score += 15;
      signalsPresent.push('proyek_aktif:' + org.activeProjects);
    } else {
      missingPrerequisites.push('proyek_aktif');
    }

    if (org.workItems > 0) {
      score += 15;
      signalsPresent.push('work_items:' + org.workItems);
    } else {
      missingPrerequisites.push('work_items');
    }

    if (org.rapItems > 0) {
      score += 10;
      signalsPresent.push('rap_items:' + org.rapItems);
    } else {
      missingPrerequisites.push('rap_items');
    }

    if (org.costRealizations > 0) {
      score += 10;
      signalsPresent.push('realisasi_biaya:' + org.costRealizations);
    } else {
      missingPrerequisites.push('realisasi_biaya');
    }

    if (org.attendanceRecords > 0) {
      score += 10;
      signalsPresent.push('absensi:' + org.attendanceRecords);
    } else {
      missingPrerequisites.push('absensi');
    }

    if (org.journalEntries > 0) {
      score += 15;
      signalsPresent.push('jurnal:' + org.journalEntries);
    } else {
      missingPrerequisites.push('jurnal');
    }

    if (org.receivables > 0) {
      score += 5;
      signalsPresent.push('piutang:' + org.receivables);
    }

    if (org.hasCompanyProfile) {
      score += 10;
      signalsPresent.push('profil_perusahaan');
    } else {
      missingPrerequisites.push('profil_perusahaan_20pct');
    }

    if (org.hasTelegramLink) {
      score += 10;
      signalsPresent.push('telegram_terhubung');
    } else {
      missingPrerequisites.push('tg_link');
    }

    const tier: PilotOrgCandidateScore['tier'] =
      score >= 65 && org.activeProjects > 0 && org.journalEntries > 0
        ? 'siap_kandidat'
        : score >= 35 && org.activeProjects > 0
          ? 'butuh_onboarding_ringan'
          : 'belum_cocok';

    return {
      orgKey: org.orgKey,
      readinessScore: score,
      tier,
      signalsPresent,
      missingPrerequisites,
    };
  });

  return scored.sort((a, b) => {
    if (b.readinessScore !== a.readinessScore) {
      return b.readinessScore - a.readinessScore;
    }
    return a.orgKey.localeCompare(b.orgKey);
  });
}
