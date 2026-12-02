import { describe, expect, it } from 'vitest';
import type { Project } from '../../store/appStore';
import type { Estimation } from '../../types/estimator';
import {
  buildAgentOfficeSnapshot,
  type AgentOfficeRawInput,
} from './agentOfficeModel';

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'p-1',
    tenant_id: 'org-1',
    name: 'Villa Kemang Selatan',
    code: 'VKS-01',
    client_name: 'Pak Adrian',
    location: 'Jakarta Selatan',
    type: 'residensial',
    status: 'active',
    start_date: '2026-10-01',
    end_date: '2026-12-30',
    total_budget_planned: 1_000_000_000,
    contract_value: 1_250_000_000,
    currency: 'IDR',
    progress_percentage: 61,
    health_status: 'at_risk',
    planned_progress: 67,
    spent_amount: 870_000_000,
    total_received: 920_000_000,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

function makeBaseInput(overrides: Partial<AgentOfficeRawInput> = {}): AgentOfficeRawInput {
  const proj1 = makeProject();
  const proj2 = makeProject({
    id: 'p-2',
    name: 'Renovasi Ruko BSD',
    code: 'BSD-02',
    client_name: 'PT Maju Bersama',
    progress_percentage: 74,
    planned_progress: 72,
    health_status: 'on_track',
    total_budget_planned: 800_000_000,
    spent_amount: 500_000_000,
    total_received: 650_000_000,
  });

  return {
    orgName: 'PT Intero Karya',
    projects: [proj1, proj2],
    stats: {
      totalProjects: 2,
      activeProjects: 2,
      totalBudget: 1_800_000_000,
      totalSpent: 1_370_000_000,
      atRisk: 1,
      avgProgress: 68,
    },
    attendance: {
      present: 14,
      working: 12,
      checkedOut: 2,
      absent: 2,
      total: 16,
    },
    cashflow30d: [
      { date: '11-25', inflow: 450, outflow: 310, net: 140 },
      { date: '12-01', inflow: 520, outflow: 290, net: 230 },
    ],
    financeTotals: {
      totalInflow: 1_570_000_000,
      totalOutflow: 1_370_000_000,
      netCash: 200_000_000,
    },
    recentLogs: [{ description: 'Pengecoran kolom lantai 2', date: '2026-12-01' }],
    pendingBons: [
      {
        id: 'bon-1',
        org_id: 'org-1',
        user_id: 'u-1',
        amount: 1_500_000,
        reason: 'Biaya obat keluarga',
        status: 'pending',
        created_at: '2026-12-01T08:00:00Z',
        profiles: { name: 'Asep Suryana' },
      },
    ],
    todos: [
      {
        id: 'todo-1',
        org_id: 'org-1',
        project_id: 'p-1',
        title: 'Audit struktur besi lantai 2',
        status: 'in_progress',
        priority: 'high',
        due_date: '2026-12-03',
        tags: [],
        sort_order: 1,
        assignee_name: 'Mandor Budi',
      },
    ],
    estimations: [
      {
        id: 'est-1',
        org_id: 'org-1',
        code: 'EST-001',
        title: 'Rumah Tipe 90 Cibubur',
        customer_name: 'Bu Rina',
        customer_phone: null,
        customer_address: null,
        project_id: null,
        subtotal_hpp: 650_000_000,
        overhead_pct: 10,
        margin_pct: 22,
        discount_pct: 0,
        discount_amount: 0,
        adjustments: null,
        tax_pct: 0,
        total_selling_price: 850_000_000,
        total_profit: 200_000_000,
        status: 'penawaran',
        notes: null,
        created_by: null,
        created_at: '2026-11-28T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      } as unknown as Estimation,
    ],
    pricelist: [],
    analysisSnapshot: {
      evm: {
        pv: 1_200_000_000,
        ev: 1_120_000_000,
        ac: 1_240_000_000,
        spi: 0.93,
        cpi: 0.9,
        eac: 1_990_000_000,
        etc: 750_000_000,
        planned_progress: 67,
        actual_progress: 61,
      },
      recommendations: [
        {
          type: 'cost',
          severity: 'high',
          title: 'Serapan RAP tinggi di Villa Kemang',
          message: 'Serapan biaya 87% melebihi progres fisik 61%.',
        },
      ],
    },
    governance: {
      killSwitch: false,
      autonomy: 'L1',
      runsToday: 5,
      tokensToday: 1200,
      dailyRunLimit: 100,
    },
    agentReports: [],
    agentActions: [
      {
        id: 'act-1',
        status: 'draft',
        tool_name: 'record_income',
        sop_step: 'kirim_pengingat_termin',
        policy_key: 'termin_h_minus_3',
        created_at: '2026-12-02T01:00:00Z',
        impact: {
          division: 'finance',
          sop_id: 'sop_penagihan',
          text: 'Kirim pengingat termin #3 Ruko BSD',
          intent: 'check_budget',
          params: {},
        },
      },
    ],
    agentRuns: [],
    financeReminders: [
      {
        id: 'rem-1',
        reminder_type: 'invoice_due_soon',
        severity: 'critical',
        entity_id: 'inv-3',
        title: 'Termin #3 Ruko BSD jatuh tempo besok',
        status: 'open',
      },
    ],
    proactiveAuditLogs: [],
    demoActive: false,
    ...overrides,
  };
}

describe('buildAgentOfficeSnapshot', () => {
  it('builds the 5-stage operational lifecycle with aggregated metrics', () => {
    const snap = buildAgentOfficeSnapshot(makeBaseInput());

    expect(snap.stages.map(s => s.id)).toEqual([
      'planning',
      'process',
      'realization',
      'reporting',
      'analysis',
    ]);
    expect(snap.stages[0].primaryValue).toContain('1,80 M');
    expect(snap.stages[2].primaryValue).toBe('68% Fisik');
    expect(snap.stages[4].primaryValue).toBe('CPI 0.90 · SPI 0.93');
  });

  it('produces all 6 division agents with front analysis, front process, and detailed process report', () => {
    const snap = buildAgentOfficeSnapshot(makeBaseInput());

    expect(snap.divisions.map(d => d.division)).toEqual([
      'manager',
      'project',
      'finance',
      'estimator',
      'hr',
      'purchasing',
    ]);
    for (const div of snap.divisions) {
      expect(div.frontAnalysis.summary.length).toBeGreaterThan(5);
      expect(div.frontProcess.label.length).toBeGreaterThan(3);
      expect(div.frontProcess.progressPct).toBeGreaterThanOrEqual(0);
      expect(div.frontProcess.progressPct).toBeLessThanOrEqual(100);
      expect(div.processReport.kpis.length).toBe(3);
      expect(div.processReport.timeline.length).toBeGreaterThan(0);
    }
  });

  it('marks all 6 agents as paused when killSwitch is enabled', () => {
    const snap = buildAgentOfficeSnapshot(
      makeBaseInput({
        governance: {
          killSwitch: true,
          autonomy: 'L0',
          runsToday: 0,
          tokensToday: 0,
          dailyRunLimit: 100,
        },
      }),
    );

    expect(snap.headline.activeAgentsCount).toBe(0);
    expect(snap.divisions.every(d => d.status === 'paused')).toBe(true);
    expect(snap.stages[1].primaryValue).toBe('0 Aktif');
  });

  it('merges and prioritizes active control queue items across reminders, agent actions, bons, and project risks', () => {
    const snap = buildAgentOfficeSnapshot(makeBaseInput());

    expect(snap.controlQueue.length).toBeGreaterThanOrEqual(4);
    expect(snap.controlQueue[0].severity).toBe('critical');
    expect(snap.controlQueue[0].id).toBe('rem:rem-1');
    expect(snap.controlQueue.some(item => item.kind === 'agent_action')).toBe(true);
    expect(snap.controlQueue.some(item => item.kind === 'bon_request')).toBe(true);
    expect(snap.controlQueue.some(item => item.kind === 'project_risk')).toBe(true);
  });

  it('generates 6 app-wide reports with non-empty WhatsApp shareText and handles empty & demo organizations safely', () => {
    const emptySnap = buildAgentOfficeSnapshot({
      projects: [],
      stats: {
        totalProjects: 0,
        activeProjects: 0,
        totalBudget: 0,
        totalSpent: 0,
        atRisk: 0,
        avgProgress: 0,
      },
      attendance: { present: 0, working: 0, checkedOut: 0, absent: 0, total: 0 },
      cashflow30d: [],
      financeTotals: { totalInflow: 0, totalOutflow: 0, netCash: 0 },
      recentLogs: [],
      pendingBons: [],
      todos: [],
      estimations: [],
      pricelist: [],
      analysisSnapshot: null,
      governance: {
        killSwitch: false,
        autonomy: 'L1',
        runsToday: 0,
        tokensToday: 0,
        dailyRunLimit: 100,
      },
      agentReports: [],
      agentActions: [],
      agentRuns: [],
      financeReminders: [],
      proactiveAuditLogs: [],
      demoActive: true,
    });

    expect(emptySnap.appReports).toHaveLength(6);
    for (const rep of emptySnap.appReports) {
      expect(rep.shareText.length).toBeGreaterThan(10);
      expect(rep.summaryKpis.length).toBe(4);
      expect(rep.tableRows.length).toBeGreaterThan(0);
    }

    const demoWithProjects = buildAgentOfficeSnapshot(
      makeBaseInput({ agentActions: [], financeReminders: [], pendingBons: [], demoActive: true }),
    );
    expect(demoWithProjects.controlQueue.some(q => q.kind === 'agent_action')).toBe(true);
  });
});

