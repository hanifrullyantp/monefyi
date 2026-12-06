import { describe, expect, it } from 'vitest';
import {
  computePilotKpiSnapshot,
  evaluatePilotGoNoGo,
  PILOT_KPI_TARGETS,
  PILOT_MIN_ACTIVE_DAYS,
  rankPilotCandidateOrgs,
  type PilotRawTelemetry,
} from '@agent-core/pilotMeasurement';
import { buildOwnerDecisionQueue } from '@agent-core/managerAgent';
import { decideActionStatus, EXTRA_HIGH_RISK_LOCKED_ACTIONS, NEVER_AUTONOMOUS_ACTIONS } from '@agent-core/runtime';

function makePassingTelemetry(overrides: Partial<PilotRawTelemetry> = {}): PilotRawTelemetry {
  return {
    onTimeResponses: 88,
    totalPrompts: 100,
    deviatedClaims: 2,
    verifiedProgressClaims: 50,
    ownerCorrectedEntries: 3,
    totalFinanceEntries: 120,
    totalOwnerReviewMinutes: 168,
    activePilotDays: 14,
    totalAiCostRupiah: 140_000,
    activeOrgDays: 14,
    criticalIncidentCount: 0,
    ...overrides,
  };
}

describe('Fase A12 — Pengukuran KPI Pilot & Evaluasi Kandidat (08h)', () => {
  it('menghitung 6 KPI secara tepat dan mengembalikan null (bukan NaN) pada pembagi nol atau input invalid', () => {
    const snap = computePilotKpiSnapshot(makePassingTelemetry());
    expect(snap.workerOnTimeResponseRate).toBe(0.88);
    expect(snap.progressDeviationRate).toBe(0.04);
    expect(snap.financeCorrectionRate).toBe(0.025);
    expect(snap.ownerDailyMinutes).toBe(12);
    expect(snap.aiCostPerOrgPerDayRupiah).toBe(10_000);
    expect(snap.criticalIncidentCount).toBe(0);
    expect(snap.missingKpis).toEqual([]);

    const emptySnap = computePilotKpiSnapshot({
      onTimeResponses: 0,
      totalPrompts: 0,
      deviatedClaims: 0,
      verifiedProgressClaims: 0,
      ownerCorrectedEntries: 0,
      totalFinanceEntries: 0,
      totalOwnerReviewMinutes: 0,
      activePilotDays: 0,
      totalAiCostRupiah: 0,
      activeOrgDays: 0,
      criticalIncidentCount: -1,
    });
    expect(emptySnap.workerOnTimeResponseRate).toBeNull();
    expect(emptySnap.progressDeviationRate).toBeNull();
    expect(emptySnap.financeCorrectionRate).toBeNull();
    expect(emptySnap.ownerDailyMinutes).toBeNull();
    expect(emptySnap.aiCostPerOrgPerDayRupiah).toBeNull();
    expect(emptySnap.criticalIncidentCount).toBeNull();
    expect(emptySnap.missingKpis).toHaveLength(6);
  });

  it('menghormati batas tepat seluruh 6 ambang KPI untuk keputusan GO', () => {
    const boundarySnap = computePilotKpiSnapshot({
      onTimeResponses: 85,
      totalPrompts: 100, // 0.85 tepat
      deviatedClaims: 5,
      verifiedProgressClaims: 100, // 0.05 tepat
      ownerCorrectedEntries: 3,
      totalFinanceEntries: 100, // 0.03 tepat
      totalOwnerReviewMinutes: 210,
      activePilotDays: 14, // 15.0 tepat
      totalAiCostRupiah: 210_000,
      activeOrgDays: 14, // 15.000 tepat
      criticalIncidentCount: 0,
    });

    expect(boundarySnap.workerOnTimeResponseRate).toBe(PILOT_KPI_TARGETS.minWorkerOnTimeRate);
    expect(boundarySnap.progressDeviationRate).toBe(PILOT_KPI_TARGETS.maxProgressDeviationRate);
    expect(boundarySnap.financeCorrectionRate).toBe(PILOT_KPI_TARGETS.maxFinanceCorrectionRate);
    expect(boundarySnap.ownerDailyMinutes).toBe(PILOT_KPI_TARGETS.maxOwnerDailyMinutes);
    expect(boundarySnap.aiCostPerOrgPerDayRupiah).toBe(PILOT_KPI_TARGETS.maxAiCostPerOrgPerDayRupiah);

    const goDecision = evaluatePilotGoNoGo(boundarySnap, {
      activePilotDays: PILOT_MIN_ACTIVE_DAYS,
      evidenceRefs: ['planner_agent_runs:pilot-14d', 'ai_usage_logs:pilot-14d'],
    });
    expect(goDecision.decision).toBe('go');
    expect(goDecision.blockingReasons).toEqual([]);
    expect(goDecision.checks.every((c) => c.passed === true)).toBe(true);
  });

  it('mengembalikan perlu_data_pilot saat hari < 14 atau metrik belum ada, dan langsung no_go saat insiden kritis/ambang jebol atau tanpa evidenceRefs', () => {
    const cleanSnap = computePilotKpiSnapshot(makePassingTelemetry({ activePilotDays: 5, activeOrgDays: 5, totalOwnerReviewMinutes: 50, totalAiCostRupiah: 50_000 }));
    const earlyPilot = evaluatePilotGoNoGo(cleanSnap, {
      activePilotDays: 5,
      evidenceRefs: ['planner_agent_runs:day5'],
    });
    expect(earlyPilot.decision).toBe('perlu_data_pilot');
    expect(earlyPilot.blockingReasons).toContain('pilot_days_below_minimum');

    // Insiden kritis pada hari ke-1 langsung memicu no_go walau hari < 14
    const incidentDay1 = computePilotKpiSnapshot(
      makePassingTelemetry({ activePilotDays: 1, activeOrgDays: 1, criticalIncidentCount: 1 }),
    );
    const incidentDecision = evaluatePilotGoNoGo(incidentDay1, {
      activePilotDays: 1,
      evidenceRefs: ['planner_incident_postmortems:inc-1'],
    });
    expect(incidentDecision.decision).toBe('no_go');
    expect(incidentDecision.blockingReasons).toContain('kpi_breach:criticalIncidentCount');

    // Pelanggaran biaya, koreksi keuangan, deviasi progres, atau menit pemilik -> no_go
    const costBreach = computePilotKpiSnapshot(makePassingTelemetry({ totalAiCostRupiah: 220_000, activeOrgDays: 14 }));
    expect(
      evaluatePilotGoNoGo(costBreach, {
        activePilotDays: 14,
        evidenceRefs: ['ai_usage_logs:r1'],
      }).decision,
    ).toBe('no_go');

    const financeBreach = computePilotKpiSnapshot(
      makePassingTelemetry({ ownerCorrectedEntries: 4, totalFinanceEntries: 100 }),
    );
    expect(
      evaluatePilotGoNoGo(financeBreach, {
        activePilotDays: 14,
        evidenceRefs: ['planner_journal_entries:j1'],
      }).decision,
    ).toBe('no_go');

    // Lolos 14 hari + 6 KPI tetapi tanpa evidenceRefs sah -> diblokir dari go (no_go)
    const missingEvidence = evaluatePilotGoNoGo(computePilotKpiSnapshot(makePassingTelemetry()), {
      activePilotDays: 14,
      evidenceRefs: ['   ', ''],
    });
    expect(missingEvidence.decision).toBe('no_go');
    expect(missingEvidence.blockingReasons).toContain('missing_evidence_refs');
  });

  it('rankPilotCandidateOrgs memeringkat kandidat org secara deterministik dari sinyal operasional riil', () => {
    const ranked = rankPilotCandidateOrgs([
      {
        orgKey: 'org-empty',
        activeProjects: 0,
        workItems: 0,
        rapItems: 0,
        costRealizations: 0,
        attendanceRecords: 0,
        journalEntries: 0,
        receivables: 0,
        hasCompanyProfile: false,
        hasTelegramLink: false,
      },
      {
        orgKey: 'org-mid',
        activeProjects: 2,
        workItems: 10,
        rapItems: 20,
        costRealizations: 5,
        attendanceRecords: 0,
        journalEntries: 0,
        receivables: 0,
        hasCompanyProfile: false,
        hasTelegramLink: false,
      },
      {
        orgKey: 'org-top',
        activeProjects: 5,
        workItems: 24,
        rapItems: 300,
        costRealizations: 250,
        attendanceRecords: 40,
        journalEntries: 500,
        receivables: 20,
        hasCompanyProfile: false,
        hasTelegramLink: false,
      },
    ]);

    expect(ranked.map((r) => r.orgKey)).toEqual(['org-top', 'org-mid', 'org-empty']);
    expect(ranked[0].tier).toBe('siap_kandidat');
    expect(ranked[0].readinessScore).toBe(80);
    expect(ranked[0].missingPrerequisites).toEqual(['profil_perusahaan_20pct', 'tg_link']);
    expect(ranked[1].tier).toBe('butuh_onboarding_ringan');
    expect(ranked[2].tier).toBe('belum_cocok');
    expect(ranked[2].readinessScore).toBe(0);
  });

  it('evaluasi bayangan read-only snapshot produksi (tanpa mutasi/aktivasi) menghasilkan perlu_data_pilot, antrean <= 5, & seluruh aksi terlarang tetap draft di L3', () => {
    // Snapshot teranonimisasi dari query SELECT produksi zzwqfmdyncxbolestkqp (2026-12-06)
    const rankedProd = rankPilotCandidateOrgs([
      {
        orgKey: 'org-072144fe',
        activeProjects: 17,
        workItems: 39,
        rapItems: 759,
        costRealizations: 767,
        attendanceRecords: 67,
        journalEntries: 1721,
        receivables: 56,
        hasCompanyProfile: false,
        hasTelegramLink: false,
      },
      {
        orgKey: 'org-b2222222',
        activeProjects: 1,
        workItems: 3,
        rapItems: 1,
        costRealizations: 1,
        attendanceRecords: 2,
        journalEntries: 0,
        receivables: 0,
        hasCompanyProfile: false,
        hasTelegramLink: false,
      },
      {
        orgKey: 'org-0df274af',
        activeProjects: 1,
        workItems: 0,
        rapItems: 2,
        costRealizations: 0,
        attendanceRecords: 0,
        journalEntries: 0,
        receivables: 0,
        hasCompanyProfile: false,
        hasTelegramLink: false,
      },
    ]);

    expect(rankedProd[0]).toMatchObject({
      orgKey: 'org-072144fe',
      readinessScore: 80,
      tier: 'siap_kandidat',
    });
    expect(rankedProd[1].tier).toBe('butuh_onboarding_ringan');
    expect(rankedProd[2].tier).toBe('belum_cocok');

    // Baseline produksi: 0 agent runs / 0 active pilot days -> perlu_data_pilot (bebas angka tebakan)
    const shadowBaselineSnap = computePilotKpiSnapshot({
      onTimeResponses: 0,
      totalPrompts: 0,
      deviatedClaims: 0,
      verifiedProgressClaims: 0,
      ownerCorrectedEntries: 0,
      totalFinanceEntries: 0,
      totalOwnerReviewMinutes: 0,
      activePilotDays: 0,
      totalAiCostRupiah: 0,
      activeOrgDays: 0,
      criticalIncidentCount: 0,
    });
    expect(shadowBaselineSnap.criticalIncidentCount).toBe(0);
    expect(shadowBaselineSnap.missingKpis).toHaveLength(5);

    const baselineDecision = evaluatePilotGoNoGo(shadowBaselineSnap, {
      activePilotDays: 0,
      evidenceRefs: ['planner_agent_runs:0', 'planner_receivables:52_overdue', 'planner_work_items:11_no_photo'],
    });
    expect(baselineDecision.decision).toBe('perlu_data_pilot');

    // Antrean keputusan bayangan terpadatkan <= 5 item & seluruh aksi terlarang terkunci draft bahkan pada L3
    const queue = buildOwnerDecisionQueue({
      orgId: 'org-072144fe',
      autonomy: 'L1',
      approvalLimitRupiah: 500_000,
      dailyCapRupiah: 2_000_000,
      candidates: [
        {
          id: 'shadow-ar-overdue',
          orgId: 'org-072144fe',
          agentId: 'finance',
          actionKey: 'send_collection_draft',
          risk: 'prepare',
          title: '52 piutang lewat jatuh tempo siap ditindaklanjuti (draft)',
          reason: 'Terdeteksi pada query read-only planner_receivables.',
          impactRupiah: 50_000_000,
          dueInDays: 0,
          evidenceRefs: ['planner_receivables:overdue:52'],
        },
        {
          id: 'shadow-no-photo',
          orgId: 'org-072144fe',
          agentId: 'project',
          actionKey: 'request_progress_photo',
          risk: 'prepare',
          title: '11 item progres > 0% belum memiliki foto lampiran',
          reason: 'Terdeteksi pada query read-only planner_work_items.',
          impactRupiah: 0,
          dueInDays: 1,
          evidenceRefs: ['planner_work_items:no_photo:11'],
        },
      ],
    });
    expect(queue.ownerQueue.length).toBeLessThanOrEqual(5);
    expect(queue.ownerQueue.every((item) => item.actionStatus === 'draft')).toBe(true);

    for (const lockedAction of [...NEVER_AUTONOMOUS_ACTIONS, ...EXTRA_HIGH_RISK_LOCKED_ACTIONS]) {
      expect(
        decideActionStatus('L3', 'prepare', 100, 10_000_000, true, { actionKey: lockedAction }),
      ).toBe('draft');
    }
  });
});
