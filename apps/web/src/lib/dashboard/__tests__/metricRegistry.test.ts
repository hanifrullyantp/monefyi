import { describe, expect, it } from 'vitest';
import { runBusinessAudit, type BusinessAuditSnapshot } from '@agent-core/businessAuditor';
import {
  HOMEPAGE_REQUIRED_METRIC_IDS,
  METRIC_REGISTRY,
} from '../metricRegistry';

describe('metricRegistry & businessAuditor deduplication (B2 + B3)', () => {
  it('defines plain-language labels, formulas, sources, and periods for every metric', () => {
    for (const id of HOMEPAGE_REQUIRED_METRIC_IDS) {
      expect(METRIC_REGISTRY[id]).toBeDefined();
    }
    for (const def of Object.values(METRIC_REGISTRY)) {
      expect(def.plainLabel.trim().length).toBeGreaterThan(2);
      expect(def.formulaPlain.trim().length).toBeGreaterThan(10);
      expect(def.source.trim().length).toBeGreaterThan(3);
      expect(def.periodLabel.trim().length).toBeGreaterThan(2);
      expect(def.emptyLabel.trim().length).toBeGreaterThan(0);
    }
  });

  it('deduplicates rupiahImpact per unique entity and excludes journal-backed expenses from damage claim', () => {
    const snap: BusinessAuditSnapshot = {
      orgId: 'org-dedup-test',
      todayIso: '2026-12-07',
      projects: [
        {
          id: 'p1',
          name: 'Kanopi Workshop',
          status: 'active',
          progress_pct: 10,
          total_budget: 100_000_000,
          planned_end: '2026-09-01',
          updated_at: '2026-09-01T00:00:00Z',
        },
      ],
      workItems: [],
      rapItems: [
        { id: 'rap-1', project_id: 'p1', name: 'Besi', quantity: 100, unit_price: 500_000 },
      ],
      costRealizations: [
        {
          id: 'c1',
          project_id: 'p1',
          rap_item_id: 'rap-1',
          date: '2026-11-01',
          description: 'Besi',
          total_amount: 50_000_000,
          receipt_url: null,
          journal_entry_id: 'j1', // sudah ada jurnal!
        },
      ],
      dailyLogs: [],
      receivables: [
        {
          id: 'r1',
          debtor_name: 'Klien A',
          amount: 1_504_000,
          paid_amount: 0,
          due_date: '2026-06-26',
          status: 'open',
          party_id: null, // memicu BOTH piutang_jatuh_tempo AND pihak_master_kosong pada entitas yang sama!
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

    const { health } = runBusinessAudit(snap);
    // Tanpa deduplikasi, r1 dihitung 2x (3.008.000), p1 dihitung 2x (100jt + 90jt), dan c1 ditambah 50jt -> ~243jt!
    // Dengan deduplikasi: p1 max(100jt, 90jt) = 100jt + r1 max(1.504.000, 1.504.000) = 1.504.000; c1 dikecualikan karena ber-jurnal.
    expect(health.totalRupiahImpact).toBe(101_504_000);
    expect(health.rawSumRupiahImpact).toBeGreaterThan(health.totalRupiahImpact);
    expect(health.rupiahImpactBreakdown?.overdueReceivablesRp).toBe(1_504_000);
    expect(health.rupiahImpactBreakdown?.missingReceiptsRp).toBe(50_000_000);
  });
});
