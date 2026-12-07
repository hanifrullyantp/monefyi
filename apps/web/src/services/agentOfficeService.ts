import { AGENT_SPECS, specForSop, type AgentId } from '@agent-core/agentSpec';
import { explainAction, type Autonomy } from '@agent-core/runtime';
import { supabase } from '../lib/supabase';
import type { UserRole } from '../store/appStore';
import {
  actionTypeLabel,
  listRecentUndoable,
  undoReversibleAction,
  type ReversibleAction,
} from './undoService';

export type AgentNodeVisualState = 'idle' | 'working' | 'alert' | 'killed';

export type AutonomyPolicyRow = {
  id: string;
  intent: string;
  category: string | null;
  amount_band: string | null;
  current_level: Autonomy;
  kill_switch_enabled: boolean;
  daily_cap_rupiah: number | null;
  monthly_token_budget: number | null;
  updated_at: string;
};

export type AgentTaskRow = {
  id: string;
  sop_id: string | null;
  assigned_agent: string;
  status: string;
  priority: number;
  payload: Record<string, unknown> | null;
  evidence_refs: unknown;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

export type AgentInboxRow = {
  id: string;
  task_id: string | null;
  action_id: string | null;
  agent_id: string;
  title: string;
  reason: string;
  priority_score: number;
  impact_rupiah: number | null;
  evidence_refs: unknown;
  status: string;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
};

export type AgentActionRow = {
  id: string;
  run_id: string | null;
  tool_name: string;
  status: string;
  impact: {
    agent_id?: string;
    sop_id?: string;
    action_key?: string;
    text?: string;
    amount?: number;
    total?: number;
    nominal?: number;
  } | null;
  sop_step: string;
  policy_key: string | null;
  created_at: string;
};

export type AgentInterAgentMessageRow = {
  id: string;
  from_agent: string;
  to_agent: string;
  message_type: string;
  body: string;
  created_at: string;
};

export type AgentReportRow = {
  id: string;
  report_date: string;
  report_kind: string;
  body: string;
  evidence_refs: unknown;
  created_at: string;
};

export type ManagerWeeklyBriefRow = {
  id: string;
  week_end_date: string;
  body: string;
  metrics_json: Record<string, unknown> | null;
  evidence_refs: unknown;
  created_at: string;
  updated_at: string;
};

export type AiUsageLogRow = {
  id: string;
  tenant_id: string | null;
  provider: string | null;
  model: string | null;
  success: boolean | null;
  response_time_ms: number | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  cost_usd: number | null;
  created_at: string;
};

export type AgentOfficeRawInput = {
  orgId: string;
  killSwitch: boolean;
  defaultAutonomy: Autonomy;
  pausedAgents?: AgentId[];
  policies: AutonomyPolicyRow[];
  tasks: AgentTaskRow[];
  messages?: AgentInterAgentMessageRow[];
  inbox: AgentInboxRow[];
  actions: AgentActionRow[];
  reports: AgentReportRow[];
  weeklyBriefs: ManagerWeeklyBriefRow[];
  reversibleActions: ReversibleAction[];
  usageLogs: AiUsageLogRow[];
};

export type AgentActionAuditItem = {
  id: string;
  agentId: AgentId;
  toolName: string;
  sopId: string;
  sopStep: string;
  policyKey: string | null;
  status: string;
  amountRupiah: number | null;
  summary: string;
  explanation: string;
  createdAt: string;
};

export type AgentNodeStatus = {
  id: AgentId;
  name: string;
  roleLabel: string;
  domain: string;
  isHub: boolean;
  paused: boolean;
  state: AgentNodeVisualState;
  activeTasks: number;
  pendingInboxCount: number;
  failedTasks: number;
  recentActionsCount: number;
  recentActions: AgentActionAuditItem[];
};

export type AgentInboxItem = {
  id: string;
  taskId: string | null;
  actionId: string | null;
  agentId: AgentId;
  title: string;
  reason: string;
  priorityScore: number;
  impactRupiah: number;
  evidenceRefs: string[];
  createdAt: string;
};

export type VerifiedDailyReport = {
  id: string;
  reportDate: string;
  reportKind: string;
  body: string;
  evidenceRefs: string[];
  createdAt: string;
};

export type VerifiedWeeklyBrief = {
  id: string;
  weekEndDate: string;
  body: string;
  metrics: Record<string, unknown>;
  evidenceRefs: string[];
  updatedAt: string;
};

export type ReversibleUndoItem = {
  id: string;
  kind: 'reversible_undo';
  actionType: ReversibleAction['action_type'];
  label: string;
  entityType: string;
  entityId: string;
  expiresAt: string;
  createdAt: string;
};

export type AiUsageSummary = {
  status: 'ready' | 'perlu_data';
  logCount: number;
  successCount: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  totalCostUsd: number;
  avgLatencyMs: number | null;
  byModel: Array<{ model: string; calls: number; tokens: number; costUsd: number }>;
};

export type AgentOfficeViewModel = {
  orgId: string;
  killSwitch: boolean;
  defaultAutonomy: Autonomy;
  pausedAgents: AgentId[];
  agents: AgentNodeStatus[];
  tasks: AgentTaskRow[];
  messages: AgentInterAgentMessageRow[];
  ownerQueue: AgentInboxItem[];
  totalPendingInbox: number;
  overflowInboxCount: number;
  dailyReport: {
    status: 'ready' | 'perlu_data';
    report: VerifiedDailyReport | null;
    filteredLegacyCount: number;
  };
  weeklyBrief: {
    status: 'ready' | 'perlu_data';
    brief: VerifiedWeeklyBrief | null;
  };
  auditLog: AgentActionAuditItem[];
  reversibleUndoList: ReversibleUndoItem[];
  autonomySummary: AutonomyPolicyRow[];
  aiUsage: AiUsageSummary;
};

const VALID_AGENT_IDS = new Set<AgentId>(AGENT_SPECS.map((spec) => spec.id));
const WORKING_TASK_STATUSES = new Set(['queued', 'running', 'awaiting_approval', 'in_progress']);
const FAILED_TASK_STATUSES = new Set(['failed', 'error', 'blocked']);

export function normalizeAgentId(raw: string | null | undefined, fallback: AgentId = 'manager'): AgentId {
  const clean = String(raw ?? '').trim().toLowerCase() as AgentId;
  return VALID_AGENT_IDS.has(clean) ? clean : fallback;
}

export function normalizeEvidenceRefs(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const clean = item.trim();
      if (clean.length > 0) out.push(clean);
      continue;
    }
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      const table = typeof rec.table === 'string' ? rec.table.trim() : '';
      const id = typeof rec.id === 'string' || typeof rec.id === 'number' ? String(rec.id).trim() : '';
      if (table && id) {
        out.push(`${table}:${id}`);
      } else if (typeof rec.ref === 'string' && rec.ref.trim()) {
        out.push(rec.ref.trim());
      }
    }
  }
  return Array.from(new Set(out));
}

export function resolveAgentIdForAction(row: AgentActionRow): AgentId {
  const explicit = row.impact?.agent_id;
  if (explicit && VALID_AGENT_IDS.has(explicit.trim().toLowerCase() as AgentId)) {
    return explicit.trim().toLowerCase() as AgentId;
  }
  const sopId = typeof row.impact?.sop_id === 'string' ? row.impact.sop_id : null;
  return specForSop(sopId).id;
}

function toFiniteNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function mapActionToAuditItem(row: AgentActionRow): AgentActionAuditItem {
  const agentId = resolveAgentIdForAction(row);
  const sopId = typeof row.impact?.sop_id === 'string' && row.impact.sop_id.trim()
    ? row.impact.sop_id.trim()
    : row.tool_name;
  const sopStep = row.sop_step || '-';
  const rawAmt = row.impact?.amount ?? row.impact?.total ?? row.impact?.nominal;
  const amountRupiah = toFiniteNumber(rawAmt);
  const summary = typeof row.impact?.text === 'string' && row.impact.text.trim()
    ? row.impact.text.trim()
    : row.tool_name;

  return {
    id: row.id,
    agentId,
    toolName: row.tool_name,
    sopId,
    sopStep,
    policyKey: row.policy_key ?? null,
    status: row.status,
    amountRupiah,
    summary,
    explanation: explainAction({ sopId, sopStep, policyKey: row.policy_key ?? null }),
    createdAt: row.created_at,
  };
}

function summarizeAiUsage(logs: AiUsageLogRow[]): AiUsageSummary {
  if (!logs || logs.length === 0) {
    return {
      status: 'perlu_data',
      logCount: 0,
      successCount: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      totalCostUsd: 0,
      avgLatencyMs: null,
      byModel: [],
    };
  }

  let successCount = 0;
  let promptTokens = 0;
  let completionTokens = 0;
  let totalCostUsd = 0;
  let latencySum = 0;
  let latencyCount = 0;
  const modelMap = new Map<string, { calls: number; tokens: number; costUsd: number }>();

  for (const row of logs) {
    if (row.success) successCount += 1;
    const pTok = Math.max(0, toFiniteNumber(row.prompt_tokens) ?? 0);
    const cTok = Math.max(0, toFiniteNumber(row.completion_tokens) ?? 0);
    const cost = Math.max(0, toFiniteNumber(row.cost_usd) ?? 0);
    const latency = toFiniteNumber(row.response_time_ms);

    promptTokens += pTok;
    completionTokens += cTok;
    totalCostUsd += cost;
    if (latency !== null && latency >= 0) {
      latencySum += latency;
      latencyCount += 1;
    }

    const modelKey = (row.model || row.provider || 'tidak_diketahui').trim();
    const cur = modelMap.get(modelKey) ?? { calls: 0, tokens: 0, costUsd: 0 };
    cur.calls += 1;
    cur.tokens += pTok + cTok;
    cur.costUsd += cost;
    modelMap.set(modelKey, cur);
  }

  const byModel = Array.from(modelMap.entries())
    .map(([model, stats]) => ({
      model,
      calls: stats.calls,
      tokens: stats.tokens,
      costUsd: Math.round(stats.costUsd * 1_000_000) / 1_000_000,
    }))
    .sort((a, b) => b.calls - a.calls || b.tokens - a.tokens);

  return {
    status: 'ready',
    logCount: logs.length,
    successCount,
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
    totalCostUsd: Math.round(totalCostUsd * 1_000_000) / 1_000_000,
    avgLatencyMs: latencyCount > 0 ? Math.round(latencySum / latencyCount) : null,
    byModel,
  };
}

/**
 * Pure mapper SQL -> ViewModel Kantor Agen (zero DOM/side-effects).
 * Menjamin parity penuh antara kartu agen, antrean pemilik <=5, brief bukti-terikat,
 * dan panel undo terpisah.
 */
export function normalizePausedAgents(raw?: readonly string[] | null): AgentId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<AgentId>();
  for (const entry of raw) {
    const clean = String(entry ?? '').trim().toLowerCase() as AgentId;
    if (VALID_AGENT_IDS.has(clean)) seen.add(clean);
  }
  return Array.from(seen);
}

export function buildAgentOfficeViewModel(input: AgentOfficeRawInput): AgentOfficeViewModel {
  const pausedAgentsList = normalizePausedAgents(input.pausedAgents);
  const pausedSet = new Set<AgentId>(pausedAgentsList);
  const auditLog = (input.actions || []).map(mapActionToAuditItem);
  const pendingInboxAll = (input.inbox || [])
    .filter((row) => row.status === 'pending')
    .sort((a, b) => {
      const pDiff = (Number(b.priority_score) || 0) - (Number(a.priority_score) || 0);
      if (pDiff !== 0) return pDiff;
      const iDiff = (Number(b.impact_rupiah) || 0) - (Number(a.impact_rupiah) || 0);
      if (iDiff !== 0) return iDiff;
      return String(b.created_at).localeCompare(String(a.created_at));
    });

  const ownerQueue: AgentInboxItem[] = pendingInboxAll.slice(0, 5).map((row) => ({
    id: row.id,
    taskId: row.task_id ?? null,
    actionId: row.action_id ?? null,
    agentId: normalizeAgentId(row.agent_id, 'manager'),
    title: row.title,
    reason: row.reason,
    priorityScore: Number(row.priority_score) || 0,
    impactRupiah: Number(row.impact_rupiah) || 0,
    evidenceRefs: normalizeEvidenceRefs(row.evidence_refs),
    createdAt: row.created_at,
  }));

  const agents: AgentNodeStatus[] = AGENT_SPECS.map((spec) => {
    const agentTasks = (input.tasks || []).filter(
      (t) => normalizeAgentId(t.assigned_agent, 'manager') === spec.id,
    );
    const activeTasks = agentTasks.filter((t) => WORKING_TASK_STATUSES.has(t.status)).length;
    const failedTasks = agentTasks.filter((t) => FAILED_TASK_STATUSES.has(t.status)).length;
    const pendingInboxCount = pendingInboxAll.filter(
      (i) => normalizeAgentId(i.agent_id, 'manager') === spec.id,
    ).length;
    const agentActions = auditLog.filter((a) => a.agentId === spec.id);

    const paused = pausedSet.has(spec.id);
    let state: AgentNodeVisualState = 'idle';
    if (input.killSwitch) {
      state = 'killed';
    } else if (paused) {
      state = 'idle';
    } else if (failedTasks > 0 || pendingInboxCount > 0) {
      state = 'alert';
    } else if (activeTasks > 0) {
      state = 'working';
    }

    return {
      id: spec.id,
      name: spec.name,
      roleLabel: spec.roleLabel,
      domain: spec.domain,
      isHub: spec.id === 'manager',
      paused,
      state,
      activeTasks,
      pendingInboxCount,
      failedTasks,
      recentActionsCount: agentActions.length,
      recentActions: agentActions.slice(0, 5),
    };
  });

  const allReports = input.reports || [];
  const filteredLegacyCount = allReports.filter((r) => r.report_kind === 'legacy_placeholder').length;
  const verifiedReports = allReports
    .filter((r) => r.report_kind !== 'legacy_placeholder')
    .map((r) => ({
      row: r,
      evidenceRefs: normalizeEvidenceRefs(r.evidence_refs),
    }))
    .filter((entry) => entry.evidenceRefs.length >= 1 && Boolean(entry.row.body?.trim()))
    .sort((a, b) => String(b.row.report_date).localeCompare(String(a.row.report_date)));

  const topReport = verifiedReports[0];
  const dailyReport: AgentOfficeViewModel['dailyReport'] = topReport
    ? {
        status: 'ready',
        report: {
          id: topReport.row.id,
          reportDate: topReport.row.report_date,
          reportKind: topReport.row.report_kind,
          body: topReport.row.body,
          evidenceRefs: topReport.evidenceRefs,
          createdAt: topReport.row.created_at,
        },
        filteredLegacyCount,
      }
    : {
        status: 'perlu_data',
        report: null,
        filteredLegacyCount,
      };

  const verifiedBriefs = (input.weeklyBriefs || [])
    .map((b) => ({
      row: b,
      evidenceRefs: normalizeEvidenceRefs(b.evidence_refs),
    }))
    .filter((entry) => entry.evidenceRefs.length >= 1 && Boolean(entry.row.body?.trim()))
    .sort((a, b) => String(b.row.week_end_date).localeCompare(String(a.row.week_end_date)));

  const topBrief = verifiedBriefs[0];
  const weeklyBrief: AgentOfficeViewModel['weeklyBrief'] = topBrief
    ? {
        status: 'ready',
        brief: {
          id: topBrief.row.id,
          weekEndDate: topBrief.row.week_end_date,
          body: topBrief.row.body,
          metrics: topBrief.row.metrics_json ?? {},
          evidenceRefs: topBrief.evidenceRefs,
          updatedAt: topBrief.row.updated_at || topBrief.row.created_at,
        },
      }
    : {
        status: 'perlu_data',
        brief: null,
      };

  const reversibleUndoList: ReversibleUndoItem[] = (input.reversibleActions || []).map((row) => ({
    id: row.id,
    kind: 'reversible_undo',
    actionType: row.action_type,
    label: actionTypeLabel(row.action_type),
    entityType: row.entity_type,
    entityId: row.entity_id,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  }));

  return {
    orgId: input.orgId,
    killSwitch: input.killSwitch,
    defaultAutonomy: input.defaultAutonomy,
    pausedAgents: pausedAgentsList,
    agents,
    tasks: input.tasks || [],
    messages: input.messages || [],
    ownerQueue,
    totalPendingInbox: pendingInboxAll.length,
    overflowInboxCount: Math.max(0, pendingInboxAll.length - ownerQueue.length),
    dailyReport,
    weeklyBrief,
    auditLog,
    reversibleUndoList,
    autonomySummary: input.policies || [],
    aiUsage: summarizeAiUsage(input.usageLogs || []),
  };
}

export async function loadAgentOfficeSnapshot(orgId: string): Promise<AgentOfficeViewModel> {
  if (!orgId || orgId === 'demo') {
    return buildAgentOfficeViewModel({
      orgId: orgId || '',
      killSwitch: false,
      defaultAutonomy: 'L1',
      policies: [],
      tasks: [],
      messages: [],
      inbox: [],
      actions: [],
      reports: [],
      weeklyBriefs: [],
      reversibleActions: [],
      usageLogs: [],
    });
  }

  const [
    settingsRes,
    policiesRes,
    tasksRes,
    messagesRes,
    inboxRes,
    actionsRes,
    reportsRes,
    weeklyBriefsRes,
    undoList,
    usageRes,
  ] = await Promise.all([
    supabase
      .from('planner_agent_settings')
      .select('kill_switch, autonomy, paused_agents')
      .eq('org_id', orgId)
      .maybeSingle(),
    supabase
      .from('planner_autonomy_policies')
      .select('id, intent, category, amount_band, current_level, kill_switch_enabled, daily_cap_rupiah, monthly_token_budget, updated_at')
      .eq('org_id', orgId)
      .order('updated_at', { ascending: false }),
    supabase
      .from('planner_agent_tasks')
      .select('id, sop_id, assigned_agent, status, priority, payload, evidence_refs, last_error, created_at, updated_at')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('planner_agent_messages')
      .select('id, from_agent, to_agent, message_type, body, created_at')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('planner_agent_inbox')
      .select('id, task_id, action_id, agent_id, title, reason, priority_score, impact_rupiah, evidence_refs, status, decided_by, decided_at, created_at')
      .eq('org_id', orgId)
      .eq('status', 'pending')
      .order('priority_score', { ascending: false })
      .limit(20),
    supabase
      .from('planner_agent_actions')
      .select('id, run_id, tool_name, status, impact, sop_step, policy_key, created_at')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false })
      .limit(30),
    supabase
      .from('planner_agent_reports')
      .select('id, report_date, report_kind, body, evidence_refs, created_at')
      .eq('org_id', orgId)
      .neq('report_kind', 'legacy_placeholder')
      .order('report_date', { ascending: false })
      .limit(5),
    supabase
      .from('planner_manager_weekly_briefs')
      .select('id, week_end_date, body, metrics_json, evidence_refs, created_at, updated_at')
      .eq('org_id', orgId)
      .order('week_end_date', { ascending: false })
      .limit(3),
    listRecentUndoable(orgId, 30).catch(() => [] as ReversibleAction[]),
    supabase
      .from('ai_usage_logs')
      .select('id, tenant_id, provider, model, success, response_time_ms, prompt_tokens, completion_tokens, cost_usd, created_at')
      .eq('tenant_id', orgId)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  const settingsData = settingsRes.data as { kill_switch?: boolean; autonomy?: Autonomy; paused_agents?: string[] | null } | null;
  const rawAutonomy = settingsData?.autonomy ?? 'L1';
  const defaultAutonomy: Autonomy =
    rawAutonomy === 'L0' || rawAutonomy === 'L1' || rawAutonomy === 'L2' || rawAutonomy === 'L3'
      ? rawAutonomy
      : 'L1';

  return buildAgentOfficeViewModel({
    orgId,
    killSwitch: Boolean(settingsData?.kill_switch),
    defaultAutonomy,
    pausedAgents: normalizePausedAgents(settingsData?.paused_agents),
    policies: ((policiesRes.data as AutonomyPolicyRow[] | null) ?? []),
    tasks: ((tasksRes.data as AgentTaskRow[] | null) ?? []),
    messages: ((messagesRes.data as AgentInterAgentMessageRow[] | null) ?? []),
    inbox: ((inboxRes.data as AgentInboxRow[] | null) ?? []),
    actions: ((actionsRes.data as AgentActionRow[] | null) ?? []),
    reports: ((reportsRes.data as AgentReportRow[] | null) ?? []),
    weeklyBriefs: ((weeklyBriefsRes.data as ManagerWeeklyBriefRow[] | null) ?? []),
    reversibleActions: undoList,
    usageLogs: ((usageRes.data as AiUsageLogRow[] | null) ?? []),
  });
}

export async function toggleOrgAgentKillSwitch(
  orgId: string,
  nextKillSwitch: boolean,
): Promise<{ ok: boolean; killSwitch: boolean; latencyMs: number; error?: string }> {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { error } = await supabase
    .from('planner_agent_settings')
    .upsert(
      {
        org_id: orgId,
        kill_switch: nextKillSwitch,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'org_id' },
    );
  const finishedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const latencyMs = Math.max(1, Math.round(finishedAt - startedAt));
  if (error) {
    return {
      ok: false,
      killSwitch: !nextKillSwitch,
      latencyMs,
      error: error.message || 'Gagal mengubah saklar darurat agen.',
    };
  }
  return { ok: true, killSwitch: nextKillSwitch, latencyMs };
}

function buildCorrectionPatternKey(item: AgentInboxItem): string {
  const slug = item.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `inbox_${item.agentId}_${slug || item.id.slice(0, 12)}`;
}

export async function decideInboxItem(params: {
  orgId: string;
  userId: string;
  item: AgentInboxItem;
  decision: 'approved' | 'rejected';
  correctionNote?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const nowIso = new Date().toISOString();
  const { error: inboxErr } = await supabase
    .from('planner_agent_inbox')
    .update({
      status: params.decision,
      decided_by: params.userId,
      decided_at: nowIso,
    })
    .eq('org_id', params.orgId)
    .eq('id', params.item.id);

  if (inboxErr) {
    return { ok: false, error: inboxErr.message || 'Gagal memperbarui antrean persetujuan.' };
  }

  if (params.item.actionId) {
    await supabase
      .from('planner_agent_actions')
      .update({ status: params.decision })
      .eq('org_id', params.orgId)
      .eq('id', params.item.actionId);
  }

  if (params.item.taskId) {
    await supabase
      .from('planner_agent_tasks')
      .update({
        status: params.decision === 'approved' ? 'done' : 'cancelled',
        updated_at: nowIso,
      })
      .eq('org_id', params.orgId)
      .eq('id', params.item.taskId);
  }

  const trimmedRule = (params.correctionNote ?? '').trim();
  if (params.decision === 'rejected' && trimmedRule.length > 0) {
    // planner_valid_evidence_refs(jsonb) mewajibkan tiap elemen berupa JSON string non-kosong
    const safeEvidence = params.item.evidenceRefs.length > 0
      ? params.item.evidenceRefs
      : [`planner_agent_inbox:${params.item.id}`];

    const { error: memErr } = await supabase
      .from('planner_agent_correction_memory')
      .upsert(
        {
          org_id: params.orgId,
          agent_id: params.item.agentId,
          sop_id: null,
          action_key: params.item.actionId ?? params.item.agentId,
          pattern_key: buildCorrectionPatternKey(params.item),
          rejection_reason: `Ditolak dari antrean pemilik: ${params.item.title}`,
          correction_rule: trimmedRule,
          evidence_refs: safeEvidence,
          active: true,
          created_by: params.userId,
          updated_at: nowIso,
        },
        { onConflict: 'org_id,pattern_key' },
      );

    if (memErr) {
      return {
        ok: false,
        error: memErr.message || 'Keputusan tersimpan, tetapi aturan koreksi gagal disimpan.',
      };
    }
  }

  return { ok: true };
}

export async function undoAgentOfficeAction(
  actionId: string,
  userId: string,
  actorRole: UserRole,
): Promise<void> {
  await undoReversibleAction(actionId, userId, actorRole);
}

export async function saveOrgPausedAgents(
  orgId: string,
  pausedAgents: readonly string[],
): Promise<{ ok: boolean; pausedAgents: AgentId[]; error?: string }> {
  const normalized = normalizePausedAgents(pausedAgents);
  if (!orgId || orgId === 'demo') {
    return {
      ok: false,
      pausedAgents: normalized,
      error: 'Jeda agen per-peran disimpan di server hanya untuk organisasi aktif.',
    };
  }
  const { error } = await supabase
    .from('planner_agent_settings')
    .upsert(
      {
        org_id: orgId,
        paused_agents: normalized,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'org_id' },
    );
  if (error) {
    return {
      ok: false,
      pausedAgents: normalized,
      error: error.message || 'Gagal memperbarui daftar agen yang dijeda.',
    };
  }
  return { ok: true, pausedAgents: normalized };
}

const AUTONOMY_RANK: Record<Autonomy, number> = { L0: 0, L1: 1, L2: 2, L3: 3 };

export type SafeAutonomyResult = {
  ok: boolean;
  appliedLevel: Autonomy;
  mode: 'demoted' | 'promoted' | 'blocked';
  error?: string;
};

export async function changeOrgAutonomySafe(params: {
  orgId: string;
  currentAutonomy: Autonomy;
  targetAutonomy: Autonomy;
  intent?: string;
  category?: string;
  amountBand?: 'small' | 'medium' | 'large';
  evidenceRefs?: string[];
  rpcFn?: (
    fnName: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
  upsertFn?: (
    orgId: string,
    level: Autonomy,
  ) => Promise<{ error: { message?: string } | null }>;
}): Promise<SafeAutonomyResult> {
  const { orgId, currentAutonomy, targetAutonomy } = params;
  if (targetAutonomy === 'L3') {
    return {
      ok: false,
      appliedLevel: currentAutonomy,
      mode: 'blocked',
      error:
        'Otonomi Penuh (L3) dikunci platform — maksimal L2 untuk 4 intent aman non-finansial yang lolos gerbang bukti.',
    };
  }
  if (!orgId || orgId === 'demo') {
    return {
      ok: false,
      appliedLevel: currentAutonomy,
      mode: 'blocked',
      error: 'Perubahan level otonomi server hanya aktif pada organisasi nyata.',
    };
  }

  const doUpsert =
    params.upsertFn ??
    (async (id: string, level: Autonomy) =>
      supabase
        .from('planner_agent_settings')
        .upsert(
          {
            org_id: id,
            autonomy: level,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'org_id' },
        ));

  if ((AUTONOMY_RANK[targetAutonomy] ?? 1) <= (AUTONOMY_RANK[currentAutonomy] ?? 1)) {
    const { error } = await doUpsert(orgId, targetAutonomy);
    if (error) {
      return {
        ok: false,
        appliedLevel: currentAutonomy,
        mode: 'blocked',
        error: error.message || 'Gagal menurunkan level otonomi.',
      };
    }
    return { ok: true, appliedLevel: targetAutonomy, mode: 'demoted' };
  }

  const rpcCaller =
    params.rpcFn ??
    (async (fnName: string, args: Record<string, unknown>) =>
      supabase.rpc(fnName, args));

  const safeEvidence =
    Array.isArray(params.evidenceRefs) && params.evidenceRefs.length > 0
      ? params.evidenceRefs.filter((v) => typeof v === 'string' && v.trim().length > 0)
      : [`planner_agent_settings:${orgId}`];

  const { data, error } = await rpcCaller('planner_agent_evaluate_autonomy_transition', {
    p_org_id: orgId,
    p_intent: params.intent ?? 'update_progres_pekerjaan',
    p_category: params.category ?? 'proyek',
    p_amount_band: params.amountBand ?? 'small',
    p_target_level: targetAutonomy,
    p_evidence_refs: safeEvidence,
    p_reason: 'dashboard_owner_request',
  });

  const rec = (data ?? {}) as {
    ok?: boolean;
    blocked?: boolean;
    block_reason?: string | null;
    reason?: string | null;
  };

  if (error || rec.blocked || rec.ok !== true) {
    return {
      ok: false,
      appliedLevel: currentAutonomy,
      mode: 'blocked',
      error:
        rec.block_reason ||
        rec.reason ||
        error?.message ||
        'Belum memenuhi gerbang promosi (min 30 sampel shadow & 98% akurasi).',
    };
  }

  const { error: upsertErr } = await doUpsert(orgId, targetAutonomy);
  if (upsertErr) {
    return {
      ok: false,
      appliedLevel: currentAutonomy,
      mode: 'blocked',
      error: upsertErr.message || 'Gagal menyimpan promosi level otonomi.',
    };
  }

  return { ok: true, appliedLevel: targetAutonomy, mode: 'promoted' };
}
