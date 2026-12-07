import { describe, expect, it } from 'vitest';
import { runBusinessAudit, type BusinessAuditSnapshot } from '@agent-core/businessAuditor';
import {
  applyStepDirectiveAndComputeDiff,
  buildPlanFromFindings,
  CLASS_A_ALLOWLIST_TOOLS,
  clusterFindingsDeterministic,
  executePlanBatchPure,
  PLAN_REQUEST_BUDGET,
  PLAN_STAGES,
  validateStepAgainstRegistryAndPolicy,
  type ExecutableStepInput,
} from '@agent-core/planOrchestrator';

function makeMessyFixture(): BusinessAuditSnapshot {
  return {
    orgId: 'org-fix-d3',
    todayIso: '2026-12-07',
    projects: [
      {
        id: 'proj-a',
        name: 'Renovasi Ruko Kemang',
        client_name: '',
        planned_start: '2026-10-01',
        planned_end: '2026-11-15',
        status: 'active',
        progress_pct: 55,
        total_budget: 150_000_000,
        total_spent: 95_000_000, // selisih turunan vs realisasi 50jt
        total_received: 75_000_000,
        updated_at: '2026-11-10T08:00:00Z',
      },
    ],
    workItems: [
      { id: 'wi-1', project_id: 'proj-a', name: 'Pekerjaan Dinding', weight: 0, progress_pct: 40, status: 'in_progress' },
    ],
    rapItems: [{ id: 'rap-1', project_id: 'proj-a', name: 'Material Dinding', quantity: 100, unit_price: 400_000 }],
    costRealizations: [
      {
        id: 'cr-1',
        project_id: 'proj-a',
        rap_item_id: 'rap-1',
        date: '2026-12-01',
        description: 'Bata ringan 10 kubik',
        total_amount: 50_000_000,
        receipt_url: 'https://storage.local/nota.jpg',
        party_id: null,
      },
    ],
    dailyLogs: [],
    projectIncomes: [{ id: 'inc-1', project_id: 'proj-a', date: '2026-11-01', amount: 75_000_000 }],
    receivables: [
      {
        id: 'rec-1',
        debtor_name: 'PT Kemang Jaya',
        amount: 60_000_000,
        paid_amount: 10_000_000,
        due_date: '2026-11-01',
        status: 'overdue',
        party_id: null,
      },
    ],
    payables: [],
    journalEntries: [{ id: 'j-1', entry_date: '2026-12-01', total_amount: 50_000_000 }],
    journalLines: [
      { id: 'jl-1', journal_id: 'j-1', account_id: 'acc-beban', debit: 50_000_000, credit: 0 },
      { id: 'jl-2', journal_id: 'j-1', account_id: 'acc-kas', debit: 0, credit: 48_000_000 }, // jurnal tidak seimbang!
    ],
    financeAccounts: [{ id: 'acc-kas', type: 'asset', category: 'cash', name: 'Kas Besar', current_balance: 50_000_000 }],
    parties: [],
    orgMembers: [{ id: 'mem-1', user_id: 'u-1', role: 'worker', status: 'active', position: 'Mandor', phone: '0812', bank_account: '999', last_active_at: '2026-11-25T00:00:00Z' }],
    attendanceRecords: [{ id: 'att-1', user_id: 'u-1', type: 'checkin', recorded_at: '2026-11-25T08:00:00Z', is_offsite: true, geofence_status: 'outside' }],
    payrollEntries: [{ id: 'pay-1', user_id: 'u-1', period_month: '2026-12-01', days_present: 1, base_amount: 3_000_000, bonus_amount: 0, deduction_amount: 0, net_amount: 3_500_000 }],
    bonRequests: [],
    purchaseRequisitions: [],
    purchaseOrders: [],
    purchaseReceipts: [],
    clientPortalTokens: [{ id: 'tok-1', project_id: 'proj-a', client_name: 'PT Kemang', expires_at: '2026-11-30' }],
    csTickets: [],
    estimations: [],
  };
}

describe('planOrchestrator (D3 & D6 Backend)', () => {
  it('defines 6 resumable plan stages and request budget <= 60', () => {
    expect(PLAN_STAGES).toEqual(['pindai', 'akar_masalah', 'urutan', 'langkah_agen', 'validasi', 'finalisasi']);
    expect(PLAN_REQUEST_BUDGET).toBeLessThanOrEqual(60);
  });

  it('orders steps by dependency rank, forces 29 locked intents to Class B, and emits Class D limitations for gaps', () => {
    const audit = runBusinessAudit(makeMessyFixture());
    const clusters = clusterFindingsDeterministic(audit.findings);
    expect(clusters.length).toBeGreaterThan(3);

    const plan = buildPlanFromFindings({
      findings: audit.findings,
      health: audit.health,
      clusterSummaries: {
        penagihan_piutang_terlambat: { explanation: 'Piutang tertunggak 36 hari.', reviewStatus: 'ok' },
        integritas_absensi_sdm: { explanation: 'Kelompok gagal LLM -> ditandai perlu ditinjau', reviewStatus: 'perlu_ditinjau' },
      },
      role: 'owner',
    });

    // Pastikan kelompok yang gagal LLM ditandai perlu_ditinjau tanpa menggagalkan seluruh rencana
    const flaggedCluster = plan.clusters.find((c) => c.rootCauseKey === 'integritas_absensi_sdm');
    expect(flaggedCluster?.reviewStatus).toBe('perlu_ditinjau');
    expect(plan.steps.length).toBeGreaterThanOrEqual(5);

    // Pastikan setiap langkah punya seq unik berurutan & acyclic dependsOnSeqs
    plan.steps.forEach((s, i) => {
      expect(s.seq).toBe(i + 1);
      expect(s.evidenceRefs.length).toBeGreaterThan(0);
      for (const depSeq of s.dependsOnSeqs) {
        expect(depSeq).toBeLessThan(s.seq);
      }
    });

    // Pastikan Kelas A hanya memakai allowlist reversible
    const classASteps = plan.steps.filter((s) => s.fixClass === 'A_otomatis_reversible');
    expect(classASteps.length).toBeGreaterThan(0);
    for (const s of classASteps) {
      expect(CLASS_A_ALLOWLIST_TOOLS as readonly string[]).toContain(s.toolName);
    }

    // Pastikan intent terkunci (payroll_final) dipaksa Kelas B & memerlukan persetujuan
    const payrollStep = plan.steps.find((s) => s.intent === 'payroll_final');
    expect(payrollStep).toBeDefined();
    expect(payrollStep?.fixClass).toBe('B_draf_persetujuan');
    expect(payrollStep?.risk).toBe('kritis');
    expect(payrollStep?.requiresApproval).toBe(true);

    // Pastikan jurnal tidak seimbang / master pihak kosong menghasilkan Kelas D & Keluhan Sistem
    const classDSteps = plan.steps.filter((s) => s.fixClass === 'D_keterbatasan_sistem');
    expect(classDSteps.length).toBeGreaterThan(0);
    expect(plan.limitations.length).toBeGreaterThan(0);
    expect(plan.untouchedItems.some((u) => /jurnal/i.test(u.title))).toBe(true);

    // Uji langsung guard 29 intent terlarang (contoh: dividen atau hapus_data meskipun dicoba sebagai Kelas A)
    const lockedRes = validateStepAgainstRegistryAndPolicy({
      ownerAgent: 'keuangan',
      domain: 'keuangan',
      title: 'Bagi dividen',
      description: 'Uji guard',
      findingKeys: ['k1'],
      rootCauseKey: 'penagihan_piutang_terlambat',
      fixClass: 'A_otomatis_reversible',
      risk: 'sedang',
      rupiahImpact: 10_000_000,
      toolName: 'dividen',
      intent: 'dividen',
      params: {},
      verification: 'cek',
      rollbackNote: 'tidak ada',
      status: 'disetujui',
      requiresApproval: false,
      kanbanColumn: 'direncanakan',
      evidenceRefs: ['planner_projects:p1'],
    });
    expect(lockedRes.step.fixClass).toBe('B_draf_persetujuan');
    expect(lockedRes.step.risk).toBe('kritis');
    expect(lockedRes.step.status).toBe('diusulkan');
    expect(lockedRes.step.lockedReason).toContain('Intent terkunci');
  });

  it('computes diff and flags nominal changes when owner edits a step with directive', () => {
    const rev = applyStepDirectiveAndComputeDiff(
      {
        title: 'Draf tagihan PT Kemang',
        description: 'Buat draf tagihan',
        fixClass: 'B_draf_persetujuan',
        rupiahImpact: 50_000_000,
        params: { total_rupiah: 50_000_000, text: 'Siapkan draf tagihan PT Kemang', note: 'Termin 2' },
        intent: 'terima_piutang',
        toolName: 'prepare_entry',
      },
      {
        directive: 'Tagih bertahap 25 juta minggu ini',
        newParams: { total_rupiah: 25_000_000 },
      },
    );
    expect(rev.ok).toBe(true);
    if (rev.ok) {
      expect(rev.nominalChanged).toBe(true);
      expect(rev.diffs.some((d) => d.field === 'params.total_rupiah')).toBe(true);
      expect(rev.updatedDescription).toContain('Arahan pemilik');
    }
  });

  it('executePlanBatchPure respects dependency order, skips dependents on mid-failure, stays idempotent, obeys killSwitch, pausedAgents, 429 & locked-intent approval', async () => {
    const baseSteps: ExecutableStepInput[] = [
      {
        id: 's1',
        seq: 1,
        ownerAgent: 'proyek',
        title: 'Langkah 1 gagal',
        fixClass: 'A_otomatis_reversible',
        risk: 'rendah',
        rupiahImpact: 0,
        toolName: 'recalc_project_derived_totals',
        intent: 'recalc_project_derived_totals',
        params: { project_id: 'proj-a' },
        dependsOnStepIds: [],
        status: 'disetujui',
        approvedBy: 'owner-1',
        idempotencyKey: 'k-1',
      },
      {
        id: 's2',
        seq: 2,
        ownerAgent: 'proyek',
        title: 'Langkah 2 dependen langkah 1',
        fixClass: 'A_otomatis_reversible',
        risk: 'rendah',
        rupiahImpact: 0,
        toolName: 'create_field_followup_task',
        intent: 'create_field_followup_task',
        params: {},
        dependsOnStepIds: ['s1'],
        status: 'disetujui',
        approvedBy: 'owner-1',
        idempotencyKey: 'k-2',
      },
      {
        id: 's3',
        seq: 3,
        ownerAgent: 'cs',
        title: 'Langkah 3 independen CS',
        fixClass: 'A_otomatis_reversible',
        risk: 'rendah',
        rupiahImpact: 0,
        toolName: 'mark_portal_token_expired',
        intent: 'mark_portal_token_expired',
        params: {},
        dependsOnStepIds: [],
        status: 'disetujui',
        approvedBy: 'owner-1',
        idempotencyKey: 'k-3',
      },
      {
        id: 's4',
        seq: 4,
        ownerAgent: 'keuangan',
        title: 'Langkah 4 dividen tanpa approvedBy',
        fixClass: 'B_draf_persetujuan',
        risk: 'kritis',
        rupiahImpact: 5_000_000,
        toolName: 'prepare_entry',
        intent: 'dividen',
        params: {},
        dependsOnStepIds: [],
        status: 'disetujui',
        approvedBy: null,
        idempotencyKey: 'k-4',
      },
    ];

    // 1. Mid-plan failure: s1 gagal -> s2 dilewati, s3 tetap jalan, s4 ditolak tanpa approvedBy
    const calls: string[] = [];
    const res1 = await executePlanBatchPure({
      planId: 'plan-1',
      steps: baseSteps,
      killSwitch: false,
      pausedAgents: [],
      dailyCapRupiah: 20_000_000,
      dailyUsedRupiah: 0,
      runner: async (step) => {
        calls.push(step.id);
        if (step.id === 's1') return { ok: false, criticalError: true, errorMessage: 'DB timeout' };
        return { ok: true, beforeState: { a: 1 }, afterState: { a: 2 } };
      },
    });
    expect(calls).toEqual(['s1', 's3']);
    expect(res1.stepUpdates.find((u) => u.stepId === 's1')?.nextStatus).toBe('gagal');
    expect(res1.stepUpdates.find((u) => u.stepId === 's2')?.nextStatus).toBe('dilewati');
    expect(res1.stepUpdates.find((u) => u.stepId === 's3')?.nextStatus).toBe('selesai');
    expect(res1.stepUpdates.find((u) => u.stepId === 's4')?.nextStatus).toBe('dilewati');
    expect(res1.autoDemoteRecommended).toBe(true);
    expect(res1.planStatus).toBe('sebagian');

    // 2. Idempotency: jalankan ulang k-3 tidak memanggil runner lagi
    const replayCalls: string[] = [];
    await executePlanBatchPure({
      planId: 'plan-1',
      steps: [baseSteps[2]],
      killSwitch: false,
      pausedAgents: [],
      dailyCapRupiah: 20_000_000,
      dailyUsedRupiah: 0,
      alreadyExecutedKeys: new Set(['k-3']),
      runner: async (step) => {
        replayCalls.push(step.id);
        return { ok: true };
      },
    });
    expect(replayCalls).toEqual([]);

    // 3. Kill switch menghentikan seketika
    const ksRes = await executePlanBatchPure({
      planId: 'plan-1',
      steps: [baseSteps[2]],
      killSwitch: true,
      pausedAgents: [],
      dailyCapRupiah: null,
      dailyUsedRupiah: 0,
      runner: async () => ({ ok: true }),
    });
    expect(ksRes.haltReason).toBe('kill_switch');
    expect(ksRes.planStatus).toBe('dijeda');
    expect(ksRes.executedCount).toBe(0);

    // 4. Paused agent ('cs') melewati langkah CS tanpa mengeksekusi
    const pausedRes = await executePlanBatchPure({
      planId: 'plan-1',
      steps: [baseSteps[2]],
      killSwitch: false,
      pausedAgents: ['cs'],
      dailyCapRupiah: null,
      dailyUsedRupiah: 0,
      runner: async () => ({ ok: true }),
    });
    expect(pausedRes.pausedAgentSkippedCount).toBe(1);
    expect(pausedRes.executedCount).toBe(0);

    // 5. 429 quota exceeded menjeda rencana bersih
    const quotaRes = await executePlanBatchPure({
      planId: 'plan-1',
      steps: [baseSteps[2]],
      killSwitch: false,
      pausedAgents: [],
      dailyCapRupiah: null,
      dailyUsedRupiah: 0,
      runner: async () => ({ ok: false, quotaExceeded: true }),
    });
    expect(quotaRes.haltReason).toBe('quota_exceeded');
    expect(quotaRes.planStatus).toBe('dijeda');
  });
});
