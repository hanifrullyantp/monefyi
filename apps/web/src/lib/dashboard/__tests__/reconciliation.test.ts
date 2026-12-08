import { describe, expect, it } from 'vitest';
import { buildDailyCashflowSeries } from '../../../services/projectFinanceService';
import { buildAgentOfficeSnapshot } from '../agentOfficeModel';
import { buildFuturisticDashboardData } from '../futuristicAdapter';
import type { ExtendedAgentOfficeRawData } from '../../../services/hqAgentOfficeService';
import type { Project } from '../../../store/appStore';

/**
 * Tes rekonsiliasi: memastikan seluruh metrik di Beranda memiliki SELISIH 0
 * terhadap perhitungan ulang independen pada fixture yang mencerminkan anomali nyata (Intero).
 */
describe('Dashboard metrics reconciliation (0-diff gate)', () => {
  it('reconciles every homepage metric with zero discrepancy against independent fixture totals', () => {
    const now = new Date('2026-12-07T10:00:00Z');
    const projects: Project[] = [
      // 3 proyek aktif (progres: 0%, 0%, 8.25% -> rata-rata aktif = 2.75% -> 3%)
      {
        id: 'p-act-1',
        tenant_id: 'org-1',
        name: 'Proyek Aktif 1',
        code: 'P-01',
        status: 'active',
        health_status: 'on_track',
        progress_percentage: 0,
        planned_progress: 50,
        total_budget_planned: 55_694_110,
        spent_amount: 55_484_110,
        total_received: 63_645_000,
        currency: 'IDR',
      } as unknown as Project,
      {
        id: 'p-act-2',
        tenant_id: 'org-1',
        name: 'Proyek Aktif 2',
        code: 'P-02',
        status: 'active',
        health_status: 'on_track',
        progress_percentage: 0,
        planned_progress: 30,
        total_budget_planned: 21_019_200,
        spent_amount: 0,
        total_received: 0,
        currency: 'IDR',
      } as unknown as Project,
      {
        id: 'p-act-3',
        tenant_id: 'org-1',
        name: 'Proyek Aktif 3',
        code: 'P-03',
        status: 'active',
        health_status: 'behind',
        progress_percentage: 8.25,
        planned_progress: 100,
        total_budget_planned: 153_413_696,
        spent_amount: 148_448_696,
        total_received: 75_000_000,
        currency: 'IDR',
      } as unknown as Project,
      // 14 proyek selesai dengan progres kotor (12 < 100%, 2 = 100%)
      ...Array.from({ length: 12 }, (_, idx) => ({
        id: `p-done-bad-${idx}`,
        tenant_id: 'org-1',
        name: `Proyek Selesai Kotor ${idx + 1}`,
        code: `PD-${idx + 1}`,
        status: 'completed',
        health_status: 'on_track',
        progress_percentage: idx < 10 ? 0 : 55,
        planned_progress: 100,
        total_budget_planned: 10_000_000,
        spent_amount: 9_000_000,
        total_received: 12_000_000,
        currency: 'IDR',
      } as unknown as Project)),
      ...Array.from({ length: 2 }, (_, idx) => ({
        id: `p-done-ok-${idx}`,
        tenant_id: 'org-1',
        name: `Proyek Selesai Bersih ${idx + 1}`,
        code: `PDOK-${idx + 1}`,
        status: 'completed',
        health_status: 'on_track',
        progress_percentage: 100,
        planned_progress: 100,
        total_budget_planned: 30_000_000,
        spent_amount: 30_000_000,
        total_received: 40_000_000,
        currency: 'IDR',
      } as unknown as Project)),
    ];

    const incomes30d = [{ date: '2026-11-25', amount: 63_645_000 }];
    const costs30d = [{ date: '2026-11-26', total_amount: 203_932_806 }];
    const opex30d = [{ paid_date: '2026-11-27', amount: 1_332_000 }];

    const series30d = buildDailyCashflowSeries({
      incomes: incomes30d,
      costs: costs30d,
      opex: opex30d,
      days: 30,
      now,
    });

    const receivables = [
      {
        id: 'rec-1',
        debtor_name: 'Klien 1',
        amount: 1_504_000,
        paid_amount: 0,
        remaining_amount: 1_504_000,
        due_date: '2026-06-26',
        status: 'open',
        debtor_project_id: 'p-act-1',
      },
      {
        id: 'rec-2',
        debtor_name: 'Klien 2',
        amount: 1_500_000,
        paid_amount: 500_000,
        remaining_amount: 1_000_000,
        due_date: '2026-07-11',
        status: 'open',
        debtor_project_id: 'p-act-2',
      },
    ];

    // Hitung ulang independen
    const expectedActive = 3;
    const expectedTotal = 17;
    const expectedAvgActiveProg = Math.round((0 + 0 + 8.25) / 3); // 3%
    const expectedInflow30d = 63_645_000;
    const expectedOutflow30d = 203_932_806 + 1_332_000; // 205_264_806
    const expectedNet30d = expectedInflow30d - expectedOutflow30d; // -141_619_806
    const expectedReceivablesTotal = 1_504_000 + 1_000_000; // 2_504_000

    const raw: ExtendedAgentOfficeRawData = {
      orgName: 'Intero',
      projects,
      stats: {
        totalProjects: projects.length,
        activeProjects: projects.filter((p) => p.status === 'active').length,
        totalBudget: projects.reduce((s, p) => s + p.total_budget_planned, 0),
        totalSpent: projects.reduce((s, p) => s + p.spent_amount, 0),
        atRisk: 1,
        avgProgress: expectedAvgActiveProg,
      },
      attendance: { present: 0, working: 0, checkedOut: 0, absent: 12, total: 12 },
      hasAttendanceRecordsToday: false,
      lastAttendanceAt: '2026-07-04T10:50:53Z',
      cashflow30d: series30d,
      financeTotals: {
        totalInflow: 487_087_000,
        totalOutflow: 466_214_169 + 1_332_000,
        netCash: 487_087_000 - (466_214_169 + 1_332_000),
      },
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
      receivables,
      demoActive: false,
      members: [],
      absentMemberNames: [],
      fetchedAtIso: now.toISOString(),
    };

    const snapshot = buildAgentOfficeSnapshot(raw);
    const hq = buildFuturisticDashboardData(raw, snapshot);

    // Selisih harus tepat 0!
    expect(hq.heroMetrics.activeProjects - expectedActive).toBe(0);
    expect(hq.heroMetrics.totalProjects - expectedTotal).toBe(0);
    expect(hq.heroMetrics.avgProgress - expectedAvgActiveProg).toBe(0);
    expect(hq.heroMetrics.cashflow30dInflowRp - expectedInflow30d).toBe(0);
    expect(hq.heroMetrics.cashflow30dOutflowRp - expectedOutflow30d).toBe(0);
    expect(hq.heroMetrics.cashflow30dNetRp - expectedNet30d).toBe(0);
    expect(hq.cashflowMeta.totalInflowRp - expectedInflow30d).toBe(0);
    expect(hq.cashflowMeta.totalOutflowRp - expectedOutflow30d).toBe(0);
    expect(hq.cashflowMeta.netRp - expectedNet30d).toBe(0);
    expect(hq.heroMetrics.receivablesUnpaidTotalRp - expectedReceivablesTotal).toBe(0);
    expect(hq.heroMetrics.receivablesUnpaidCount).toBe(2);
    expect(hq.heroMetrics.hasAttendanceRecordsToday).toBe(false);
    // CS tidak boleh meminjam data Purchasing
    const csAgent = hq.agents.find((a) => a.id === 'cs');
    expect(csAgent?.progress).toBe(0);
  });
});
