import {
  OFFICIAL_AGENTS,
  getOfficialAgent,
  type OfficialCoreAgentId,
  type OfficialHqAgentId,
} from '@agent-core/officialAgents';
import {
  ORIGIN_LABELS,
  UNIFIED_STATUS_META,
  formatWorkRatioBadge,
  humanizeAutonomyLabel,
  humanizeSopOrToolTitle,
  normalizeUnifiedStatus,
  sanitizeOwnerText,
  type UnifiedWorkStatus,
  type WorkItemOrigin,
  type WorkItemSourceTable,
} from '../lib/agent/workItemLabels';
import { formatHonestIdr } from '../lib/dashboard/honestNumberFormat';
import type { Decision } from '../lib/dashboard/futuristicAdapter';
import type { AgentInboxRow, AgentTaskRow } from './agentOfficeService';
import type { AgentNoticeRecord, AgentPlanStepRecord } from './agentPlanService';
import { supabase } from '../lib/supabase';

export interface AgentWorkItem {
  id: string;
  orgId: string;
  agentId: OfficialCoreAgentId;
  hqAgentId: OfficialHqAgentId;
  agentName: string;
  agentRole: string;
  sourceTable: WorkItemSourceTable;
  sourceId: string;
  title: string;
  subtitle: string;
  reasonText: string;
  planActionText: string;
  affectedText: string;
  status: UnifiedWorkStatus;
  statusLabel: string;
  origin: WorkItemOrigin;
  originLabel: string;
  rupiahImpact: number;
  priorityScore: number;
  requiresApproval: boolean;
  planId?: string | null;
  parentTaskId?: string | null;
  moduleTab: string;
  createdAt: string;
  updatedAt: string;
  groupCount: number;
  groupKey?: string;
  childItems?: AgentWorkItem[];
  decision?: Decision;
  planStep?: AgentPlanStepRecord;
  inboxRow?: AgentInboxRow;
  technicalMeta: {
    rawTable: string;
    rawId: string;
    rawStatus: string;
    rawTitle: string;
    sopOrTool?: string;
    autonomyLevel?: string;
    evidenceRefs: string[];
    rawPayload?: Record<string, unknown>;
  };
}

export interface AgentWorkSummary {
  coreId: OfficialCoreAgentId;
  hqId: OfficialHqAgentId;
  name: string;
  shortName: string;
  engineActive: boolean;
  inactiveBadge: string | null;
  perluAndaCount: number;
  menungguGiliranCount: number;
  sedangDikerjakanCount: number;
  selesaiCount: number;
  ditundaCount: number;
  activeCount: number;
  totalCount: number;
  /** 0..100 rasio selesai/total, atau 0 saat tidak ada pekerjaan */
  progressPercent: number;
  ratioBadge: string;
  cornerBadge:
    | { kind: 'approval'; count: number; text: string; tone: 'amber' }
    | { kind: 'running'; count: number; text: string; tone: 'emerald' }
    | { kind: 'queue'; count: number; text: string; tone: 'sky' }
    | { kind: 'inactive'; text: string; tone: 'slate' }
    | null;
  oneLineStatus: string;
}

export interface OrgWorkItemSummary {
  items: AgentWorkItem[];
  groupedItems: AgentWorkItem[];
  perluAndaItems: AgentWorkItem[];
  totalCount: number;
  perluAndaCount: number;
  menungguGiliranCount: number;
  sedangDikerjakanCount: number;
  selesaiCount: number;
  ditundaCount: number;
  totalImpactRp: number;
  byAgent: Record<OfficialCoreAgentId, AgentWorkSummary>;
  byHqAgent: Record<OfficialHqAgentId, AgentWorkSummary>;
}

function extractRefList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const r of raw) {
    if (typeof r === 'string' && r.trim()) {
      out.push(r.trim());
    } else if (r && typeof r === 'object') {
      const rec = r as Record<string, unknown>;
      const tbl = typeof rec.table === 'string' ? rec.table.trim() : '';
      const id = typeof rec.id === 'string' || typeof rec.id === 'number' ? String(rec.id).trim() : '';
      if (tbl && id) out.push(`${tbl}:${id}`);
    }
  }
  return Array.from(new Set(out));
}

function detectOrigin(evidenceRefs: unknown, payload?: Record<string, unknown> | null): WorkItemOrigin {
  const payloadOrigin = typeof payload?.origin === 'string' ? payload.origin : '';
  if (payloadOrigin === 'perintah_pemilik' || payloadOrigin === 'jadwal_rutin') {
    return payloadOrigin;
  }
  const refs = extractRefList(evidenceRefs);
  if (refs.some((r) => r.includes('perintah_pemilik'))) return 'perintah_pemilik';
  if (refs.some((r) => r.includes('jadwal_rutin'))) return 'jadwal_rutin';
  return 'inisiatif_ai';
}

function parseNumeric(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

export function buildUnifiedWorkItems(input: {
  orgId: string;
  decisions?: Decision[];
  inboxRows?: AgentInboxRow[];
  taskRows?: AgentTaskRow[];
  planSteps?: AgentPlanStepRecord[];
  notices?: AgentNoticeRecord[];
  localCommands?: AgentWorkItem[];
}): AgentWorkItem[] {
  const {
    orgId,
    decisions = [],
    inboxRows = [],
    taskRows = [],
    planSteps = [],
    notices = [],
    localCommands = [],
  } = input;

  const items: AgentWorkItem[] = [];
  const seenSourceKeys = new Set<string>();
  const decisionByInboxId = new Map<string, Decision>();
  for (const d of decisions) {
    if (d.inboxItem?.id) decisionByInboxId.set(d.inboxItem.id, d);
    decisionByInboxId.set(d.id, d);
  }

  // 1. Inbox rows (atau Decisions yang terikat ke inbox)
  for (const row of inboxRows) {
    const agent = getOfficialAgent(row.agent_id);
    const status = normalizeUnifiedStatus(row.status, { sourceTable: 'inbox', requiresApproval: row.status === 'pending' });
    const origin = detectOrigin(row.evidence_refs);
    const decision = decisionByInboxId.get(row.id);
    const impact = Math.max(0, Number(row.impact_rupiah ?? decision?.exactAmountRp ?? 0));
    const title = sanitizeOwnerText(decision?.title ?? row.title, 'Perlu persetujuan Anda');
    const reasonText = sanitizeOwnerText(row.reason || decision?.detail, 'Agen menyiapkan draf ini berdasarkan data terbaru untuk Anda tinjau.');
    const refs = extractRefList(row.evidence_refs);

    seenSourceKeys.add(`inbox:${row.id}`);
    items.push({
      id: `inbox:${row.id}`,
      orgId,
      agentId: agent.coreId,
      hqAgentId: agent.hqId,
      agentName: agent.name,
      agentRole: agent.roleTitle,
      sourceTable: 'inbox',
      sourceId: row.id,
      title,
      subtitle: impact > 0 ? `Nilai terkait ${formatHonestIdr(impact, { exact: true })}` : reasonText,
      reasonText,
      planActionText: decision?.sop ? sanitizeOwnerText(decision.sop) : 'Menunggu persetujuan Anda sebelum agen melanjutkan.',
      affectedText: refs.length > 0 ? `${refs.length} data usaha terkait` : agent.domainLabel,
      status,
      statusLabel: UNIFIED_STATUS_META[status].label,
      origin,
      originLabel: ORIGIN_LABELS[origin],
      rupiahImpact: impact,
      priorityScore: Number(row.priority_score ?? 60),
      requiresApproval: status === 'perlu_anda',
      parentTaskId: row.task_id,
      moduleTab: agent.moduleTab,
      createdAt: row.created_at,
      updatedAt: row.decided_at || row.created_at,
      groupCount: 1,
      decision,
      inboxRow: row,
      technicalMeta: {
        rawTable: 'planner_agent_inbox',
        rawId: row.id,
        rawStatus: row.status,
        rawTitle: row.title,
        autonomyLevel: humanizeAutonomyLabel('L1'),
        evidenceRefs: refs,
      },
    });
  }

  // Fallback Decisions yang tidak punya baris inboxRows eksplisit (mis. mode Demo / fallback local)
  for (const d of decisions) {
    const inboxId = d.inboxItem?.id;
    if (inboxId && seenSourceKeys.has(`inbox:${inboxId}`)) continue;
    if (seenSourceKeys.has(`decision:${d.id}`)) continue;
    seenSourceKeys.add(`decision:${d.id}`);

    const agent = getOfficialAgent(d.agentId);
    const impact = Math.max(0, Number(d.exactAmountRp ?? d.inboxItem?.impactRupiah ?? 0));
    const status: UnifiedWorkStatus = 'perlu_anda';
    items.push({
      id: `inbox:${inboxId ?? d.id}`,
      orgId,
      agentId: agent.coreId,
      hqAgentId: agent.hqId,
      agentName: agent.name,
      agentRole: agent.roleTitle,
      sourceTable: 'inbox',
      sourceId: inboxId ?? d.id,
      title: sanitizeOwnerText(d.title, 'Perlu persetujuan Anda'),
      subtitle: impact > 0 ? `Nilai terkait ${formatHonestIdr(impact, { exact: true })}` : sanitizeOwnerText(d.detail),
      reasonText: sanitizeOwnerText(d.detail, 'Memerlukan keputusan pemilik.'),
      planActionText: sanitizeOwnerText(d.sop, 'Menunggu izin Anda sebelum dijalankan.'),
      affectedText: d.evidenceRefs && d.evidenceRefs.length > 0 ? `${d.evidenceRefs.length} data terkait` : agent.domainLabel,
      status,
      statusLabel: UNIFIED_STATUS_META[status].label,
      origin: 'inisiatif_ai',
      originLabel: ORIGIN_LABELS.inisiatif_ai,
      rupiahImpact: impact,
      priorityScore: d.priority === 'Tinggi' ? 85 : 60,
      requiresApproval: true,
      moduleTab: agent.moduleTab,
      createdAt: d.requested || new Date().toISOString(),
      updatedAt: d.requested || new Date().toISOString(),
      groupCount: 1,
      decision: d,
      technicalMeta: {
        rawTable: 'planner_agent_inbox',
        rawId: inboxId ?? d.id,
        rawStatus: 'pending',
        rawTitle: d.title,
        sopOrTool: d.sopCode,
        evidenceRefs: d.evidenceRefs ?? [],
      },
    });
  }

  // 2. Plan steps (Fase D rencana orkestrator)
  for (const step of planSteps) {
    const agent = getOfficialAgent(step.ownerAgent);
    const status = normalizeUnifiedStatus(step.status, {
      sourceTable: 'plan_step',
      requiresApproval: step.requiresApproval,
    });
    const impact = Math.max(0, Number(step.rupiahImpact ?? 0));
    const rawTitle = step.title || step.toolName || 'Langkah perbaikan';
    const title = sanitizeOwnerText(rawTitle, humanizeSopOrToolTitle(step.toolName));
    const priorityMap: Record<string, number> = { kritis: 95, tinggi: 80, sedang: 60, rendah: 40 };
    const refs = extractRefList(step.evidenceRefs);

    items.push({
      id: `plan_step:${step.id}`,
      orgId,
      agentId: agent.coreId,
      hqAgentId: agent.hqId,
      agentName: agent.name,
      agentRole: agent.roleTitle,
      sourceTable: 'plan_step',
      sourceId: step.id,
      title,
      subtitle:
        impact > 0
          ? `Perkiraan dampak ${formatHonestIdr(impact, { exact: true })}`
          : sanitizeOwnerText(step.description, agent.domainLabel),
      reasonText: sanitizeOwnerText(step.description, 'Bagian dari rencana perbaikan data bisnis.'),
      planActionText: sanitizeOwnerText(step.verification || 'Verifikasi otomatis setelah dijalankan.'),
      affectedText: refs.length > 0 ? `${refs.length} data usaha terkait` : agent.domainLabel,
      status,
      statusLabel: UNIFIED_STATUS_META[status].label,
      origin: 'inisiatif_ai',
      originLabel: ORIGIN_LABELS.inisiatif_ai,
      rupiahImpact: impact,
      priorityScore: priorityMap[step.risk] ?? 60,
      requiresApproval: Boolean(step.requiresApproval && status === 'perlu_anda'),
      planId: step.planId,
      moduleTab: agent.moduleTab,
      createdAt: step.createdAt,
      updatedAt: step.updatedAt || step.executedAt || step.createdAt,
      groupCount: 1,
      planStep: step,
      technicalMeta: {
        rawTable: 'planner_agent_plan_steps',
        rawId: step.id,
        rawStatus: step.status,
        rawTitle,
        sopOrTool: step.toolName || step.intent || undefined,
        evidenceRefs: refs,
      },
    });
  }

  // 3. Tasks (planner_agent_tasks)
  for (const t of taskRows) {
    const payload = (t.payload && typeof t.payload === 'object' ? t.payload : {}) as Record<string, unknown>;
    const agent = getOfficialAgent(t.assigned_agent);
    const status = normalizeUnifiedStatus(t.status, { sourceTable: 'task' });
    const origin = detectOrigin(t.evidence_refs, payload);

    const payloadTitle = typeof payload.title === 'string' ? payload.title.trim() : '';
    const itemName = typeof payload.item_name === 'string' ? payload.item_name.trim() : '';
    const projectName = typeof payload.project_name === 'string' ? payload.project_name.trim() : '';
    const rawTitle = payloadTitle || t.sop_id || itemName || 'Tugas agen';
    const title = payloadTitle
      ? sanitizeOwnerText(payloadTitle)
      : humanizeSopOrToolTitle(t.sop_id || 'Tugas lapangan', itemName || projectName || null);

    const subtitleRaw =
      (typeof payload.subtitle === 'string' && payload.subtitle.trim()) ||
      (projectName && itemName ? `${projectName} · ${itemName}` : projectName || itemName) ||
      (t.last_error ? sanitizeOwnerText(t.last_error) : '') ||
      agent.domainLabel;

    const impact = Math.max(0, parseNumeric(payload.impact_rupiah));
    const refs = extractRefList(t.evidence_refs);

    items.push({
      id: `task:${t.id}`,
      orgId,
      agentId: agent.coreId,
      hqAgentId: agent.hqId,
      agentName: agent.name,
      agentRole: agent.roleTitle,
      sourceTable: 'task',
      sourceId: t.id,
      title,
      subtitle: sanitizeOwnerText(subtitleRaw, agent.domainLabel),
      reasonText: sanitizeOwnerText(
        (typeof payload.reason === 'string' ? payload.reason : '') ||
          (t.last_error ? `Kendala terakhir: ${t.last_error}` : '') ||
          subtitleRaw,
        'Tugas terjadwal untuk ditindaklanjuti agen terkait.',
      ),
      planActionText: sanitizeOwnerText(
        typeof payload.action_summary === 'string'
          ? payload.action_summary
          : UNIFIED_STATUS_META[status].description,
      ),
      affectedText: projectName || itemName || agent.domainLabel,
      status,
      statusLabel: UNIFIED_STATUS_META[status].label,
      origin,
      originLabel: ORIGIN_LABELS[origin],
      rupiahImpact: impact,
      priorityScore: Number(t.priority ?? 50),
      requiresApproval: status === 'perlu_anda',
      parentTaskId: t.id,
      moduleTab: agent.moduleTab,
      createdAt: t.created_at,
      updatedAt: t.updated_at || t.created_at,
      groupCount: 1,
      groupKey: t.sop_id ? `${agent.coreId}:${status}:${t.sop_id}` : undefined,
      technicalMeta: {
        rawTable: 'planner_agent_tasks',
        rawId: t.id,
        rawStatus: t.status,
        rawTitle,
        sopOrTool: t.sop_id ?? undefined,
        evidenceRefs: refs,
        rawPayload: payload,
      },
    });
  }

  // 4. Active Notices (yang belum ada plan aktif agar tetap terlihat)
  for (const n of notices) {
    if (n.status === 'ditutup') continue;
    if (n.planId) continue; // sudah terwakili oleh plan / plan_steps
    const agent = getOfficialAgent('manager');
    const status = normalizeUnifiedStatus(n.status, { sourceTable: 'notice' });
    const impact = Math.max(0, Number(n.rupiahImpact ?? 0));
    items.push({
      id: `notice:${n.id}`,
      orgId,
      agentId: 'manager',
      hqAgentId: 'gm',
      agentName: agent.name,
      agentRole: agent.roleTitle,
      sourceTable: 'notice',
      sourceId: n.id,
      title: sanitizeOwnerText(n.title, 'Ringkasan temuan usaha'),
      subtitle: sanitizeOwnerText(n.summary, `${n.findingCount} catatan perlu diperiksa`),
      reasonText: sanitizeOwnerText(n.summary, 'Pindai otomatis menemukan hal yang perlu dirapikan.'),
      planActionText: 'Buka rincian atau susun rencana perbaikan.',
      affectedText: `${n.findingCount} catatan`,
      status,
      statusLabel: UNIFIED_STATUS_META[status].label,
      origin: 'inisiatif_ai',
      originLabel: ORIGIN_LABELS.inisiatif_ai,
      rupiahImpact: impact,
      priorityScore: n.severity === 'kritis' ? 95 : n.severity === 'tinggi' ? 85 : 65,
      requiresApproval: status === 'perlu_anda',
      moduleTab: 'plan',
      createdAt: n.createdAt,
      updatedAt: n.updatedAt || n.createdAt,
      groupCount: 1,
      technicalMeta: {
        rawTable: 'planner_agent_notices',
        rawId: n.id,
        rawStatus: n.status,
        rawTitle: n.title,
        evidenceRefs: [],
      },
    });
  }

  // 5. Perintah lokal sementara (mode Demo atau sebelum sync berikutnya)
  for (const lc of localCommands) {
    if (!seenSourceKeys.has(`${lc.sourceTable}:${lc.sourceId}`)) {
      items.push(lc);
    }
  }

  return items.sort((a, b) => {
    const rank = (s: UnifiedWorkStatus) =>
      s === 'perlu_anda' ? 0 : s === 'sedang_dikerjakan' ? 1 : s === 'menunggu_giliran' ? 2 : s === 'selesai' ? 3 : 4;
    const diff = rank(a.status) - rank(b.status);
    if (diff !== 0) return diff;
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

/**
 * Mengelompokkan item tugas/SOP berulang yang memiliki pola sama (mis. 10x minta update progres)
 * menjadi 1 kartu ringkas dengan jumlah akurat dan daftar anak yang bisa dibuka.
 */
export function groupRepeatedWorkItems(items: AgentWorkItem[]): AgentWorkItem[] {
  const buckets = new Map<string, AgentWorkItem[]>();
  const passthrough: AgentWorkItem[] = [];

  for (const item of items) {
    if (item.groupKey && item.sourceTable === 'task') {
      const list = buckets.get(item.groupKey) ?? [];
      list.push(item);
      buckets.set(item.groupKey, list);
    } else {
      passthrough.push(item);
    }
  }

  const grouped: AgentWorkItem[] = [...passthrough];
  for (const [key, list] of buckets.entries()) {
    if (list.length <= 2) {
      grouped.push(...list);
      continue;
    }
    const lead = list[0];
    const baseTitle = humanizeSopOrToolTitle(lead.technicalMeta.sopOrTool || lead.title);
    const totalImpact = list.reduce((sum, x) => sum + x.rupiahImpact, 0);
    grouped.push({
      ...lead,
      id: `group:${key}`,
      title: `${baseTitle} (${list.length} item proyek)`,
      subtitle: list
        .slice(0, 2)
        .map((x) => x.affectedText)
        .filter(Boolean)
        .join(' · ') + (list.length > 2 ? ` +${list.length - 2} lainnya` : ''),
      affectedText: `${list.length} item proyek/pekerjaan`,
      rupiahImpact: totalImpact,
      groupCount: list.length,
      groupKey: key,
      childItems: list,
    });
  }

  return grouped.sort((a, b) => {
    const rank = (s: UnifiedWorkStatus) =>
      s === 'perlu_anda' ? 0 : s === 'sedang_dikerjakan' ? 1 : s === 'menunggu_giliran' ? 2 : s === 'selesai' ? 3 : 4;
    const diff = rank(a.status) - rank(b.status);
    if (diff !== 0) return diff;
    return b.priorityScore - a.priorityScore;
  });
}

export function computeAgentWorkSummaries(
  items: AgentWorkItem[],
  pausedAgents: readonly OfficialCoreAgentId[] = [],
  systemActive = true,
): OrgWorkItemSummary {
  const pausedSet = new Set(pausedAgents);
  const byAgent = {} as Record<OfficialCoreAgentId, AgentWorkSummary>;
  const byHqAgent = {} as Record<OfficialHqAgentId, AgentWorkSummary>;

  for (const spec of OFFICIAL_AGENTS) {
    const mine = items.filter((i) => i.agentId === spec.coreId);
    const perluAndaCount = mine.filter((i) => i.status === 'perlu_anda').length;
    const menungguGiliranCount = mine.filter((i) => i.status === 'menunggu_giliran').length;
    const sedangDikerjakanCount = mine.filter((i) => i.status === 'sedang_dikerjakan').length;
    const selesaiCount = mine.filter((i) => i.status === 'selesai').length;
    const ditundaCount = mine.filter((i) => i.status === 'ditunda_diabaikan').length;
    const activeCount = perluAndaCount + menungguGiliranCount + sedangDikerjakanCount;
    const totalCount = activeCount + selesaiCount;
    const progressPercent = totalCount > 0 ? Math.round((selesaiCount / totalCount) * 100) : 0;
    const ratioBadge = formatWorkRatioBadge(selesaiCount, totalCount, spec.engineActive);

    let cornerBadge: AgentWorkSummary['cornerBadge'] = null;
    if (!spec.engineActive) {
      cornerBadge = { kind: 'inactive', text: spec.inactiveBadge || 'Belum aktif', tone: 'slate' };
    } else if (perluAndaCount > 0) {
      cornerBadge = { kind: 'approval', count: perluAndaCount, text: `${perluAndaCount} perlu Anda`, tone: 'amber' };
    } else if (sedangDikerjakanCount > 0) {
      cornerBadge = { kind: 'running', count: sedangDikerjakanCount, text: `${sedangDikerjakanCount} berjalan`, tone: 'emerald' };
    } else if (menungguGiliranCount > 0) {
      cornerBadge = { kind: 'queue', count: menungguGiliranCount, text: `${menungguGiliranCount} antre`, tone: 'sky' };
    }

    let oneLineStatus = 'Siaga memantau';
    if (!spec.engineActive) {
      oneLineStatus = 'Belum diaktifkan di sistem';
    } else if (!systemActive || pausedSet.has(spec.coreId)) {
      oneLineStatus = 'Sedang dijeda';
    } else if (perluAndaCount > 0) {
      oneLineStatus = `${perluAndaCount} pekerjaan menunggu keputusan Anda`;
    } else if (sedangDikerjakanCount > 0) {
      oneLineStatus = `Sedang mengerjakan ${sedangDikerjakanCount} tugas`;
    } else if (menungguGiliranCount > 0) {
      oneLineStatus = `${menungguGiliranCount} tugas menunggu giliran`;
    } else if (selesaiCount > 0) {
      oneLineStatus = `${selesaiCount} pekerjaan selesai rapi`;
    }

    const summary: AgentWorkSummary = {
      coreId: spec.coreId,
      hqId: spec.hqId,
      name: spec.name,
      shortName: spec.shortName,
      engineActive: spec.engineActive,
      inactiveBadge: spec.inactiveBadge,
      perluAndaCount,
      menungguGiliranCount,
      sedangDikerjakanCount,
      selesaiCount,
      ditundaCount,
      activeCount,
      totalCount,
      progressPercent,
      ratioBadge,
      cornerBadge,
      oneLineStatus,
    };

    byAgent[spec.coreId] = summary;
    byHqAgent[spec.hqId] = summary;
  }

  const perluAndaItems = items.filter((i) => i.status === 'perlu_anda');
  const waitingCount = items.filter((i) => i.status === 'menunggu_giliran').length;
  const runningCount = items.filter((i) => i.status === 'sedang_dikerjakan').length;
  const doneCount = items.filter((i) => i.status === 'selesai').length;
  const postponedCount = items.filter((i) => i.status === 'ditunda_diabaikan').length;

  return {
    items,
    groupedItems: groupRepeatedWorkItems(items),
    perluAndaItems,
    totalCount: items.length,
    perluAndaCount: perluAndaItems.length,
    menungguGiliranCount: waitingCount,
    sedangDikerjakanCount: runningCount,
    selesaiCount: doneCount,
    ditundaCount: postponedCount,
    totalImpactRp: perluAndaItems.reduce((sum, i) => sum + i.rupiahImpact, 0),
    byAgent,
    byHqAgent,
  };
}

/**
 * Mencatat perintah pemilik dari chat sebagai Pekerjaan AI nyata (`origin: 'perintah_pemilik'`).
 */
export async function createOwnerCommandWorkItem(params: {
  orgId: string;
  demoActive: boolean;
  agentId: OfficialCoreAgentId | OfficialHqAgentId;
  instruction: string;
  chatSessionId?: string | null;
}): Promise<{ item: AgentWorkItem; persistedToDb: boolean }> {
  const agent = getOfficialAgent(params.agentId);
  const cleanTitle = sanitizeOwnerText(params.instruction, 'Perintah dari ruang obrolan');
  const now = new Date().toISOString();
  const idempotencyKey = `owner_cmd:${params.orgId}:${agent.coreId}:${Date.now()}`;

  const payload: Record<string, unknown> = {
    title: cleanTitle,
    subtitle: `Diperintahkan lewat obrolan untuk ${agent.name}`,
    origin: 'perintah_pemilik',
    chat_session_id: params.chatSessionId ?? null,
    instruction: params.instruction,
  };

  if (!params.demoActive && params.orgId && params.orgId !== 'demo') {
    const { data, error } = await supabase
      .from('planner_agent_tasks')
      .insert({
        org_id: params.orgId,
        sop_id: 'perintah_pemilik_chat',
        assigned_agent: agent.coreId,
        status: 'queued',
        priority: 75,
        idempotency_key: idempotencyKey,
        payload,
        evidence_refs: [{ table: 'perintah_pemilik', id: params.chatSessionId || idempotencyKey }],
      })
      .select('id, created_at, updated_at')
      .maybeSingle();

    if (!error && data?.id) {
      return {
        persistedToDb: true,
        item: {
          id: `task:${data.id}`,
          orgId: params.orgId,
          agentId: agent.coreId,
          hqAgentId: agent.hqId,
          agentName: agent.name,
          agentRole: agent.roleTitle,
          sourceTable: 'task',
          sourceId: String(data.id),
          title: cleanTitle,
          subtitle: `Diperintahkan lewat obrolan untuk ${agent.name}`,
          reasonText: `Anda meminta ${agent.name} menangani hal ini lewat obrolan.`,
          planActionText: UNIFIED_STATUS_META.menunggu_giliran.description,
          affectedText: agent.domainLabel,
          status: 'menunggu_giliran',
          statusLabel: UNIFIED_STATUS_META.menunggu_giliran.label,
          origin: 'perintah_pemilik',
          originLabel: ORIGIN_LABELS.perintah_pemilik,
          rupiahImpact: 0,
          priorityScore: 75,
          requiresApproval: false,
          parentTaskId: String(data.id),
          moduleTab: agent.moduleTab,
          createdAt: data.created_at ?? now,
          updatedAt: data.updated_at ?? now,
          groupCount: 1,
          technicalMeta: {
            rawTable: 'planner_agent_tasks',
            rawId: String(data.id),
            rawStatus: 'queued',
            rawTitle: cleanTitle,
            sopOrTool: 'perintah_pemilik_chat',
            evidenceRefs: [`perintah_pemilik:${params.chatSessionId || idempotencyKey}`],
            rawPayload: payload,
          },
        },
      };
    }
  }

  const localId = `cmd-${Date.now()}`;
  return {
    persistedToDb: false,
    item: {
      id: `local:${localId}`,
      orgId: params.orgId || 'demo',
      agentId: agent.coreId,
      hqAgentId: agent.hqId,
      agentName: agent.name,
      agentRole: agent.roleTitle,
      sourceTable: 'local_command',
      sourceId: localId,
      title: cleanTitle,
      subtitle: `Diperintahkan lewat obrolan untuk ${agent.name}`,
      reasonText: `Anda meminta ${agent.name} menangani hal ini lewat obrolan.`,
      planActionText: UNIFIED_STATUS_META.menunggu_giliran.description,
      affectedText: agent.domainLabel,
      status: 'menunggu_giliran',
      statusLabel: UNIFIED_STATUS_META.menunggu_giliran.label,
      origin: 'perintah_pemilik',
      originLabel: ORIGIN_LABELS.perintah_pemilik,
      rupiahImpact: 0,
      priorityScore: 75,
      requiresApproval: false,
      moduleTab: agent.moduleTab,
      createdAt: now,
      updatedAt: now,
      groupCount: 1,
      technicalMeta: {
        rawTable: 'planner_agent_tasks',
        rawId: localId,
        rawStatus: 'queued',
        rawTitle: cleanTitle,
        sopOrTool: 'perintah_pemilik_chat',
        evidenceRefs: [`perintah_pemilik:${localId}`],
        rawPayload: payload,
      },
    },
  };
}
