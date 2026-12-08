import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeFindingsReconciliation,
  runBusinessAudit,
  summarizeImpactByKind,
  type AuditFindingDraft,
  type BusinessAuditSnapshot,
} from '@agent-core/businessAuditor';
import { buildPlanFromFindings, projectHealthAfterSteps } from '@agent-core/planOrchestrator';
import { resolveChatStarterContext } from '../chatClarificationBank';

function makeEmptySnapshot(todayIso = '2026-12-08'): BusinessAuditSnapshot {
  return {
    orgId: 'org-test',
    todayIso,
    projects: [],
    workItems: [],
    rapItems: [],
    costRealizations: [],
    dailyLogs: [],
    projectIncomes: [],
    receivables: [],
    payables: [],
    journalEntries: [],
    journalLines: [],
    financeAccounts: [],
    opexRealizations: [],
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
    inventoryItems: [],
  };
}

describe('Fase E Truth, Reconciliation & Anti-Fake Source Gates', () => {
  it('returns null score / belum_dipindai on empty snapshot without fake 100 or 70 fallback', () => {
    const result = runBusinessAudit(makeEmptySnapshot());
    expect(result.health.totalScore).toBeNull();
    expect(result.findings).toHaveLength(0);
    for (const d of result.health.domains) {
      expect(d.status).toBe('belum_dipindai');
      expect(d.score).toBeNull();
    }
  });

  it('reconciles total findings across domains, clusters, and list with 0 mismatch', () => {
    const snap = makeEmptySnapshot();
    snap.projects.push({
      id: 'proj-1',
      name: 'Kanopi Workshop',
      status: 'Aktif',
      planned_start: '2026-01-01',
      planned_end: '2026-09-01',
      total_budget: 100_000_000,
      progress_pct: 20,
    });
    snap.receivables.push({
      id: 'rec-1',
      debtor_name: 'WORKSHOP A',
      debtor_project_id: 'proj-1',
      amount: 15_000_000,
      paid_amount: 0,
      due_date: '2026-06-01',
      status: 'pending',
    });
    snap.costRealizations.push(
      {
        id: 'cr-1',
        project_id: 'proj-1',
        description: 'Besi galvanis',
        total_amount: 2_500_000,
        receipt_url: null,
        date: '2026-11-10',
      },
      {
        id: 'cr-2',
        project_id: 'proj-1',
        description: 'Besi galvanis tambahan',
        total_amount: 1_500_000,
        receipt_url: null,
        date: '2026-11-11',
      },
    );

    const audit = runBusinessAudit(snap);
    const plan = buildPlanFromFindings({
      findings: audit.findings,
      health: audit.health,
      snapshot: snap,
    });
    const clusterTotal = plan.clusters.reduce((sum, c) => sum + c.findingCount, 0);
    const rec = computeFindingsReconciliation({
      findings: audit.findings,
      clustersCountBySum: clusterTotal,
      domainBreakdown: audit.health.domains,
      listRowCount: audit.findings.length,
    });

    expect(rec.reconciled).toBe(true);
    expect(rec.totalFindings).toBe(audit.findings.length);
    expect(rec.sumByDomain).toBe(rec.totalFindings);
    expect(rec.sumByCluster).toBe(rec.totalFindings);
    expect(rec.mismatches).toHaveLength(0);

    const broken = computeFindingsReconciliation({
      findings: audit.findings,
      clustersCountBySum: clusterTotal,
      domainBreakdown: audit.health.domains,
      listRowCount: Math.max(0, audit.findings.length - 1),
    });
    expect(broken.reconciled).toBe(false);
    expect(broken.mismatches.length).toBeGreaterThan(0);
  });

  it('maintains strict score monotonicity and avoids premature saturation to 0', () => {
    const fewSnap = makeEmptySnapshot();
    const manySnap = makeEmptySnapshot();
    for (let i = 0; i < 60; i++) {
      const cr = {
        id: `cr-${i}`,
        project_id: 'p1',
        description: `Item ${i}`,
        total_amount: 500_000,
        receipt_url: i < 5 ? 'https://cdn.example.com/ok.jpg' : null,
        date: '2026-12-01',
      };
      manySnap.costRealizations.push(cr);
      if (i < 15) {
        fewSnap.costRealizations.push(cr);
      }
    }
    fewSnap.projects.push({ id: 'p1', name: 'P1', status: 'Aktif' });
    manySnap.projects.push({ id: 'p1', name: 'P1', status: 'Aktif' });

    const fewAudit = runBusinessAudit(fewSnap);
    const manyAudit = runBusinessAudit(manySnap);

    const fewFinance = fewAudit.health.domains.find((d) => d.domain === 'keuangan')?.score ?? 0;
    const manyFinance = manyAudit.health.domains.find((d) => d.domain === 'keuangan')?.score ?? 0;

    expect(fewFinance).toBeGreaterThan(0);
    expect(manyFinance).toBeGreaterThan(0);
    expect(fewFinance).toBeGreaterThan(manyFinance);
  });

  it('deduplicates rupiah impact per entity within the same impactKind', () => {
    const duplicateEntityFindings: AuditFindingDraft[] = [
      {
        dedupeKey: 'k1:proj-99',
        rootCauseKey: 'tenggat_terlewat',
        domain: 'proyek',
        detector: 'tenggat_terlewat',
        severity: 'tinggi',
        title: 'Proyek A lewat jadwal',
        description: 'Lewat jadwal',
        entityType: 'project',
        entityId: 'proj-99',
        rupiahImpact: 120_000_000,
        evidenceRefs: ['projects:proj-99'],
        ageDays: 10,
      },
      {
        dedupeKey: 'k2:proj-99',
        rootCauseKey: 'proyek_stagnan_n_hari',
        domain: 'proyek',
        detector: 'proyek_stagnan_n_hari',
        severity: 'sedang',
        title: 'Proyek A belum ada update',
        description: 'Stagnan',
        entityType: 'project',
        entityId: 'proj-99',
        rupiahImpact: 120_000_000,
        evidenceRefs: ['projects:proj-99'],
        ageDays: 12,
      },
    ];
    const summary = summarizeImpactByKind(duplicateEntityFindings);
    const bucket = summary.nilai_pekerjaan_terancam;
    expect(bucket).toBeDefined();
    expect(bucket.findingCount).toBe(2);
    expect(bucket.entityCount).toBe(1);
    expect(bucket.totalRp).toBe(120_000_000);
  });

  it('honestly computes projected health only improving when findings drop', () => {
    const snap = makeEmptySnapshot();
    snap.projects.push({
      id: 'p1',
      name: 'Renovasi Ruko',
      status: 'Aktif',
      planned_start: '2026-01-01',
      planned_end: '2026-08-01',
      total_budget: 50_000_000,
    });
    const audit = runBusinessAudit(snap);
    const plan = buildPlanFromFindings({ findings: audit.findings, health: audit.health, snapshot: snap });

    const before = audit.health.totalScore ?? 0;
    const afterFull = projectHealthAfterSteps({
      findings: audit.findings,
      healthBefore: audit.health,
      steps: plan.steps,
      snapshot: snap,
    });
    expect(afterFull.projectedTotalScore).not.toBeNull();
    expect(afterFull.projectedTotalScore ?? 0).toBeGreaterThanOrEqual(before);

    const afterZeroSteps = projectHealthAfterSteps({
      findings: audit.findings,
      healthBefore: audit.health,
      steps: [],
      snapshot: snap,
    });
    expect(afterZeroSteps.projectedTotalScore).toBeNull();
  });

  it('provides contextual chat starter chips for zero-history and quoted finding states', () => {
    const general = resolveChatStarterContext({
      findings: [],
      activePlan: null,
    });
    expect(general.chips.length).toBeGreaterThanOrEqual(3);
    expect(general.greetingTitle.length).toBeGreaterThan(5);

    const specific = resolveChatStarterContext({
      quotedText: 'piutang_jatuh_tempo: WORKSHOPS Rp 5 jt',
      scopeLabel: 'Piutang Jatuh Tempo',
      scopeId: 'piutang_jatuh_tempo',
    });
    expect(specific.hasSpecificContext).toBe(true);
    expect(specific.chips.length).toBeGreaterThanOrEqual(2);
    expect(specific.nextActions.some((a) => a.action === 'open_plan')).toBe(true);
  });

  it('contains zero fabricated sparklines, weights, or fake statuses in production source files', () => {
    const webRoot = path.resolve(__dirname, '../../../..');
    const adapterSrc = fs.readFileSync(
      path.join(webRoot, 'src/lib/dashboard/futuristicAdapter.ts'),
      'utf8',
    );
    const hqServiceSrc = fs.readFileSync(
      path.join(webRoot, 'src/services/hqAgentOfficeService.ts'),
      'utf8',
    );
    const heroSrc = fs.readFileSync(
      path.join(webRoot, 'src/components/dashboard/futuristic/HeroSection.tsx'),
      'utf8',
    );
    const portfolioSrc = fs.readFileSync(
      path.join(webRoot, 'src/components/dashboard/futuristic/ProjectPortfolioCard.tsx'),
      'utf8',
    );

    const forbiddenPatterns = [
      '+6,2%',
      '42, 48, 45',
      '0.08, 0.12',
      'Sinkron',
      'Jadwal berjalan',
      'kru aktif',
      'Perintahkan Ruang GM',
    ];
    for (const pattern of forbiddenPatterns) {
      expect(adapterSrc).not.toContain(pattern);
      expect(hqServiceSrc).not.toContain(pattern);
      expect(heroSrc).not.toContain(pattern);
    }

    expect(portfolioSrc).toContain('Kelengkapan');
    expect(portfolioSrc).not.toContain('>Akurasi<');
    expect(heroSrc).toContain('Bantuan');
    expect(heroSrc).toContain('Minta bantuan AI');
  });
});
