import { describe, expect, it } from 'vitest';
import type { Project } from '../../store/appStore';
import type { OrgMember } from '../../types/onboarding';
import {
  buildCoreAgentsOverview,
  buildDefaultSopConfig,
  resolveDefaultCoordinator,
} from './coreAgentsModel';

function makeProject(id: string, status: Project['status'], health: Project['health_status']): Project {
  return {
    id,
    tenant_id: 'org-1',
    name: `Proyek ${id}`,
    code: id.toUpperCase(),
    client_name: 'Klien Test',
    type: 'residensial',
    status,
    start_date: '2026-10-01',
    end_date: '2026-12-30',
    total_budget_planned: 20_000_000,
    contract_value: 20_142_857,
    currency: 'IDR',
    progress_percentage: 65,
    health_status: health,
    planned_progress: 70,
    spent_amount: 10_000_000,
    total_received: 15_000_000,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  };
}

const MEMBERS: OrgMember[] = [
  {
    id: 'm1',
    org_id: 'org-1',
    user_id: 'u-indra',
    role: 'manager',
    status: 'active',
    position: 'Project Manager',
    profile: { name: 'Indra' },
  },
  {
    id: 'm2',
    org_id: 'org-1',
    user_id: 'u-budi',
    role: 'worker',
    status: 'active',
    position: 'Tukang',
    profile: { name: 'Budi' },
  },
];

describe('coreAgentsModel', () => {
  it('resolves real production PM coordinator (Indra) and populates default SOPs', () => {
    const pm = resolveDefaultCoordinator('project', MEMBERS, false);
    expect(pm.name).toBe('Indra');

    const sop = buildDefaultSopConfig(MEMBERS, false);
    expect(sop.project.coordinatorName).toBe('Indra');
    expect(sop.project.rules[0].title).toContain('Indra');
    expect(sop.finance.rules[0].title.toLowerCase()).toContain('gaji');
    expect(sop.hr.rules[0].title.toLowerCase()).toContain('absensi');
  });

  it('builds the 3 core agent cards with exact big number formats and dynamic checklists', () => {
    const projects: Project[] = [
      makeProject('1', 'active', 'on_track'),
      makeProject('2', 'active', 'at_risk'),
      makeProject('3', 'active', 'on_track'),
      makeProject('4', 'completed', 'on_track'),
      makeProject('5', 'completed', 'on_track'),
      makeProject('6', 'planning', 'on_track'),
      makeProject('7', 'planning', 'on_track'),
    ];
    const sopConfig = buildDefaultSopConfig(MEMBERS, false);

    const overview = buildCoreAgentsOverview({
      orgName: 'PT Intero',
      projects,
      stats: {
        totalProjects: 7,
        activeProjects: 3,
        totalBudget: 140_000_000,
        totalSpent: 70_000_000,
        atRisk: 1,
        avgProgress: 65,
      },
      attendance: { present: 2, working: 2, checkedOut: 0, absent: 8, total: 10 },
      cashflow30d: [],
      financeTotals: { totalInflow: 95_000_000, totalOutflow: 70_000_000, netCash: 25_000_000 },
      recentLogs: [],
      pendingBons: [],
      todos: [],
      estimations: [],
      pricelist: [],
      analysisSnapshot: null,
      governance: { killSwitch: false, autonomy: 'L1', runsToday: 2, tokensToday: 100, dailyRunLimit: 100 },
      agentReports: [],
      agentActions: [],
      agentRuns: [],
      financeReminders: [],
      proactiveAuditLogs: [],
      demoActive: false,
      members: MEMBERS,
      absentMemberNames: ['Budi', 'Asep'],
      sopConfig,
      checklistOverrides: {},
    });

    expect(overview.agents.map(a => a.id)).toEqual(['project', 'finance', 'hr']);

    const [pm, fin, hr] = overview.agents;
    expect(pm.title).toBe('Agent Project');
    expect(pm.bigNumber).toBe('3/7');
    expect(pm.bigNumberUnit).toBe('proyek aktif');
    expect(pm.coordinatorName).toBe('Indra');
    expect(pm.checklist[0].whyReason.length).toBeGreaterThan(5);
    expect(pm.checklist[0].resultSummary.length).toBeGreaterThan(5);

    expect(fin.bigNumber).toBe('Rp 141 jt');
    expect(fin.bigNumberUnit).toBe('omzet');
    expect(fin.bigNumberSub).toContain('Masuk Rp 95 jt');
    expect(fin.bigNumberSub).toContain('Keluar Rp 70 jt');

    expect(hr.bigNumber).toBe('2 dari 10');
    expect(hr.bigNumberUnit).toBe('karyawan masuk');
    expect(hr.checklist[0].detail).toContain('Budi');
    expect(overview.collaborations.some(c => c.id === 'collab-hr-fin')).toBe(true);
  });

  it('transitions agent status to done when all enabled SOP items are completed and respects killSwitch', () => {
    const sopConfig = buildDefaultSopConfig(MEMBERS, true);
    const doneOverrides: Record<string, 'done'> = {};
    for (const r of sopConfig.project.rules) doneOverrides[r.id] = 'done';

    const doneOverview = buildCoreAgentsOverview({
      projects: [makeProject('1', 'active', 'on_track')],
      stats: { totalProjects: 1, activeProjects: 1, totalBudget: 20_000_000, totalSpent: 10_000_000, atRisk: 0, avgProgress: 80 },
      attendance: { present: 2, working: 2, checkedOut: 0, absent: 0, total: 2 },
      cashflow30d: [],
      financeTotals: { totalInflow: 15_000_000, totalOutflow: 10_000_000, netCash: 5_000_000 },
      recentLogs: [],
      pendingBons: [],
      todos: [],
      estimations: [],
      pricelist: [],
      analysisSnapshot: null,
      governance: { killSwitch: false, autonomy: 'L1', runsToday: 1, tokensToday: 0, dailyRunLimit: 100 },
      agentReports: [],
      agentActions: [],
      agentRuns: [],
      financeReminders: [],
      proactiveAuditLogs: [],
      demoActive: true,
      members: MEMBERS,
      absentMemberNames: [],
      sopConfig,
      checklistOverrides: doneOverrides,
    });

    expect(doneOverview.agents[0].status).toBe('done');
    expect(doneOverview.agents[0].statusLabel).toBe('Done');

    const pausedOverview = buildCoreAgentsOverview({
      projects: [makeProject('1', 'active', 'on_track')],
      stats: { totalProjects: 1, activeProjects: 1, totalBudget: 20_000_000, totalSpent: 10_000_000, atRisk: 0, avgProgress: 80 },
      attendance: { present: 2, working: 2, checkedOut: 0, absent: 0, total: 2 },
      cashflow30d: [],
      financeTotals: { totalInflow: 15_000_000, totalOutflow: 10_000_000, netCash: 5_000_000 },
      recentLogs: [],
      pendingBons: [],
      todos: [],
      estimations: [],
      pricelist: [],
      analysisSnapshot: null,
      governance: { killSwitch: true, autonomy: 'L1', runsToday: 0, tokensToday: 0, dailyRunLimit: 100 },
      agentReports: [],
      agentActions: [],
      agentRuns: [],
      financeReminders: [],
      proactiveAuditLogs: [],
      demoActive: true,
      members: MEMBERS,
      absentMemberNames: [],
      sopConfig,
      checklistOverrides: doneOverrides,
    });

    expect(pausedOverview.agents.every(a => a.status === 'waiting')).toBe(true);
  });
});

