import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { explainAction } from '@agent-core/runtime';
import { AtomOffice3d } from '../components/dashboard/futuristic/AtomOffice3d';
import { buildFuturisticDashboardData, type AgentId as HqAgentId } from '../lib/dashboard/futuristicAdapter';
import { buildAgentOfficeSnapshot } from '../lib/dashboard/agentOfficeModel';
import type { ExtendedAgentOfficeRawData } from '../services/hqAgentOfficeService';
import {
  buildAgentOfficeViewModel,
  normalizeEvidenceRefs,
  type AgentInboxRow,
  type AgentOfficeRawInput,
} from '../services/agentOfficeService';

function baseInput(overrides: Partial<AgentOfficeRawInput> = {}): AgentOfficeRawInput {
  return {
    orgId: 'org-test-1',
    killSwitch: false,
    defaultAutonomy: 'L1',
    policies: [],
    tasks: [],
    inbox: [],
    actions: [],
    reports: [],
    weeklyBriefs: [],
    reversibleActions: [],
    usageLogs: [],
    ...overrides,
  };
}

describe('AgentOffice view model & parity (Fase A10)', () => {
  it('memetakan seluruh 6 agen sesuai status tugas & inbox SQL', () => {
    const vm = buildAgentOfficeViewModel(
      baseInput({
        tasks: [
          {
            id: 't1',
            sop_id: 'catat_biaya',
            assigned_agent: 'finance',
            status: 'running',
            priority: 60,
            payload: null,
            evidence_refs: ['planner_cashflow:c1'],
            last_error: null,
            created_at: '2026-12-06T08:00:00Z',
            updated_at: '2026-12-06T08:05:00Z',
          },
          {
            id: 't2',
            sop_id: 'minta_update_progres_lapangan',
            assigned_agent: 'project',
            status: 'failed',
            priority: 80,
            payload: null,
            evidence_refs: ['planner_projects:p1'],
            last_error: 'Timeout balasan',
            created_at: '2026-12-06T07:00:00Z',
            updated_at: '2026-12-06T09:00:00Z',
          },
        ],
        inbox: [
          {
            id: 'i1',
            task_id: 't1',
            action_id: 'a1',
            agent_id: 'hr',
            title: 'Review kasbon tukang',
            reason: 'Melebihi batas',
            priority_score: 90,
            impact_rupiah: 1_500_000,
            evidence_refs: ['planner_bon_requests:b1'],
            status: 'pending',
            decided_by: null,
            decided_at: null,
            created_at: '2026-12-06T09:10:00Z',
          },
        ],
      }),
    );

    expect(vm.agents.map((a) => a.id)).toEqual([
      'manager',
      'project',
      'finance',
      'hr',
      'purchasing',
      'cs',
    ]);
    const byId = new Map(vm.agents.map((a) => [a.id, a]));
    expect(byId.get('manager')?.isHub).toBe(true);
    expect(byId.get('manager')?.state).toBe('idle');
    expect(byId.get('finance')?.state).toBe('working');
    expect(byId.get('project')?.state).toBe('alert');
    expect(byId.get('hr')?.state).toBe('alert');
    expect(byId.get('purchasing')?.state).toBe('idle');
    expect(byId.get('cs')?.state).toBe('idle');
  });

  it('memaksa seluruh 6 agen berstatus killed saat killSwitch aktif', () => {
    const vm = buildAgentOfficeViewModel(
      baseInput({
        killSwitch: true,
        tasks: [
          {
            id: 't1',
            sop_id: 'catat_biaya',
            assigned_agent: 'finance',
            status: 'running',
            priority: 60,
            payload: null,
            evidence_refs: ['planner_cashflow:c1'],
            last_error: null,
            created_at: '2026-12-06T08:00:00Z',
            updated_at: '2026-12-06T08:05:00Z',
          },
        ],
      }),
    );

    expect(vm.killSwitch).toBe(true);
    expect(vm.agents.every((a) => a.state === 'killed')).toBe(true);
  });

  it('membatasi antrean keputusan pemilik <= 5 urut prioritas & dampak rupiah', () => {
    const items: AgentInboxRow[] = Array.from({ length: 7 }, (_, idx) => ({
      id: `inbox-${idx + 1}`,
      task_id: null,
      action_id: null,
      agent_id: idx % 2 === 0 ? 'finance' : 'project',
      title: `Item ${idx + 1}`,
      reason: 'Perlu persetujuan',
      priority_score: idx < 2 ? 95 : 50 + idx,
      impact_rupiah: (idx + 1) * 100_000,
      evidence_refs: [`planner_agent_runs:r-${idx + 1}`],
      status: 'pending',
      decided_by: null,
      decided_at: null,
      created_at: `2026-12-06T0${idx}:00:00Z`,
    }));
    items.push({
      id: 'inbox-done',
      task_id: null,
      action_id: null,
      agent_id: 'cs',
      title: 'Sudah disetujui',
      reason: 'Selesai',
      priority_score: 100,
      impact_rupiah: 9_000_000,
      evidence_refs: ['planner_cs_tickets:c-1'],
      status: 'approved',
      decided_by: 'owner-1',
      decided_at: '2026-12-06T10:00:00Z',
      created_at: '2026-12-06T10:00:00Z',
    });

    const vm = buildAgentOfficeViewModel(baseInput({ inbox: items }));
    expect(vm.totalPendingInbox).toBe(7);
    expect(vm.overflowInboxCount).toBe(2);
    expect(vm.ownerQueue).toHaveLength(5);
    expect(vm.ownerQueue[0].id).toBe('inbox-2'); // priority 95 & impact 200k > inbox-1 100k
    expect(vm.ownerQueue[1].id).toBe('inbox-1');
  });

  it('menyaring report legacy_placeholder dan memberi perlu_data saat kosong', () => {
    const vmLegacyOnly = buildAgentOfficeViewModel(
      baseInput({
        reports: [
          {
            id: 'rep-old',
            report_date: '2026-12-06',
            report_kind: 'legacy_placeholder',
            body: 'Laporan placeholder lama',
            evidence_refs: [],
            created_at: '2026-12-06T01:00:00Z',
          },
          {
            id: 'rep-empty-refs',
            report_date: '2026-12-06',
            report_kind: 'daily_brief',
            body: 'Tanpa bukti sah',
            evidence_refs: [null, '  '],
            created_at: '2026-12-06T02:00:00Z',
          },
        ],
        weeklyBriefs: [],
      }),
    );

    expect(vmLegacyOnly.dailyReport.filteredLegacyCount).toBe(1);
    expect(vmLegacyOnly.dailyReport.status).toBe('perlu_data');
    expect(vmLegacyOnly.dailyReport.report).toBeNull();
    expect(vmLegacyOnly.weeklyBrief.status).toBe('perlu_data');
    expect(vmLegacyOnly.weeklyBrief.brief).toBeNull();

    const vmVerified = buildAgentOfficeViewModel(
      baseInput({
        reports: [
          {
            id: 'rep-valid',
            report_date: '2026-12-06',
            report_kind: 'daily_brief',
            body: 'Kas aman, 2 proyek aktif terpantau.',
            evidence_refs: [{ table: 'planner_projects', id: 'p-1' }],
            created_at: '2026-12-06T08:00:00Z',
          },
        ],
        weeklyBriefs: [
          {
            id: 'wb-1',
            week_end_date: '2026-12-06',
            body: 'Margin rata-rata 21% sesuai bukti.',
            metrics_json: { margin_pct: 21 },
            evidence_refs: ['planner_cashflow:cf-1'],
            created_at: '2026-12-06T09:00:00Z',
            updated_at: '2026-12-06T09:00:00Z',
          },
        ],
      }),
    );

    expect(vmVerified.dailyReport.status).toBe('ready');
    expect(vmVerified.dailyReport.report?.evidenceRefs).toEqual(['planner_projects:p-1']);
    expect(vmVerified.weeklyBrief.status).toBe('ready');
    expect(vmVerified.weeklyBrief.brief?.evidenceRefs).toEqual(['planner_cashflow:cf-1']);
  });

  it('menormalkan evidence_refs dari string & objek tanpa null/kosong', () => {
    expect(
      normalizeEvidenceRefs([
        ' planner_projects:p1 ',
        { table: 'planner_cashflow', id: 'c2' },
        null,
        '   ',
        '',
        { table: 'only_table' },
        { ref: 'planner_invoices:inv-9' },
        'planner_projects:p1',
      ]),
    ).toEqual(['planner_projects:p1', 'planner_cashflow:c2', 'planner_invoices:inv-9']);
  });

  it('memakai explainAction di auditLog dan memisahkan reversibleUndoList dari ownerQueue', () => {
    const vm = buildAgentOfficeViewModel(
      baseInput({
        actions: [
          {
            id: 'act-1',
            run_id: 'run-1',
            tool_name: 'commit_record_cost',
            status: 'draft',
            impact: { sop_id: 'catat_biaya', amount: 650_000, text: 'Beli semen 10 sak' },
            sop_step: 'simpan_biaya',
            policy_key: 'autonomy:catat_biaya:L1',
            created_at: '2026-12-06T09:00:00Z',
          },
        ],
        reversibleActions: [
          {
            id: 'rev-1',
            org_id: 'org-test-1',
            actor_id: 'owner-1',
            action_type: 'project_income_create',
            entity_type: 'planner_project_incomes',
            entity_id: 'inc-1',
            before_state: {},
            after_state: { project_id: 'p-1' },
            status: 'active',
            expires_at: '2026-12-13T09:00:00Z',
            created_at: '2026-12-06T09:05:00Z',
          },
        ],
      }),
    );

    expect(vm.auditLog).toHaveLength(1);
    expect(vm.auditLog[0].agentId).toBe('finance');
    expect(vm.auditLog[0].explanation).toBe(
      explainAction({
        sopId: 'catat_biaya',
        sopStep: 'simpan_biaya',
        policyKey: 'autonomy:catat_biaya:L1',
      }),
    );
    expect(vm.ownerQueue).toHaveLength(0);
    expect(vm.reversibleUndoList).toHaveLength(1);
    expect(vm.reversibleUndoList[0].kind).toBe('reversible_undo');
    expect(vm.reversibleUndoList[0].label).toBe('Uang masuk proyek');
  });

  it('menjumlahkan ai_usage_logs secara jujur dan mengembalikan perlu_data bila kosong', () => {
    const emptyVm = buildAgentOfficeViewModel(baseInput({ usageLogs: [] }));
    expect(emptyVm.aiUsage.status).toBe('perlu_data');
    expect(emptyVm.aiUsage.totalTokens).toBe(0);
    expect(emptyVm.aiUsage.avgLatencyMs).toBeNull();

    const populatedVm = buildAgentOfficeViewModel(
      baseInput({
        usageLogs: [
          {
            id: 'u1',
            tenant_id: 'org-test-1',
            provider: 'gemini',
            model: 'gemini-2.5-flash-lite',
            success: true,
            response_time_ms: 420,
            prompt_tokens: 120,
            completion_tokens: 80,
            cost_usd: 0.0004,
            created_at: '2026-12-06T08:00:00Z',
          },
          {
            id: 'u2',
            tenant_id: 'org-test-1',
            provider: 'gemini',
            model: 'gemini-2.5-flash-lite',
            success: true,
            response_time_ms: 580,
            prompt_tokens: 200,
            completion_tokens: 100,
            cost_usd: 0.0006,
            created_at: '2026-12-06T08:10:00Z',
          },
        ],
      }),
    );

    expect(populatedVm.aiUsage.status).toBe('ready');
    expect(populatedVm.aiUsage.logCount).toBe(2);
    expect(populatedVm.aiUsage.promptTokens).toBe(320);
    expect(populatedVm.aiUsage.completionTokens).toBe(180);
    expect(populatedVm.aiUsage.totalTokens).toBe(500);
    expect(populatedVm.aiUsage.totalCostUsd).toBe(0.001);
    expect(populatedVm.aiUsage.avgLatencyMs).toBe(500);
    expect(populatedVm.aiUsage.byModel[0]).toEqual({
      model: 'gemini-2.5-flash-lite',
      calls: 2,
      tokens: 500,
      costUsd: 0.001,
    });
  });

  it('merender Sarang 7 Agen Terpadu AtomOffice3d dengan 7 agen resmi & status terjeda saat kill switch aktif', () => {
    const raw: ExtendedAgentOfficeRawData = {
      orgName: 'Demo Froyek',
      projects: [],
      stats: { totalProjects: 0, activeProjects: 0, totalBudget: 0, totalSpent: 0, atRisk: 0, avgProgress: 0 },
      attendance: { present: 0, working: 0, checkedOut: 0, absent: 0, total: 0 },
      cashflow30d: [],
      financeTotals: { totalInflow: 0, totalOutflow: 0, netCash: 0 },
      recentLogs: [],
      pendingBons: [],
      todos: [],
      estimations: [],
      pricelist: [],
      analysisSnapshot: null,
      governance: { killSwitch: false, autonomy: 'L1', runsToday: 0, tokensToday: 0, dailyRunLimit: 100 },
      agentReports: [],
      agentActions: [],
      agentRuns: [],
      financeReminders: [],
      proactiveAuditLogs: [],
      demoActive: false,
      members: [],
      absentMemberNames: [],
    };
    const snapshot = buildAgentOfficeSnapshot(raw);
    const hq = buildFuturisticDashboardData(raw, snapshot);
    const runtime = Object.fromEntries(hq.agents.map((a) => [a.id, { online: true, autonomy: 'terbimbing' }])) as Record<HqAgentId, { online: boolean; autonomy: 'terbimbing' }>;

    const htmlActive = renderToStaticMarkup(
      createElement(AtomOffice3d, {
        agents: hq.agents,
        runtime,
        systemActive: true,
        pendingAgentIds: new Set<HqAgentId>(),
        onSelectAgent: () => {},
      }),
    );
    expect(htmlActive).toContain('Sarang 7 Agen Resmi');
    expect(htmlActive).toContain('GM');
    expect(htmlActive).toContain('Proyek');
    expect(htmlActive).toContain('Keuangan');
    expect(htmlActive).toContain('SDM');
    expect(htmlActive).toContain('Pembelian');
    expect(htmlActive).toContain('Layanan Klien');
    expect(htmlActive).toContain('Estimator');
    expect(htmlActive).toContain('Belum aktif');

    const htmlKilled = renderToStaticMarkup(
      createElement(AtomOffice3d, {
        agents: hq.agents,
        runtime,
        systemActive: false,
        pendingAgentIds: new Set<HqAgentId>(),
        onSelectAgent: () => {},
      }),
    );
    expect(htmlKilled).toContain('Semua dijeda');
  });
});
