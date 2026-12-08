import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  OFFICIAL_AGENTS,
  getOfficialAgent,
  isEngineActiveAgent,
  toCoreAgentId,
  toHqAgentId,
} from '@agent-core/officialAgents';
import {
  FORBIDDEN_MACHINE_TOKENS,
  formatWorkRatioBadge,
  humanizeAutonomyLabel,
  humanizeImpactKind,
  humanizePlanStatus,
  humanizeSopOrToolTitle,
  normalizeUnifiedStatus,
  sanitizeOwnerText,
} from './agent/workItemLabels';
import {
  buildUnifiedWorkItems,
  computeAgentWorkSummaries,
  createOwnerCommandWorkItem,
  groupRepeatedWorkItems,
} from '../services/workItemsService';
import { AgentOfficePanel } from '../components/dashboard/agent/AgentOfficePanel';
import { WorkItemDetailModal } from '../components/dashboard/agent/WorkItemDetailModal';
import type { AgentInboxRow, AgentTaskRow } from '../services/agentOfficeService';
import type { AgentPlanStepRecord } from '../services/agentPlanService';

describe('Fase F1 — Daftar Resmi 7 Agen, Kamus Bahasa & Model Pekerjaan AI', () => {
  it('(a) menyediakan tepat 7 agen resmi dengan estimator jujur Belum aktif', () => {
    expect(OFFICIAL_AGENTS).toHaveLength(7);
    const coreIds = OFFICIAL_AGENTS.map((a) => a.coreId);
    expect(coreIds).toEqual([
      'manager',
      'project',
      'finance',
      'hr',
      'purchasing',
      'cs',
      'estimator',
    ]);

    expect(isEngineActiveAgent('manager')).toBe(true);
    expect(isEngineActiveAgent('purchasing')).toBe(true);
    expect(isEngineActiveAgent('estimator')).toBe(false);

    const est = getOfficialAgent('estimator');
    expect(est.inactiveBadge).toBe('Belum aktif');
    expect(toCoreAgentId('proyek')).toBe('project');
    expect(toHqAgentId('project')).toBe('proyek');
    expect(toHqAgentId('purchasing')).toBe('purchasing');
  });

  it('(b) memetakan seluruh status tabel sumber ke tepat 5 status terpadu', () => {
    expect(normalizeUnifiedStatus('pending')).toBe('perlu_anda');
    expect(normalizeUnifiedStatus('diusulkan', { requiresApproval: true })).toBe('perlu_anda');
    expect(normalizeUnifiedStatus('failed')).toBe('perlu_anda');
    expect(normalizeUnifiedStatus('tertunda')).toBe('perlu_anda');

    expect(normalizeUnifiedStatus('queued')).toBe('menunggu_giliran');
    expect(normalizeUnifiedStatus('antre')).toBe('menunggu_giliran');
    expect(normalizeUnifiedStatus('disetujui')).toBe('menunggu_giliran');

    expect(normalizeUnifiedStatus('running')).toBe('sedang_dikerjakan');
    expect(normalizeUnifiedStatus('berjalan')).toBe('sedang_dikerjakan');
    expect(normalizeUnifiedStatus('diproses')).toBe('sedang_dikerjakan');

    expect(normalizeUnifiedStatus('executed')).toBe('selesai');
    expect(normalizeUnifiedStatus('done')).toBe('selesai');
    expect(normalizeUnifiedStatus('approved')).toBe('selesai');

    expect(normalizeUnifiedStatus('snoozed')).toBe('ditunda_diabaikan');
    expect(normalizeUnifiedStatus('ditolak')).toBe('ditunda_diabaikan');
    expect(normalizeUnifiedStatus('dilewati')).toBe('ditunda_diabaikan');
  });

  it('(c) menghitung badge, progres rasio, dan fallback jujur tanpa 0/0', () => {
    expect(formatWorkRatioBadge(0, 0, true)).toBe('Siaga');
    expect(formatWorkRatioBadge(0, 0, false)).toBe('Belum aktif');
    expect(formatWorkRatioBadge(2, 5, true)).toBe('2/5');

    const inboxRows: AgentInboxRow[] = [
      {
        id: 'i-1',
        task_id: null,
        action_id: null,
        agent_id: 'finance',
        title: 'DRAF Tindak Lanjut Piutang: Termin Proyek Kemang',
        reason: 'Piutang melewati jatuh tempo 14 hari',
        priority_score: 90,
        impact_rupiah: 45_000_000,
        evidence_refs: ['transactions:tx-1'],
        status: 'pending',
        decided_by: null,
        decided_at: null,
        created_at: '2026-12-07T10:00:00Z',
      },
    ];
    const planSteps: AgentPlanStepRecord[] = [
      {
        id: 's-1',
        orgId: 'org-1',
        planId: 'plan-1',
        seq: 1,
        ownerAgent: 'keuangan',
        domain: 'keuangan',
        title: 'Lengkapi pihak pada transaksi pengeluaran',
        description: 'Transaksi belum memuat nama vendor',
        findingIds: ['f-1'],
        fixClass: 'A_otomatis_reversible',
        risk: 'rendah',
        rupiahImpact: 12_000_000,
        toolName: 'propose_notification',
        intent: 'propose_notification',
        params: {},
        dependsOn: [],
        verification: 'Semua transaksi punya pihak',
        rollbackNote: 'Bisa diurungkan',
        status: 'selesai',
        requiresApproval: false,
        directive: null,
        previousSnapshot: null,
        kanbanColumn: 'selesai',
        result: null,
        reversibleActionId: null,
        evidenceRefs: ['transactions:tx-2'],
        idempotencyKey: 'workitems-test-1',
        approvedBy: null,
        approvedAt: null,
        executedAt: '2026-12-07T11:00:00Z',
        createdAt: '2026-12-07T09:00:00Z',
        updatedAt: '2026-12-07T11:00:00Z',
      },
    ];

    const items = buildUnifiedWorkItems({ orgId: 'org-1', inboxRows, planSteps });
    const summary = computeAgentWorkSummaries(items);

    expect(summary.perluAndaCount).toBe(1);
    expect(summary.selesaiCount).toBe(1);
    expect(summary.totalImpactRp).toBe(45_000_000);
    expect(summary.byAgent.finance.ratioBadge).toBe('1/2');
    expect(summary.byAgent.finance.cornerBadge?.tone).toBe('amber');
    expect(summary.byAgent.finance.cornerBadge?.text).toBe('1 perlu Anda');
    expect(summary.byAgent.estimator.ratioBadge).toBe('Belum aktif');
    expect(summary.byAgent.estimator.cornerBadge?.text).toBe('Belum aktif');
    expect(summary.byAgent.purchasing.ratioBadge).toBe('Siaga');
  });

  it('(d) menerjemahkan & mengelompokkan 10 tugas minta_update_progres_lapangan tanpa jargon mesin', () => {
    const taskRows: AgentTaskRow[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `task-${idx + 1}`,
      sop_id: 'minta_update_progres_lapangan',
      assigned_agent: 'project',
      status: 'queued',
      priority: 60,
      payload: {
        work_item_id: `wi-${idx + 1}`,
        item_name: `Pekerjaan Struktur Lantai ${idx + 1}`,
      },
      evidence_refs: [],
      last_error: null,
      created_at: `2026-12-06T16:22:0${idx % 10}Z`,
      updated_at: `2026-12-06T16:22:0${idx % 10}Z`,
    }));

    const items = buildUnifiedWorkItems({ orgId: 'intero-sim', taskRows });
    expect(items).toHaveLength(10);

    for (const item of items) {
      const visibleBlob = `${item.title} ${item.subtitle} ${item.statusLabel} ${item.originLabel}`;
      for (const forbidden of FORBIDDEN_MACHINE_TOKENS) {
        expect(visibleBlob.toLowerCase()).not.toContain(forbidden.toLowerCase());
      }
      expect(item.title).toContain('Meminta kabar progres lapangan');
      expect(item.title).toContain('Pekerjaan Struktur Lantai');
    }

    const grouped = groupRepeatedWorkItems(items);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].groupCount).toBe(10);
    expect(grouped[0].childItems).toHaveLength(10);
    expect(grouped[0].title).toContain('(10 item proyek)');

    const summary = computeAgentWorkSummaries(items);
    expect(summary.menungguGiliranCount).toBe(10);
    expect(summary.byAgent.project.menungguGiliranCount).toBe(10);
    expect(summary.byAgent.project.cornerBadge?.text).toBe('10 antre');
  });

  it('(e) perintah pemilik lewat chat menghasilkan WorkItem dengan origin perintah_pemilik', async () => {
    const res = await createOwnerCommandWorkItem({
      orgId: 'demo',
      demoActive: true,
      agentId: 'finance',
      instruction: 'Cek tagihan proyek Kemang yang jatuh tempo minggu ini',
      chatSessionId: 'chat-demo-1',
    });

    expect(res.item.origin).toBe('perintah_pemilik');
    expect(res.item.originLabel).toBe('Perintah Anda');
    expect(res.item.agentId).toBe('finance');
    expect(res.item.status).toBe('menunggu_giliran');

    const summary = computeAgentWorkSummaries([res.item]);
    expect(summary.byAgent.finance.menungguGiliranCount).toBe(1);
  });

  it('(f) kamus bahasa manusia membersihkan seluruh token teknis & istilah E1', () => {
    expect(sanitizeOwnerText('DRAF Tindak Lanjut Piutang · status: draft')).toBe(
      'Tindak Lanjut Piutang · menunggu persetujuan Anda',
    );
    expect(sanitizeOwnerText('Nilai audit perlu_data · queued')).toBe(
      'Nilai audit belum ada data yang bisa diukur · menunggu giliran',
    );
    expect(humanizeSopOrToolTitle('minta_update_progres_lapangan', 'Pondasi'))
      .toBe('Meminta kabar progres lapangan dari penanggung jawab proyek — Pondasi');
    expect(humanizeAutonomyLabel('L1')).toContain('izin');
    expect(humanizeImpactKind('uang_keluar_tanpa_pasangan')).toContain('pihak');
    expect(humanizePlanStatus('tertunda')).toContain('coba lagi');
  });

  it('(g) paritas hitungan seragam lintas AgentOfficePanel & Ringkasan tanpa 0/0', () => {
    const taskRows: AgentTaskRow[] = [
      {
        id: 't-1',
        sop_id: 'minta_update_progres_lapangan',
        assigned_agent: 'project',
        status: 'queued',
        priority: 60,
        payload: { item_name: 'Rumah Kemang' },
        evidence_refs: [],
        last_error: null,
        created_at: '2026-12-08T01:00:00Z',
        updated_at: '2026-12-08T01:00:00Z',
      },
    ];
    const items = buildUnifiedWorkItems({ orgId: 'org-1', taskRows });
    const summary = computeAgentWorkSummaries(items);

    // Pastikan byAgent['project'] == byHqAgent['proyek']
    expect(summary.byAgent.project.menungguGiliranCount).toBe(1);
    expect(summary.byHqAgent.proyek.menungguGiliranCount).toBe(1);
    expect(summary.byAgent.project.ratioBadge).toBe('0/1');
    expect(summary.byAgent.estimator.ratioBadge).toBe('Belum aktif');

    const panelHtml = renderToStaticMarkup(
      createElement(AgentOfficePanel, {
        coreAgentId: 'project',
        summary: summary.byAgent.project,
        workItems: summary.groupedItems.filter((i) => i.agentId === 'project'),
        recentActions: [],
        paused: false,
        systemActive: true,
        autonomyLevel: 'L1',
        canControlPause: true,
        demoActive: false,
        onTogglePause: () => {},
        onSelectWorkItem: () => {},
        onOpenDrawer: () => {},
        onDiscussInChat: () => {},
        onOpenRelatedModule: () => {},
      }),
    );
    expect(panelHtml).toContain('Agen Proyek');
    expect(panelHtml).toContain('Meminta kabar progres lapangan');
    expect(panelHtml).not.toContain('0/0');
  });

  it('(h) tidak ada token mesin terlarang yang tampil di luar blok Detail teknis terlipat', () => {
    const taskRows: AgentTaskRow[] = [
      {
        id: 't-2',
        sop_id: 'minta_update_progres_lapangan',
        assigned_agent: 'project',
        status: 'queued',
        priority: 80,
        payload: { item_name: 'Renovasi BSD' },
        evidence_refs: [],
        last_error: null,
        created_at: '2026-12-08T02:00:00Z',
        updated_at: '2026-12-08T02:00:00Z',
      },
    ];
    const items = buildUnifiedWorkItems({ orgId: 'org-1', taskRows });
    const summary = computeAgentWorkSummaries(items);

    const panelHtml = renderToStaticMarkup(
      createElement(AgentOfficePanel, {
        coreAgentId: 'project',
        summary: summary.byAgent.project,
        workItems: summary.groupedItems,
        recentActions: [],
        paused: false,
        systemActive: true,
        autonomyLevel: 'L1',
        canControlPause: true,
        demoActive: false,
        onTogglePause: () => {},
        onSelectWorkItem: () => {},
        onOpenDrawer: () => {},
        onDiscussInChat: () => {},
        onOpenRelatedModule: () => {},
      }),
    );

    const modalHtml = renderToStaticMarkup(
      createElement(WorkItemDetailModal, {
        item: items[0],
        onClose: () => {},
      }),
    );

    const stripDetails = (html: string) => html.replace(/<details[\s\S]*?<\/details>/gi, '');
    const visiblePanel = stripDetails(panelHtml);
    const visibleModal = stripDetails(modalHtml);

    for (const forbidden of FORBIDDEN_MACHINE_TOKENS) {
      expect(visiblePanel.toLowerCase()).not.toContain(forbidden.toLowerCase());
      expect(visibleModal.toLowerCase()).not.toContain(forbidden.toLowerCase());
    }
  });
});
