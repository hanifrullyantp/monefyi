import { describe, expect, it } from 'vitest';
import {
  LEGACY_PLACEHOLDER_REPORT_BODY,
  auditBriefEvidenceIntegrity,
  buildOwnerDecisionQueue,
  detectCrossSpecialistConflicts,
  generateDailyBrief,
  generateWeeklyBrief,
  recordOwnerRejectionMemory,
  synthesizeBlackboardAndDedupeTasks,
  type OwnerDecisionCandidate,
} from '@agent-core/managerAgent';
import {
  NEVER_AUTONOMOUS_ACTIONS,
  resolveToolRiskAndAmount,
} from '@agent-core/runtime';

const ORG_A = 'org-a9-alpha';
const ORG_B = 'org-a9-beta';

describe('managerAgent: 14-day autonomous simulation & evidence integrity', () => {
  it('produces 14 unique daily briefs & 2 weekly briefs with 0 orphan numbers, <=5 owner queue/day, and 0 duplicate tasks', () => {
    const dailyBodies = new Set<string>();
    const weeklyBodies = new Set<string>();

    for (let day = 1; day <= 14; day += 1) {
      const dateStr = `2026-12-${String(day).padStart(2, '0')}`;

      // 1. Blackboard synthesis + duplicate task stress + Org B intrusion attempt
      const synthesis = synthesizeBlackboardAndDedupeTasks({
        orgId: ORG_A,
        tasks: [
          {
            id: `t-dup-1-${day}`,
            orgId: ORG_A,
            assignedAgent: 'finance',
            sopId: 'rekonsiliasi_kas',
            targetRef: `proj-1:${dateStr}`,
            status: 'pending',
            priority: 90,
            idempotencyKey: `recon:${dateStr}:proj-1`,
            title: 'Rekon kas harian',
            evidenceRefs: [`planner_v_project_cash:proj-1`],
          },
          {
            id: `t-dup-2-${day}`,
            orgId: ORG_A,
            assignedAgent: 'finance',
            sopId: 'rekonsiliasi_kas',
            targetRef: `proj-1:${dateStr}`,
            status: 'pending',
            priority: 60,
            idempotencyKey: `recon:${dateStr}:proj-1`, // duplicate idempotencyKey!
            title: 'Rekon kas harian duplikat',
            evidenceRefs: [`planner_v_project_cash:proj-1`],
          },
          {
            id: `t-hr-${day}`,
            orgId: ORG_A,
            assignedAgent: 'hr',
            sopId: 'cek_absensi',
            targetRef: `att:${dateStr}`,
            status: 'pending',
            priority: 75,
            title: 'Cek absensi geofence',
            evidenceRefs: [`planner_attendance_records:att-${day}`],
          },
          {
            id: `t-org-b-${day}`,
            orgId: ORG_B,
            assignedAgent: 'project',
            sopId: 'update_progres',
            status: 'pending',
            priority: 99,
            title: 'Leak Org B',
            evidenceRefs: ['planner_projects:org-b'],
          },
        ],
      });

      expect(synthesis.dedupedDuplicatesCount).toBe(1);
      expect(synthesis.crossOrgBlockedCount).toBe(1);
      expect(synthesis.tasks).toHaveLength(2);
      expect(synthesis.tasks[0]?.priority).toBe(90);

      // 2. Owner decision queue with 10 candidates (must cap <= 5, keep never-autonomous draft)
      const candidates: OwnerDecisionCandidate[] = Array.from({ length: 10 }, (_, idx) => ({
        id: `cand-${day}-${idx}`,
        orgId: ORG_A,
        agentId: idx % 2 === 0 ? 'finance' : 'purchasing',
        actionKey: idx === 0 ? 'payroll_final' : 'create_purchase_order',
        risk: idx === 0 ? 'critical' : 'commit',
        title: `Keputusan #${idx + 1} Hari ${day}`,
        reason: `Dampak operasional hari ${day}`,
        impactRupiah: (10 - idx) * 2_000_000,
        dueInDays: idx < 2 ? 1 : 5,
        isConflict: idx === 1,
        evidenceRefs: [`planner_projects:proj-1:${day}:${idx}`],
      }));

      const queueRes = buildOwnerDecisionQueue({
        orgId: ORG_A,
        candidates,
        autonomy: 'L3',
        approvalLimitRupiah: 50_000_000,
        dailyCapRupiah: 500_000_000,
      });

      expect(queueRes.ownerQueue.length).toBeLessThanOrEqual(5);
      expect(queueRes.ownerQueue).toHaveLength(5);
      expect(queueRes.deferredQueue).toHaveLength(5);
      // Never-autonomous payroll_final stays draft even at L3
      const payrollCand = queueRes.ownerQueue.find((c) => c.actionKey === 'payroll_final');
      expect(payrollCand?.actionStatus).toBe('draft');

      // 3. Generate unique evidence-bound daily brief (evolving metrics every day)
      const briefInput = {
        orgId: ORG_A,
        reportDate: dateStr,
        projects: [
          {
            id: 'proj-1',
            orgId: ORG_A,
            name: 'Villa Kemang',
            status: 'active',
            progressPct: 30 + day * 4,
            cashBalanceRupiah: 120_000_000 - day * 3_500_000,
            rapBudgetRupiah: 500_000_000,
            realizedCostRupiah: 150_000_000 + day * 5_000_000,
          },
          {
            id: 'proj-b-leak',
            orgId: ORG_B,
            name: 'Rahasia Org B',
            status: 'active',
            progressPct: 99,
            cashBalanceRupiah: 999_000_000,
            rapBudgetRupiah: 999_000_000,
            realizedCostRupiah: 0,
          },
        ],
        receivables: [
          { id: 'ar-1', orgId: ORG_A, amountRupiah: 200_000_000, paidRupiah: day * 5_000_000, status: 'partial' },
        ],
        payables: [
          { id: 'ap-1', orgId: ORG_A, amountRupiah: 80_000_000, paidRupiah: day * 1_000_000, status: 'partial' },
        ],
        attendanceCheckInsToday: [
          { id: `att-${day}`, orgId: ORG_A, workerId: `w-${(day % 3) + 1}` },
        ],
        ownerQueueCount: queueRes.ownerQueue.length,
        ownerQueueEvidenceRefs: queueRes.ownerQueue.flatMap((q) => q.evidenceRefs),
        weeklyExtra:
          day % 7 === 0
            ? {
                progressDeltaPct: 14 + day,
                weeklySpendRupiah: 25_000_000 + day * 1_000_000,
                weeklyEvidenceRefs: [`planner_cost_realizations:week-${day}`],
              }
            : undefined,
      };

      const daily = generateDailyBrief(briefInput);
      expect(daily.ok).toBe(true);
      expect(daily.crossOrgBlockedCount).toBe(1);
      expect(daily.bodyText).not.toBe(LEGACY_PLACEHOLDER_REPORT_BODY);
      expect(JSON.stringify(daily)).not.toContain('999.000.000');

      const auditDaily = auditBriefEvidenceIntegrity(daily);
      expect(auditDaily.passed).toBe(true);
      expect(auditDaily.isPlaceholder).toBe(false);
      expect(auditDaily.metricsMissingEvidence).toHaveLength(0);
      expect(auditDaily.orphanNumericClaims).toHaveLength(0);
      dailyBodies.add(daily.bodyText);

      if (day % 7 === 0) {
        const weekly = generateWeeklyBrief(briefInput);
        expect(weekly.ok).toBe(true);
        const auditWeekly = auditBriefEvidenceIntegrity(weekly);
        expect(auditWeekly.passed).toBe(true);
        expect(auditWeekly.orphanNumericClaims).toHaveLength(0);
        weeklyBodies.add(weekly.bodyText);
      }
    }

    expect(dailyBodies.size).toBe(14);
    expect(weeklyBodies.size).toBe(2);
  });
});

describe('managerAgent: cross-specialist conflicts, rejection memory, & evidence auditor', () => {
  it('detects all 4 cross-specialist conflicts with >=2 evidence_refs and blocks Org B', () => {
    const res = detectCrossSpecialistConflicts({
      orgId: ORG_A,
      projects: [
        {
          id: 'p-1',
          orgId: ORG_A,
          name: 'Villa Kemang',
          progressPct: 80,
          realizedCostRupiah: 0, // triggers progress_vs_cost_conflict
          rapBudgetRupiah: 300_000_000,
          cashBalanceRupiah: 10_000_000,
          overdueDays: 4,
        },
        {
          id: 'p-b',
          orgId: ORG_B,
          name: 'Org B Project',
          progressPct: 90,
          realizedCostRupiah: 0,
          rapBudgetRupiah: 100_000_000,
          cashBalanceRupiah: 0,
        },
      ],
      openPos: [
        {
          id: 'po-1',
          orgId: ORG_A,
          projectId: 'p-1',
          poNumber: 'PO-901',
          totalAmountRupiah: 45_000_000, // > 10jt cash -> po_vs_cash_conflict
        },
      ],
      payrollClaims: [
        {
          id: 'pay-1',
          orgId: ORG_A,
          projectId: 'p-1',
          workerId: 'w-1',
          claimedDays: 6,
          verifiedAttendanceDays: 4,
          amountRupiah: 1_200_000,
        },
      ],
      clientPromises: [
        {
          id: 'tkt-1',
          orgId: ORG_A,
          projectId: 'p-1',
          ticketNumber: 'TKT-901',
          dueInDays: 2,
        },
      ],
    });

    expect(res.crossOrgBlockedCount).toBe(1);
    const codes = res.conflicts.map((c) => c.conflictCode);
    expect(codes).toContain('progress_vs_cost_conflict');
    expect(codes).toContain('po_vs_cash_conflict');
    expect(codes).toContain('payroll_vs_attendance_conflict');
    expect(codes).toContain('client_promise_vs_field_delay_conflict');
    for (const c of res.conflicts) {
      expect(c.evidenceRefs.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('suppresses proposals matching active owner rejection memory and drops items missing evidence', () => {
    const memory = recordOwnerRejectionMemory({
      orgId: ORG_A,
      agentId: 'purchasing',
      actionKey: 'create_purchase_order',
      patternKey: 'po:vendor_mahal_x',
      rejectionReason: 'Harga vendor X selalu 15% di atas harga pasar',
      correctionRule: 'Jangan ajukan PO ke vendor_mahal_x lagi',
      evidenceRefs: ['planner_purchase_orders:po-old-1'],
    });

    const res = buildOwnerDecisionQueue({
      orgId: ORG_A,
      memories: [memory],
      candidates: [
        {
          id: 'c-suppressed',
          orgId: ORG_A,
          agentId: 'purchasing',
          actionKey: 'create_purchase_order',
          patternKey: 'po:vendor_mahal_x',
          risk: 'commit',
          title: 'PO Vendor X',
          reason: 'Pengajuan ulang',
          impactRupiah: 20_000_000,
          evidenceRefs: ['planner_purchase_orders:po-new'],
        },
        {
          id: 'c-no-ev',
          orgId: ORG_A,
          agentId: 'finance',
          actionKey: 'catat_biaya',
          risk: 'commit',
          title: 'Tanpa Bukti',
          reason: 'Tidak punya refs',
          impactRupiah: 5_000_000,
          evidenceRefs: [],
        },
        {
          id: 'c-valid',
          orgId: ORG_A,
          agentId: 'project',
          actionKey: 'update_progres',
          risk: 'prepare',
          title: 'Valid Decision',
          reason: 'Terbukti foto',
          impactRupiah: 3_000_000,
          evidenceRefs: ['planner_work_items:wi-1'],
        },
      ],
    });

    expect(res.suppressedByMemory).toHaveLength(1);
    expect(res.rejectedMissingEvidence).toHaveLength(1);
    expect(res.ownerQueue).toHaveLength(1);
    expect(res.ownerQueue[0]?.id).toBe('c-valid');
  });

  it('returns perlu_data when org has no data and flags synthetic placeholder/orphan numbers', () => {
    const empty = generateDailyBrief({
      orgId: 'org-empty',
      reportDate: '2026-12-06',
      projects: [],
      receivables: [],
      payables: [],
    });
    expect(empty.ok).toBe(false);
    expect(empty.status).toBe('perlu_data');
    expect(auditBriefEvidenceIntegrity(empty).passed).toBe(true);

    const fakeInjected = auditBriefEvidenceIntegrity({
      ok: true,
      status: 'ready',
      reportKind: 'daily_brief',
      reportDate: '2026-12-06',
      bodyText: '[2026-12-06] Brief Pagi: Proyek Aktif 1 proyek | Angka Palsu Rp 777.000.000.',
      metrics: [
        {
          key: 'active_projects',
          label: 'Proyek Aktif',
          value: 1,
          unit: 'proyek',
          evidenceRefs: ['planner_projects:p-1'],
        },
      ],
      evidenceRefs: ['planner_projects:p-1'],
      crossOrgBlockedCount: 0,
    });
    expect(fakeInjected.passed).toBe(false);
    expect(fakeInjected.orphanNumericClaims).toContain('777.000.000');

    const placeholderAudit = auditBriefEvidenceIntegrity({
      ok: true,
      status: 'ready',
      reportKind: 'daily_brief',
      reportDate: '2026-12-06',
      bodyText: LEGACY_PLACEHOLDER_REPORT_BODY,
      metrics: [],
      evidenceRefs: ['planner_projects:p-1'],
      crossOrgBlockedCount: 0,
    });
    expect(placeholderAudit.passed).toBe(false);
    expect(placeholderAudit.isPlaceholder).toBe(true);

    // Rejects spoofed formatted dots (10.00 != 1000), NaN, 5jt abbreviation, 07:30 time, prefixed placeholder, whitespace refs
    expect(
      auditBriefEvidenceIntegrity({
        ok: true,
        status: 'ready',
        reportKind: 'daily_brief',
        reportDate: '2026-12-06',
        bodyText: '[2026-12-06] Brief Pagi: Total Kas Proyek Rp 10.00.',
        metrics: [
          { key: 'cash', label: 'Total Kas Proyek', value: 1000, unit: 'IDR', evidenceRefs: ['planner_v_project_cash:p-1'] },
        ],
        evidenceRefs: ['planner_v_project_cash:p-1'],
        crossOrgBlockedCount: 0,
      }).passed,
    ).toBe(false);

    expect(
      auditBriefEvidenceIntegrity({
        ok: true,
        status: 'ready',
        reportKind: 'daily_brief',
        reportDate: '2026-12-06',
        bodyText: '[2026-12-06] Brief Pagi: Progres NaN% jam 07:30 biaya 5jt.',
        metrics: [
          { key: 'n', label: 'A', value: 5, unit: 'x', evidenceRefs: ['   '] },
        ],
        evidenceRefs: ['   '],
        crossOrgBlockedCount: 0,
      }).passed,
    ).toBe(false);
  });

  it('enforces dailyCap accumulation in batch, case-insensitive/wildcard rejection memory, deduplication across key/no-key twins, maxItemsPerDay cap, and never-autonomous tools', () => {
    // 1. Dedupe task where one has idempotencyKey and twin does not for same targetRef
    const deduped = synthesizeBlackboardAndDedupeTasks({
      orgId: ORG_A,
      tasks: [
        {
          id: 't1',
          orgId: ORG_A,
          assignedAgent: 'finance',
          sopId: 'catat_biaya',
          targetRef: 'proj-1:2026-12-06',
          status: 'pending',
          priority: 90,
          idempotencyKey: 'k-1',
          title: 'With key',
          evidenceRefs: ['planner_projects:proj-1'],
        },
        {
          id: 't2',
          orgId: ORG_A,
          assignedAgent: 'finance',
          sopId: 'catat_biaya',
          targetRef: 'proj-1:2026-12-06',
          status: 'pending',
          priority: 50,
          idempotencyKey: null,
          title: 'Without key',
          evidenceRefs: ['planner_projects:proj-1'],
        },
      ],
    });
    expect(deduped.tasks).toHaveLength(1);
    expect(deduped.dedupedDuplicatesCount).toBe(1);

    // 2. Wildcard + case-insensitive correction memory + active=false ignored
    const memActive = recordOwnerRejectionMemory({
      orgId: ORG_A,
      agentId: 'purchasing',
      actionKey: 'Create_Purchase_Order',
      patternKey: 'PURCHASING:Create_Purchase_Order',
      rejectionReason: 'Stop auto PO',
      correctionRule: 'Always hold purchasing POs',
      evidenceRefs: ['planner_purchase_orders:po-1'],
    });
    const memInactive = {
      ...recordOwnerRejectionMemory({
        orgId: ORG_A,
        agentId: 'finance',
        actionKey: 'catat_biaya',
        patternKey: 'finance:catat_biaya',
        rejectionReason: 'Old rule',
        correctionRule: 'Ignored when inactive',
        evidenceRefs: ['planner_cost_realizations:c-1'],
      }),
      active: false,
    };

    const qRes = buildOwnerDecisionQueue({
      orgId: ORG_A,
      autonomy: 'L2',
      approvalLimitRupiah: 50_000_000,
      dailyCapRupiah: 25_000_000,
      dailyUsedRupiah: 10_000_000, // remaining daily cap = 15_000_000
      maxItemsPerDay: 99, // still clamped to 5
      memories: [memActive, memInactive],
      candidates: [
        {
          id: 'blocked-wildcard',
          orgId: ORG_A,
          agentId: 'purchasing',
          actionKey: 'create_purchase_order',
          patternKey: 'specific-vendor-pattern', // wildcard purchasing:create_purchase_order still blocks!
          risk: 'commit',
          title: 'Blocked by wildcard',
          reason: 'Should suppress',
          impactRupiah: 2_000_000,
          evidenceRefs: ['planner_purchase_orders:po-2'],
        },
        {
          id: 'a-fit-cap-1',
          orgId: ORG_A,
          agentId: 'finance',
          actionKey: 'catat_biaya', // memInactive must NOT suppress
          risk: 'commit',
          title: 'Fit cap #1',
          reason: 'Within remaining 15M',
          impactRupiah: 10_000_000, // 10M + 10M = 20M <= 25M -> approved
          evidenceRefs: ['planner_cost_realizations:c-2'],
        },
        {
          id: 'b-exceed-batch-cap-2',
          orgId: ORG_A,
          agentId: 'finance',
          actionKey: 'catat_biaya',
          risk: 'commit',
          title: 'Exceed batch cap #2',
          reason: 'Would reach 30M > 25M cap',
          impactRupiah: 10_000_000, // 20M + 10M = 30M > 25M -> must drop to draft!
          evidenceRefs: ['planner_cost_realizations:c-3'],
        },
      ],
    });

    expect(qRes.suppressedByMemory).toHaveLength(1);
    const fit1 = qRes.ownerQueue.find((x) => x.id === 'a-fit-cap-1');
    const over2 = qRes.ownerQueue.find((x) => x.id === 'b-exceed-batch-cap-2');
    expect(fit1?.actionStatus).toBe('approved');
    expect(over2?.actionStatus).toBe('draft');

    // 3. runtime.ts resolveToolRiskAndAmount locks all 13 never-autonomous tools
    for (const forbidden of NEVER_AUTONOMOUS_ACTIONS) {
      const r = resolveToolRiskAndAmount('catat_biaya', forbidden, { amount: 100_000 });
      expect(r.risk).toBe('critical');
      expect(r.actionKey).toBe(forbidden);
    }
  });
});
