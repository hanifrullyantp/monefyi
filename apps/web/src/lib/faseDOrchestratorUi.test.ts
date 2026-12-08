import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import KantorAiChatPanel from '../components/agent/KantorAiChatPanel';
import NotificationAiCard from '../components/dashboard/orchestrator/NotificationAiCard';
import OrchestratorPlanCard from '../components/dashboard/orchestrator/OrchestratorPlanCard';
import OrchestratorPlanPage from '../components/dashboard/orchestrator/OrchestratorPlanPage';
import PlanExecutionResultPage from '../components/dashboard/orchestrator/PlanExecutionResultPage';
import {
  buildAutoSessionTitle,
  buildRollingSummary,
  filterAndSortSessions,
  type ChatSessionItem,
} from '../services/agentChatSessionService';
import {
  createDemoAuditFixture,
  validateKanbanTransition,
} from '../services/agentPlanService';
import {
  DASHBOARD_VIEW_OPTIONS,
  resolveDashboardView,
} from './dashboard/dashboardView';

describe('Fase D Orchestrator UI, Multi-Session Chat & Safe Kanban (D4–D7)', () => {
  it('merutekan view rencana dan perbaikan dengan benar di Dashboard', () => {
    expect(resolveDashboardView('rencana')).toBe('rencana');
    expect(resolveDashboardView('plan')).toBe('rencana');
    expect(resolveDashboardView('perbaikan')).toBe('perbaikan');
    expect(resolveDashboardView('hasil')).toBe('perbaikan');
    expect(DASHBOARD_VIEW_OPTIONS.map((o) => o.id)).toEqual([
      'ringkasan',
      'chat',
      'monitor',
      'model',
      'audit',
      'rencana',
      'perbaikan',
    ]);
  });

  it('menghasilkan fixture audit Demo dan menjaga aturan transisi Kanban aman', () => {
    const overview = createDemoAuditFixture();
    expect(overview.notice?.kind).toBe('data_tidak_rapi');
    expect(overview.steps.length).toBeGreaterThanOrEqual(4);
    expect(overview.limitations.length).toBeGreaterThanOrEqual(1);

    const classB = overview.steps.find((s) => s.fixClass === 'B_draf_persetujuan') ?? overview.steps[0];
    expect(validateKanbanTransition(classB, 'selesai', 'owner').allowed).toBe(false);
    expect(validateKanbanTransition(classB, 'dikerjakan', 'owner').allowed).toBe(false);

    if (classB.fixClass === 'B_draf_persetujuan') {
      expect(validateKanbanTransition(classB, 'direncanakan', 'worker').allowed).toBe(false);
      expect(validateKanbanTransition(classB, 'direncanakan', 'owner').allowed).toBe(true);
    }

    const classD = overview.steps.find((s) => s.fixClass === 'D_keterbatasan_sistem');
    if (classD) {
      expect(validateKanbanTransition(classD, 'direncanakan', 'owner').allowed).toBe(false);
    }
  });

  it('merender NotificationAiCard, OrchestratorPlanCard, Halaman Rencana, dan Halaman Perbaikan tanpa error SSR', () => {
    const overview = createDemoAuditFixture();

    const notifHtml = renderToStaticMarkup(
      createElement(NotificationAiCard, {
        overview,
        quotaInfo: { ok: true, configured: true, isFreeTier: true, limitRemaining: 980, usageDaily: 20 },
        openRouterConfigured: true,
        demoActive: false,
        scanning: false,
        synthesizing: false,
        executing: false,
        onScanNow: () => {},
        onSnoozeNotice: () => {},
        onStartOrContinuePlan: () => {},
        onOpenPlanPage: () => {},
        onOpenExecutionPage: () => {},
        onOpenModelSettings: () => {},
      }),
    );
    expect(notifHtml).toContain('Notifikasi AI');
    expect(notifHtml).toContain('Skor Kerapian Bisnis');
    expect(notifHtml).toContain('Status Asisten AI');

    const cardHtml = renderToStaticMarkup(
      createElement(OrchestratorPlanCard, {
        plan: overview.activePlan,
        steps: overview.steps,
        onOpenPlan: () => {},
        onOpenExecution: () => {},
        onDiscussPlan: () => {},
      }),
    );
    expect(cardHtml).toContain('Rencana Orkestrator');
    expect(cardHtml).toContain('General Manager');

    const planPageHtml = renderToStaticMarkup(
      createElement(OrchestratorPlanPage, {
        overview,
        selectedPlan: overview.activePlan,
        demoActive: true,
        synthesizing: false,
        executing: false,
        busyStepId: null,
        onSelectPlanId: () => {},
        onBackToSummary: () => {},
        onOpenExecutionPage: () => {},
        onContinuePlan: () => {},
        onApproveBatch: async () => {},
        onRejectStep: async () => {},
        onReviseStep: async () => {},
        onCreateRevision: async () => {},
        onExecuteAction: async () => {},
        onSendQuoteToChat: () => {},
      }),
    );
    expect(planPageHtml).toContain('Kelompok Masalah');
    expect(planPageHtml).toContain('Data yang Dijaga');

    const execHtml = renderToStaticMarkup(
      createElement(PlanExecutionResultPage, {
        overview,
        selectedPlan: overview.activePlan,
        busyStepId: null,
        onSelectPlanId: () => {},
        onOpenPlanPage: () => {},
        onBackToSummary: () => {},
        onUndoStep: async () => {},
        onReviewLimitation: async () => {},
      }),
    );
    expect(execHtml).toContain('Antrean Keluhan Sistem (Kelas D)');
    expect(execHtml).toContain('Riwayat Rencana');
  });

  it('mengelola sesi chat multi-sesi (cari, pin, arsip tanpa hapus, rolling summary) & merender panel chat terhubung rencana', () => {
    expect(buildAutoSessionTitle('Tolong cek piutang Ruko Kemang', 'Ruko Kemang')).toContain('Ruko Kemang');
    const summary = buildRollingSummary([
      {
        id: 'm1',
        runId: null,
        role: 'user',
        agentId: 'manager',
        content: 'Cek tagihan terlambat',
        attachments: [],
        toolTrace: [],
        evidenceRefs: [],
        modelUsed: null,
        degraded: false,
        promptTokens: 0,
        completionTokens: 0,
        costUsd: 0,
        latencyMs: null,
        createdAt: '2026-12-07T00:00:00Z',
      },
    ]);
    expect(summary).toContain('Cek tagihan terlambat');

    const sessions: ChatSessionItem[] = [
      {
        id: 's1',
        orgId: 'org-1',
        userId: 'u-1',
        title: 'Audit Kas Kemang',
        scopeType: 'proyek',
        scopeId: 'p1',
        scopeLabel: 'Ruko Kemang',
        pinned: true,
        archived: false,
        rollingSummary: 'Kas aman',
        parentSessionId: null,
        forkedFromMessageId: null,
        lastMessageAt: '2026-12-07T02:00:00Z',
        createdAt: '2026-12-07T01:00:00Z',
        updatedAt: '2026-12-07T02:00:00Z',
      },
      {
        id: 's2',
        orgId: 'org-1',
        userId: 'u-1',
        title: 'Arsip Lama',
        scopeType: 'global',
        scopeId: null,
        scopeLabel: null,
        pinned: false,
        archived: true,
        rollingSummary: '',
        parentSessionId: null,
        forkedFromMessageId: null,
        lastMessageAt: '2026-12-06T02:00:00Z',
        createdAt: '2026-12-06T01:00:00Z',
        updatedAt: '2026-12-06T02:00:00Z',
      },
    ];

    expect(filterAndSortSessions(sessions, '', false).map((s) => s.id)).toEqual(['s1']);
    expect(filterAndSortSessions(sessions, '', true).map((s) => s.id)).toEqual(['s1', 's2']);

    const overview = createDemoAuditFixture();
    const html = renderToStaticMarkup(
      createElement(KantorAiChatPanel, {
        messages: [],
        sessions,
        activeSessionId: 's1',
        activePlan: overview.activePlan,
        ownerQueue: [],
        reversibleUndoList: [],
        isWorker: false,
        demoActive: false,
        openRouterConfigured: true,
        sending: false,
        busyInboxId: null,
        busyUndoId: null,
        canUndo: true,
        onSendMessage: () => {},
        onDecideInbox: () => {},
        onUndoAction: () => {},
        onOpenSettingsTab: () => {},
        onOpenLegacyModal: () => {},
      }),
    );
    expect(html).toContain('Sesi Percakapan');
    expect(html).toContain('Audit Kas Kemang');
    expect(html).toContain('Rencana Orkestrasi Perbaikan Demo');

    // Empty plan state must render cleanly without Rules-of-Hooks issues
    const emptyPlanHtml = renderToStaticMarkup(
      createElement(OrchestratorPlanPage, {
        overview: { ...overview, plans: [], activePlan: null, steps: [] },
        selectedPlan: null,
        demoActive: true,
        synthesizing: false,
        executing: false,
        busyStepId: null,
        onSelectPlanId: () => {},
        onBackToSummary: () => {},
        onOpenExecutionPage: () => {},
        onContinuePlan: () => {},
        onApproveBatch: async () => {},
        onRejectStep: async () => {},
        onReviseStep: async () => {},
        onCreateRevision: async () => {},
        onExecuteAction: async () => {},
        onSendQuoteToChat: () => {},
      }),
    );
    expect(emptyPlanHtml).toContain('Detail Perbaikan Data Usaha');

    const criticalStep = {
      ...overview.steps[0],
      fixClass: 'B_draf_persetujuan' as const,
      risk: 'kritis' as const,
      kanbanColumn: 'menunggu_persetujuan' as const,
    };
    expect(validateKanbanTransition(criticalStep, 'direncanakan', 'manager').allowed).toBe(false);
    expect(validateKanbanTransition(criticalStep, 'direncanakan', 'owner').allowed).toBe(true);
  });

  it('NotificationAiCard never claims mock 100/100 when health & notice are absent and renders compact Data Kerapian Bisnis', () => {
    const emptyOverview = {
      notice: null,
      health: null,
      plans: [],
      activePlan: null,
      steps: [],
      events: [],
      findings: [],
      limitations: [],
    };
    const emptyCompactHtml = renderToStaticMarkup(
      createElement(NotificationAiCard, {
        overview: emptyOverview,
        quotaInfo: null,
        openRouterConfigured: false,
        demoActive: false,
        scanning: false,
        synthesizing: false,
        executing: false,
        compact: true,
        onScanNow: () => {},
        onSnoozeNotice: () => {},
        onStartOrContinuePlan: () => {},
        onOpenPlanPage: () => {},
        onOpenExecutionPage: () => {},
        onOpenModelSettings: () => {},
      }),
    );
    expect(emptyCompactHtml).toContain('Data Kerapian Bisnis');
    expect(emptyCompactHtml).toContain('Belum ada data');
    expect(emptyCompactHtml).not.toContain('100/100');

    const measuredOverview = createDemoAuditFixture();
    const measuredCompactHtml = renderToStaticMarkup(
      createElement(NotificationAiCard, {
        overview: measuredOverview,
        quotaInfo: null,
        openRouterConfigured: false,
        demoActive: true,
        scanning: false,
        synthesizing: false,
        executing: false,
        compact: true,
        onScanNow: () => {},
        onSnoozeNotice: () => {},
        onStartOrContinuePlan: () => {},
        onOpenPlanPage: () => {},
        onOpenExecutionPage: () => {},
        onOpenModelSettings: () => {},
      }),
    );
    expect(measuredCompactHtml).toContain('Data Kerapian Bisnis');
    expect(measuredCompactHtml).toContain(`${measuredOverview.health?.totalScore}/100`);
  });
});
