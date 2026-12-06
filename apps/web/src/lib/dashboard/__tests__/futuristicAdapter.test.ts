import { describe, expect, it } from 'vitest';
import { buildAgentOfficeSnapshot } from '../agentOfficeModel';
import { buildCoreAgentsOverview, buildDefaultSopConfig } from '../coreAgentsModel';
import {
  autonomyLevelToUi,
  buildFuturisticDashboardData,
  uiToAutonomyLevel,
} from '../futuristicAdapter';
import type { ExtendedAgentOfficeRawData } from '../../../services/hqAgentOfficeService';

function makeRawData(): ExtendedAgentOfficeRawData {
  return {
    orgName: 'Intero Studio',
    projects: [
      {
        id: 'proj-1',
        tenant_id: 'org-1',
        name: 'Rumah Pak Andi',
        code: 'P-101',
        client_name: 'Pak Andi',
        type: 'Bangun Baru',
        status: 'active',
        health_status: 'on_track',
        progress_percentage: 64,
        total_budget_planned: 350_000_000,
        spent_amount: 190_000_000,
        total_received: 240_000_000,
        location: 'Yogyakarta',
        start_date: '2026-10-01',
        end_date: '2026-12-30',
        created_at: '2026-10-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      } as unknown as ExtendedAgentOfficeRawData['projects'][number],
    ],
    stats: {
      totalProjects: 3,
      activeProjects: 2,
      totalBudget: 800_000_000,
      totalSpent: 420_000_000,
      atRisk: 1,
      avgProgress: 64,
    },
    attendance: {
      present: 7,
      working: 5,
      checkedOut: 2,
      absent: 1,
      total: 8,
    },
    cashflow30d: [
      { date: '2026-12-01', inflow: 45_000_000, outflow: 22_000_000, net: 23_000_000 },
      { date: '2026-12-02', inflow: 30_000_000, outflow: 18_000_000, net: 12_000_000 },
    ],
    financeTotals: {
      totalInflow: 240_000_000,
      totalOutflow: 190_000_000,
      netCash: 50_000_000,
    },
    recentLogs: [
      { description: 'Pengecoran sloof selesai 100%', date: '2026-12-02', workers_present: 7 },
    ],
    pendingBons: [],
    todos: [],
    estimations: [],
    pricelist: [],
    analysisSnapshot: null,
    governance: {
      killSwitch: false,
      autonomy: 'L2',
      runsToday: 5,
      tokensToday: 1200,
      dailyRunLimit: 100,
    },
    agentReports: [],
    agentActions: [
      {
        id: 'act-1',
        status: 'draft',
        tool_name: 'allocate_crew',
        sop_step: 'Alokasi kru proyek',
        policy_key: 'SOP-PRJ-04',
        impact: {
          text: 'Jadwal struktur aman',
          division: 'project',
        },
      },
    ],
    agentRuns: [],
    financeReminders: [],
    proactiveAuditLogs: [],
    demoActive: false,
    members: [],
    absentMemberNames: ['Budi'],
  };
}

describe('futuristicAdapter', () => {
  it('maps autonomy levels bijectively', () => {
    expect(autonomyLevelToUi('L0')).toBe('manual');
    expect(autonomyLevelToUi('L1')).toBe('terbimbing');
    expect(autonomyLevelToUi('L2')).toBe('semi');
    expect(autonomyLevelToUi('L3')).toBe('penuh');

    expect(uiToAutonomyLevel('manual')).toBe('L0');
    expect(uiToAutonomyLevel('terbimbing')).toBe('L1');
    expect(uiToAutonomyLevel('semi')).toBe('L2');
    expect(uiToAutonomyLevel('penuh')).toBe('L3');
  });

  it('builds 6 agents, decisions, projects, reports, and cashflow from live snapshot', () => {
    const raw = makeRawData();
    const snapshot = buildAgentOfficeSnapshot(raw);
    const coreOverview = buildCoreAgentsOverview({
      ...raw,
      sopConfig: buildDefaultSopConfig([], false),
      checklistOverrides: {},
    });
    const data = buildFuturisticDashboardData(raw, snapshot, coreOverview);

    expect(data.agents.map((a) => a.id)).toEqual([
      'gm',
      'proyek',
      'keuangan',
      'estimator',
      'hrd',
      'cs',
    ]);
    expect(data.projects).toHaveLength(1);
    expect(data.projects[0].name).toBe('Rumah Pak Andi');
    expect(data.decisions.length).toBeGreaterThanOrEqual(1);
    expect(data.decisions[0].agentId).toBe('proyek');
    expect(data.reports.length).toBe(6);
    expect(data.cashflow30d).toHaveLength(2);
    expect(data.cashflow30d[0].inflow).toBe(45);
    expect(data.heroMetrics.activeProjects).toBe(2);
    expect(data.heroMetrics.attendancePresent).toBe(7);
  });

  it('wires planner_agent_inbox, planner_agent_tasks, and planner_agent_messages into Futuristic HQ decisions & logs', () => {
    const raw = makeRawData();
    raw.inboxItems = [
      {
        id: 'inbox-piutang-1',
        task_id: null,
        action_id: null,
        agent_id: 'finance',
        title: 'DRAF Penagihan Piutang Pak Budi',
        reason: 'Lewat jatuh tempo 14 hari',
        priority_score: 90,
        impact_rupiah: 12_500_000,
        evidence_refs: ['planner_receivables:rec-99'],
        status: 'pending',
        decided_by: null,
        decided_at: null,
        created_at: '2026-12-06T10:00:00Z',
      },
    ];
    raw.agentTasks = [
      {
        id: 'task-foto-1',
        sop_id: 'minta_update_progres_lapangan',
        assigned_agent: 'project',
        status: 'queued',
        priority: 80,
        payload: { title: 'Tagih foto progress Parit Bugis' },
        evidence_refs: ['planner_work_items:w-1'],
        last_error: null,
        created_at: '2026-12-06T10:05:00Z',
        updated_at: '2026-12-06T10:05:00Z',
      },
    ];
    raw.agentMessages = [
      {
        id: 'msg-collab-1',
        from_agent: 'manager',
        to_agent: 'project',
        message_type: 'handoff',
        body: 'Pastikan foto lapangan masuk sebelum 17:00 WIB',
        created_at: '2026-12-06T10:06:00Z',
      },
    ];

    const snapshot = buildAgentOfficeSnapshot(raw);
    const data = buildFuturisticDashboardData(raw, snapshot);

    const inboxDecision = data.decisions.find((d) => d.inboxItem?.id === 'inbox-piutang-1');
    expect(inboxDecision).toBeDefined();
    expect(inboxDecision?.agentId).toBe('keuangan');
    expect(inboxDecision?.evidenceRefs).toEqual(['planner_receivables:rec-99']);

    const proyekAgent = data.agents.find((a) => a.id === 'proyek');
    expect(proyekAgent?.workItems.some((w) => w.title === 'Tagih foto progress Parit Bugis')).toBe(true);
    expect(data.logs.some((l) => l.text.includes('MANAGER → PROJECT'))).toBe(true);
  });
});
