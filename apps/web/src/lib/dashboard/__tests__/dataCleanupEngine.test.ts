import { describe, expect, it } from 'vitest';
import type { BusinessAuditSnapshot } from '@agent-core/businessAuditor';
import {
  analyzeCleanupOpportunities,
  createCleanupEngineState,
  executeCleanupBatch,
  runCleanupDryRun,
  undoCleanupBatch,
} from '../dataCleanupEngine';

function buildMessySnapshot(): BusinessAuditSnapshot {
  return {
    orgId: 'org-messy-test',
    todayIso: '2026-12-07',
    projects: [
      {
        id: 'p-done-zero',
        name: 'Kanopi Workshop Lama',
        status: 'completed',
        progress_pct: 0,
        planned_start: '2026-04-01',
        planned_end: '2026-05-01',
        total_budget: 20_000_000,
        client_name: 'Internal',
      },
      {
        id: 'p-overdue',
        name: 'Kanopi Proyek B',
        status: 'active',
        progress_pct: 80,
        planned_start: '2026-06-01',
        planned_end: '2026-09-01',
        total_budget: 100_000_000,
        client_name: 'Klien B',
      },
    ],
    workItems: [],
    rapItems: [],
    costRealizations: [
      {
        id: 'c-journal-1',
        project_id: 'p-overdue',
        date: '2026-10-05',
        description: 'Besi hollow 40x40',
        total_amount: 5_000_000,
        receipt_url: null,
        journal_entry_id: 'je-991',
      },
    ],
    dailyLogs: [],
    receivables: [
      {
        id: 'rec-internal',
        debtor_name: 'WORKSHOP : Besi sisa stok',
        amount: 1_500_000,
        paid_amount: 0,
        due_date: '2026-07-01',
        status: 'open',
      },
      {
        id: 'rec-baddate',
        debtor_name: 'Klien C',
        amount: 2_000_000,
        paid_amount: 0,
        due_date: '20266-07-25',
        status: 'open',
      },
    ],
    payables: [],
    journalEntries: [],
    journalLines: [],
    financeAccounts: [],
    parties: [],
    orgMembers: [],
    attendanceRecords: [],
    payrollEntries: [],
    bonRequests: [],
    purchaseRequisitions: [],
    purchaseOrders: [],
    purchaseReceipts: [],
    clientPortalTokens: [],
    csTickets: [],
    estimations: [],
  };
}

describe('dataCleanupEngine (P2: zero delete, dry-run immutable, score lift, full Undo)', () => {
  it('detects safe auto items and owner questions cleanly', () => {
    const messy = buildMessySnapshot();
    const analysis = analyzeCleanupOpportunities(messy);

    expect(analysis.safeCount).toBeGreaterThanOrEqual(3);
    expect(analysis.questionCount).toBeGreaterThanOrEqual(2);
    expect(analysis.questions.every((q) => q.bestGuessValue.length > 0)).toBe(true);
  });

  it('guarantees dry-run never mutates state and never deletes rows', () => {
    const state = createCleanupEngineState(buildMessySnapshot());
    const originalJson = JSON.stringify(state.snapshot);
    const analysis = analyzeCleanupOpportunities(state.snapshot);
    const safeIds = analysis.safeItems.map((i) => i.id);

    const preview = runCleanupDryRun(state, safeIds);
    expect(preview.deletionsCount).toBe(0);
    expect(preview.changes.length).toBe(safeIds.length);
    expect(preview.scoreBefore).not.toBeNull();
    expect(preview.scoreAfter).not.toBeNull();
    expect(preview.scoreAfter ?? -1).toBeGreaterThanOrEqual(preview.scoreBefore ?? 0);
    expect(JSON.stringify(state.snapshot)).toBe(originalJson);
  });

  it('increases tidiness score on messy fixture and restores bit-for-bit on Undo without deletions', () => {
    const initialState = createCleanupEngineState(buildMessySnapshot());
    const initialProjectCount = initialState.snapshot.projects.length;
    const initialRecCount = initialState.snapshot.receivables.length;
    const initialCostCount = initialState.snapshot.costRealizations.length;

    const analysis = analyzeCleanupOpportunities(initialState.snapshot);
    const safeIds = analysis.safeItems.map((i) => i.id);
    const answers: Record<string, string> = {};
    for (const q of analysis.questions) {
      answers[q.id] = q.bestGuessValue;
    }

    const { nextState, run } = executeCleanupBatch(
      initialState,
      safeIds,
      answers,
      'owner-rina',
      'Rapikan data uji',
    );

    expect(run.deletionsCount).toBe(0);
    expect(nextState.snapshot.projects.length).toBe(initialProjectCount);
    expect(nextState.snapshot.receivables.length).toBe(initialRecCount);
    expect(nextState.snapshot.costRealizations.length).toBe(initialCostCount);
    expect(nextState.lastAuditScore).not.toBeNull();
    expect(nextState.lastAuditScore ?? -1).toBeGreaterThan(initialState.lastAuditScore ?? 0);

    const undoneState = undoCleanupBatch(nextState, run.id);
    expect(undoneState.snapshot).toEqual(initialState.snapshot);
    expect(undoneState.lastAuditScore).toBe(initialState.lastAuditScore);
    expect(undoneState.runs[0].status).toBe('undone');
  });
});
