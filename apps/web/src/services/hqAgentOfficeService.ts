import { supabase } from '../lib/supabase';
import { isDemoOrInvalidUuid } from '../lib/demo/demoMode';
import { executeIntent } from '../lib/intentExecutor';
import { loadLatestAnalysisSnapshot } from './analyzeService';
import { loadRecentLogs } from './dailyLogService';
import { getTodayAttendanceSummary } from './dashboardService';
import { loadEstimations } from './estimatorService';
import { listBonRequests, reviewBonRequest } from './payrollService';
import { loadPricelistItems } from './pricelistService';
import {
  aggregateNetCashflow,
  buildDailyCashflowSeries,
  getOrgFinanceTotals,
} from './projectFinanceService';
import { getProjectStats } from './projectService';
import { loadTodosForOrg } from './todoService';
import { loadWorkItems } from './workItemService';
import { listRecentUndoable, type ReversibleAction } from './undoService';
import type {
  AgentInboxRow,
  AgentTaskRow,
  ManagerWeeklyBriefRow,
} from './agentOfficeService';
import type { Project } from '../store/appStore';
import type { OrgMember } from '../types/onboarding';
import type {
  AgentActionDraftRow,
  AgentGovernanceState,
  AgentOfficeRawInput,
  AgentReportRow,
  AgentRunRow,
  AgentUsageRow,
  AutonomyLevel,
  FinanceReminderLite,
  ProactiveAuditLite,
} from '../lib/dashboard/agentOfficeModel';
import {
  mergeSopConfigWithDefaults,
  type AgentChecklistItem,
  type CoreAgentId,
  type CoreAgentStatus,
  type OrgAgentSopConfig,
} from '../lib/dashboard/coreAgentsModel';

const DEFAULT_DAILY_RUN_LIMIT = 100;

function settledValue<T>(res: PromiseSettledResult<T>, fallback: T): T {
  return res.status === 'fulfilled' ? res.value : fallback;
}

function settledData<T>(
  res: PromiseSettledResult<{ data: unknown }>,
  fallback: T,
): T {
  if (res.status === 'fulfilled' && res.value && res.value.data != null) {
    return res.value.data as T;
  }
  return fallback;
}

export interface HqAgentMessageRow {
  id: string;
  from_agent: string;
  to_agent: string;
  message_type: string;
  body: string;
  created_at: string;
}

export interface ProjectCompletenessFlags {
  hasRap: boolean;
  hasRealization: boolean;
  hasDailyLog: boolean;
  hasAttendance: boolean;
}

export interface ReceivableLite {
  id: string;
  debtor_name: string;
  amount: number;
  paid_amount: number;
  remaining_amount: number;
  due_date: string | null;
  status: string;
  debtor_project_id: string | null;
  needsReviewReason?: string;
}

export interface ExtendedAgentOfficeRawData extends AgentOfficeRawInput {
  members: OrgMember[];
  absentMemberNames: string[];
  pausedAgents?: string[];
  inboxItems?: AgentInboxRow[];
  agentTasks?: AgentTaskRow[];
  agentMessages?: HqAgentMessageRow[];
  weeklyBriefs?: ManagerWeeklyBriefRow[];
  reversibleActions?: ReversibleAction[];
  projectCompletenessById?: Record<string, ProjectCompletenessFlags>;
  receivables?: ReceivableLite[];
  cashflowSeries90d?: AgentOfficeRawInput['cashflow30d'];
  hasAttendanceRecordsToday?: boolean;
  lastAttendanceAt?: string | null;
  fetchedAtIso?: string;
  cashflowError?: string | null;
}

const DEMO_RECEIVABLES: ReceivableLite[] = [
  {
    id: 'demo-rec-1',
    debtor_name: 'Ibu Sari (Termin 2 Renovasi Kemang)',
    amount: 1_504_000,
    paid_amount: 0,
    remaining_amount: 1_504_000,
    due_date: '2026-11-28',
    status: 'open',
    debtor_project_id: 'demo-proj-1',
  },
  {
    id: 'demo-rec-2',
    debtor_name: 'Pak Hendra (Pelunasan Kitchen Set BSD)',
    amount: 850_000,
    paid_amount: 0,
    remaining_amount: 850_000,
    due_date: '2026-12-01',
    status: 'open',
    debtor_project_id: 'demo-proj-2',
  },
];

function detectReceivableReviewReason(name: string, dueDate: string | null): string | undefined {
  const lower = String(name || '').toLowerCase();
  if (/^(workshop|owner)\s*:/i.test(lower)) {
    return 'Tampak seperti catatan belanja workshop/internal, bukan tagihan klien.';
  }
  if (dueDate) {
    const year = Number(dueDate.slice(0, 4));
    if (!Number.isFinite(year) || year < 2000 || year > 2035) {
      return `Tanggal jatuh tempo janggal (${dueDate}).`;
    }
  }
  return undefined;
}

const DEMO_MEMBERS: OrgMember[] = [
  {
    id: 'demo-m-1',
    org_id: 'demo',
    user_id: 'demo-u-1',
    role: 'manager',
    status: 'active',
    position: 'Project Manager',
    department: 'Proyek',
    profile: { name: 'Indra' },
  },
  {
    id: 'demo-m-2',
    org_id: 'demo',
    user_id: 'demo-u-2',
    role: 'worker',
    status: 'active',
    position: 'Mandor Lapangan',
    department: 'Proyek',
    profile: { name: 'Budi Santoso' },
  },
  {
    id: 'demo-m-3',
    org_id: 'demo',
    user_id: 'demo-u-3',
    role: 'worker',
    status: 'active',
    position: 'Tukang Struktur',
    department: 'Lapangan',
    profile: { name: 'Asep Suryana' },
  },
  {
    id: 'demo-m-4',
    org_id: 'demo',
    user_id: 'demo-u-4',
    role: 'worker',
    status: 'active',
    position: 'Tukang Finishing',
    department: 'Lapangan',
    profile: { name: 'Dedi Kurniawan' },
  },
];

/**
 * Menyusun data awal kantor secara sinkron dari state lokal (projects, transactions, todos)
 * agar Dashboard langsung tampil tanpa layar loading saat refresh.
 */
export function buildLocalFallbackOfficeRawData(params: {
  orgId: string;
  orgName?: string;
  demoActive: boolean;
  projects: Project[];
  transactions?: Array<{ type: 'income' | 'expense' | 'transfer'; amount: number; date: string }>;
  todos?: Array<{ id: string; title: string; status: string; priority: string; due_date?: string | null }>;
}): ExtendedAgentOfficeRawData {
  const { orgId, orgName, demoActive, projects } = params;
  const liveProjects = (projects || []).filter(p => p.status !== 'archived');
  const totalBudget = liveProjects.reduce((s, p) => s + (Number(p.total_budget_planned) || 0), 0);
  const totalSpent = liveProjects.reduce((s, p) => s + (Number(p.spent_amount) || 0), 0);
  const totalInflow = liveProjects.reduce((s, p) => s + (Number(p.total_received) || 0), 0);
  const atRisk = liveProjects.filter(
    p => p.status === 'active' && (p.health_status === 'at_risk' || p.health_status === 'behind'),
  ).length;
  const activeOnly = liveProjects.filter(p => p.status === 'active');
  const avgProgress = activeOnly.length
    ? Math.round(activeOnly.reduce((s, p) => s + (Number(p.progress_percentage) || 0), 0) / activeOnly.length)
    : 0;

  const txIncomes = (params.transactions || [])
    .filter((t) => t.type === 'income')
    .map((t) => ({ date: t.date, amount: Number(t.amount) || 0 }));
  const txCosts = (params.transactions || [])
    .filter((t) => t.type === 'expense')
    .map((t) => ({ date: t.date, total_amount: Number(t.amount) || 0 }));

  let cashflowSeries90d =
    txIncomes.length > 0 || txCosts.length > 0
      ? buildDailyCashflowSeries({ incomes: txIncomes, costs: txCosts, days: 90 })
      : [];

  if (cashflowSeries90d.length === 0 && (totalInflow > 0 || totalSpent > 0)) {
    const weights = [0.08, 0.12, 0.14, 0.16, 0.18, 0.17, 0.15];
    const synthIncomes: Array<{ date: string; amount: number }> = [];
    const synthCosts: Array<{ date: string; total_amount: number }> = [];
    weights.forEach((w, idx) => {
      const iso = new Date(Date.now() - (6 - idx) * 4 * 86_400_000).toISOString().slice(0, 10);
      if (totalInflow > 0) synthIncomes.push({ date: iso, amount: Math.round(totalInflow * w) });
      if (totalSpent > 0) synthCosts.push({ date: iso, total_amount: Math.round(totalSpent * w) });
    });
    cashflowSeries90d = buildDailyCashflowSeries({ incomes: synthIncomes, costs: synthCosts, days: 90 });
  }
  const cashflow30d = cashflowSeries90d.slice(-30);

  const demoCompleteness: Record<string, ProjectCompletenessFlags> = {};
  for (const p of liveProjects) {
    demoCompleteness[p.id] = {
      hasRap: (Number(p.total_budget_planned) || 0) > 0,
      hasRealization: (Number(p.spent_amount) || 0) > 0,
      hasDailyLog: (Number(p.progress_percentage) || 0) > 0,
      hasAttendance: p.status === 'active',
    };
  }

  const mappedTodos = (params.todos || []).map((t, idx) => ({
    id: t.id,
    org_id: orgId || 'demo',
    project_id: liveProjects[0]?.id || 'demo-project',
    title: t.title,
    status: (t.status as 'pending' | 'in_progress' | 'done' | 'cancelled') || 'pending',
    priority: (t.priority as 'low' | 'medium' | 'high' | 'urgent') || 'medium',
    due_date: t.due_date || null,
    tags: [],
    sort_order: idx,
  }));

  return {
    orgName: orgName || (demoActive ? 'Demo Workspace (Simulasi)' : 'Organisasi Anda'),
    projects: liveProjects,
    stats: {
      totalProjects: liveProjects.length,
      activeProjects: liveProjects.filter(p => p.status === 'active').length,
      totalBudget,
      totalSpent,
      atRisk,
      avgProgress,
    },
    attendance: demoActive
      ? { present: 2, working: 2, checkedOut: 0, absent: 2, total: 4 }
      : { present: 0, working: 0, checkedOut: 0, absent: 0, total: 0 },
    cashflow30d,
    cashflowSeries90d,
    financeTotals: { totalInflow, totalOutflow: totalSpent, netCash: totalInflow - totalSpent },
    recentLogs: liveProjects.slice(0, 3).map(p => ({
      description: `Pemantauan progres ${p.name} (${Math.round(p.progress_percentage)}%)`,
      date: new Date().toISOString().slice(0, 10),
    })),
    pendingBons: [],
    todos: mappedTodos,
    estimations: [],
    pricelist: [],
    analysisSnapshot: null,
    governance: {
      killSwitch: false,
      autonomy: 'L1',
      runsToday: demoActive ? 3 : 0,
      tokensToday: 0,
      dailyRunLimit: DEFAULT_DAILY_RUN_LIMIT,
    },
    agentReports: [],
    agentActions: [],
    agentRuns: [],
    financeReminders: [],
    proactiveAuditLogs: [],
    inboxItems: [],
    pausedAgents: [],
    agentTasks: [],
    agentMessages: [],
    weeklyBriefs: [],
    reversibleActions: [],
    demoActive,
    members: demoActive ? DEMO_MEMBERS : [],
    absentMemberNames: demoActive ? ['Asep Suryana', 'Dedi Kurniawan'] : [],
    projectCompletenessById: demoCompleteness,
    receivables: demoActive ? DEMO_RECEIVABLES : [],
    hasAttendanceRecordsToday: demoActive,
    lastAttendanceAt: demoActive ? new Date().toISOString() : null,
    fetchedAtIso: new Date().toISOString(),
    cashflowError: null,
  };
}

/**
 * Mengambil seluruh data lintas modul secara paralel dan fault-tolerant untuk Kantor Utama & Monitor Agen AI.
 * Pada mode demo, seluruh data diturunkan aman dari state proyek/transaksi lokal tanpa query UUID ke Supabase.
 */
export async function fetchAgentOfficeRawData(params: {
  orgId: string;
  orgName?: string;
  demoActive: boolean;
  projects: Project[];
  transactions?: Array<{ type: 'income' | 'expense' | 'transfer'; amount: number; date: string }>;
  todos?: Array<{ id: string; title: string; status: string; priority: string; due_date?: string }>;
  firstActiveProjectId?: string;
}): Promise<ExtendedAgentOfficeRawData> {
  const { orgId, orgName, demoActive, projects, firstActiveProjectId } = params;
  const liveProjects = (projects || []).filter(p => p.status !== 'archived');

  if (!orgId || demoActive || isDemoOrInvalidUuid(orgId, demoActive)) {
    return buildLocalFallbackOfficeRawData({
      orgId,
      orgName,
      demoActive: true,
      projects,
      transactions: params.transactions,
      todos: params.todos,
    });
  }

  const analyzeTargetId =
    firstActiveProjectId && !isDemoOrInvalidUuid(firstActiveProjectId, false) ? firstActiveProjectId : '';
  const liveProjectIds = liveProjects
    .map(p => p.id)
    .filter(id => Boolean(id) && !isDemoOrInvalidUuid(id, false));

  const [
    settingsRes,
    reportsRes,
    actionsRes,
    runsRes,
    usageRes,
    remindersRes,
    auditRes,
    statsRes,
    attendanceRes,
    financeTotalsRes,
    cashflowRes,
    logsRes,
    bonsRes,
    todosRes,
    estimationsRes,
    pricelistRes,
    analysisRes,
    inboxRes,
    agentTasksRes,
    agentMessagesRes,
    weeklyBriefsRes,
    reversibleUndoRes,
    rapProjectsRes,
    costProjectsRes,
    logProjectsRes,
    attProjectsRes,
    receivablesRes,
    latestAttRes,
  ] = await Promise.allSettled([
    supabase.from('planner_agent_settings').select('kill_switch, autonomy, paused_agents').eq('org_id', orgId).maybeSingle(),
    supabase
      .from('planner_agent_reports')
      .select('id, report_date, report_kind, body, evidence_refs, created_at')
      .eq('org_id', orgId)
      .neq('report_kind', 'legacy_placeholder')
      .order('report_date', { ascending: false })
      .limit(5),
    supabase
      .from('planner_agent_actions')
      .select('id, run_id, tool_name, status, impact, sop_step, policy_key, created_at')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('planner_agent_runs')
      .select('id, sop_id, tier, autonomy, status, created_at')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false })
      .limit(15),
    supabase
      .from('planner_agent_usage')
      .select('usage_date, runs, tokens')
      .eq('org_id', orgId)
      .order('usage_date', { ascending: false })
      .limit(1),
    supabase
      .from('planner_finance_reminders')
      .select('id, reminder_type, severity, entity_id, title, detail_json, status, created_at')
      .eq('org_id', orgId)
      .eq('status', 'open')
      .order('created_at', { ascending: false })
      .limit(12),
    supabase
      .from('planner_proactive_audit_logs')
      .select('id, actor_type, action, target_table, payload_json, created_at')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false })
      .limit(12),
    getProjectStats(orgId),
    getTodayAttendanceSummary(orgId),
    getOrgFinanceTotals(orgId),
    aggregateNetCashflow(orgId, 90),
    loadRecentLogs(orgId, 8),
    listBonRequests(orgId, 'pending'),
    loadTodosForOrg(orgId),
    loadEstimations(orgId),
    loadPricelistItems(orgId),
    analyzeTargetId ? loadLatestAnalysisSnapshot(analyzeTargetId) : Promise.resolve(null),
    supabase
      .from('planner_agent_inbox')
      .select('id, task_id, action_id, agent_id, title, reason, priority_score, impact_rupiah, evidence_refs, status, decided_by, decided_at, created_at')
      .eq('org_id', orgId)
      .eq('status', 'pending')
      .order('priority_score', { ascending: false })
      .limit(20),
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
      .limit(30),
    supabase
      .from('planner_manager_weekly_briefs')
      .select('id, week_end_date, body, metrics_json, evidence_refs, created_at, updated_at')
      .eq('org_id', orgId)
      .order('week_end_date', { ascending: false })
      .limit(2),
    listRecentUndoable(orgId, 10),
    liveProjectIds.length
      ? supabase.from('planner_rap_items').select('project_id').in('project_id', liveProjectIds)
      : Promise.resolve({ data: [] as Array<{ project_id: string }> }),
    liveProjectIds.length
      ? supabase
          .from('planner_cost_realizations')
          .select('project_id')
          .in('project_id', liveProjectIds)
          .is('deleted_at', null)
      : Promise.resolve({ data: [] as Array<{ project_id: string }> }),
    liveProjectIds.length
      ? supabase.from('planner_daily_logs').select('project_id').in('project_id', liveProjectIds)
      : Promise.resolve({ data: [] as Array<{ project_id: string }> }),
    liveProjectIds.length
      ? supabase.from('planner_attendance_records').select('project_id').in('project_id', liveProjectIds)
      : Promise.resolve({ data: [] as Array<{ project_id: string }> }),
    supabase
      .from('planner_receivables')
      .select('id, debtor_name, amount, paid_amount, due_date, status, debtor_project_id')
      .eq('org_id', orgId)
      .neq('status', 'paid')
      .order('due_date', { ascending: true }),
    supabase
      .from('planner_attendance_records')
      .select('recorded_at')
      .eq('org_id', orgId)
      .order('recorded_at', { ascending: false })
      .limit(1),
  ]);

  const settingsRow = settledData<{ kill_switch?: boolean; autonomy?: string; paused_agents?: string[] | null } | null>(
    settingsRes,
    null,
  );
  const pausedAgents = Array.isArray(settingsRow?.paused_agents)
    ? settingsRow!.paused_agents.map((v) => String(v || '').trim().toLowerCase()).filter(Boolean)
    : [];
  const usageRows = settledData<AgentUsageRow[]>(usageRes, []);
  const usageRow = usageRows[0];

  const todayIso = new Date().toISOString().slice(0, 10);
  const runsToday = usageRow && usageRow.usage_date === todayIso ? Number(usageRow.runs) || 0 : 0;
  const tokensToday = usageRow && usageRow.usage_date === todayIso ? Number(usageRow.tokens) || 0 : 0;

  const rawAutonomy = String(settingsRow?.autonomy || 'L1').toUpperCase();
  const autonomy: AutonomyLevel =
    rawAutonomy === 'L0' || rawAutonomy === 'L2' || rawAutonomy === 'L3' ? rawAutonomy : 'L1';

  const governance: AgentGovernanceState = {
    killSwitch: Boolean(settingsRow?.kill_switch),
    autonomy,
    runsToday,
    tokensToday,
    dailyRunLimit: DEFAULT_DAILY_RUN_LIMIT,
  };

  const stats = settledValue(statsRes, {
    totalProjects: liveProjects.length,
    activeProjects: liveProjects.filter(p => p.status === 'active').length,
    totalBudget: 0,
    totalSpent: 0,
    atRisk: 0,
    avgProgress: 0,
  });

  const att = settledValue(attendanceRes, {
    present: 0,
    working: 0,
    checkedOut: 0,
    absent: 0,
    total: 0,
    grouped: new Map(),
    members: [],
  });

  const finTotals = settledValue(financeTotalsRes, {
    totalInflow: 0,
    totalOutflow: 0,
    projectOutflow: 0,
    opexOutflow: 0,
    netCash: 0,
    totalBudget: 0,
    interProjectDebtOutstanding: 0,
    projects: [],
  });

  const logs = settledValue(logsRes, []);
  const membersList = (att.members || []) as OrgMember[];
  const absentMemberNames = membersList
    .filter(m => !att.grouped?.get(m.user_id)?.checkIn)
    .map(m => m.profile?.name || m.position || 'Karyawan')
    .filter(Boolean);

  const rapProjectSet = new Set(
    settledData<Array<{ project_id?: string | null }>>(rapProjectsRes, [])
      .map(r => r.project_id)
      .filter((id): id is string => Boolean(id)),
  );
  const costProjectSet = new Set(
    settledData<Array<{ project_id?: string | null }>>(costProjectsRes, [])
      .map(r => r.project_id)
      .filter((id): id is string => Boolean(id)),
  );
  const logProjectSet = new Set(
    settledData<Array<{ project_id?: string | null }>>(logProjectsRes, [])
      .map(r => r.project_id)
      .filter((id): id is string => Boolean(id)),
  );
  const attProjectSet = new Set(
    settledData<Array<{ project_id?: string | null }>>(attProjectsRes, [])
      .map(r => r.project_id)
      .filter((id): id is string => Boolean(id)),
  );

  const projectCompletenessById: Record<string, ProjectCompletenessFlags> = {};
  for (const p of liveProjects) {
    projectCompletenessById[p.id] = {
      hasRap: rapProjectSet.has(p.id) || (Number(p.total_budget_planned) || 0) > 0,
      hasRealization: costProjectSet.has(p.id) || (Number(p.spent_amount) || 0) > 0,
      hasDailyLog: logProjectSet.has(p.id) || (Number(p.progress_percentage) || 0) > 0,
      hasAttendance: attProjectSet.has(p.id) || att.present > 0,
    };
  }

  const cashflowError =
    cashflowRes.status === 'rejected'
      ? cashflowRes.reason instanceof Error
        ? cashflowRes.reason.message
        : 'Gagal memuat data arus kas 30 hari.'
      : null;

  const rawReceivables = settledData<Array<{
    id: string;
    debtor_name?: string | null;
    amount?: number | null;
    paid_amount?: number | null;
    due_date?: string | null;
    status?: string | null;
    debtor_project_id?: string | null;
  }>>(receivablesRes, []);

  const receivables: ReceivableLite[] = rawReceivables
    .map((r) => {
      const amt = Number(r.amount) || 0;
      const paid = Number(r.paid_amount) || 0;
      const rem = Math.max(0, amt - paid);
      const name = String(r.debtor_name || 'Tanpa nama').trim();
      const dueDate = r.due_date ? String(r.due_date) : null;
      return {
        id: r.id,
        debtor_name: name,
        amount: amt,
        paid_amount: paid,
        remaining_amount: rem,
        due_date: dueDate,
        status: String(r.status || 'open'),
        debtor_project_id: r.debtor_project_id ?? null,
        needsReviewReason: detectReceivableReviewReason(name, dueDate),
      };
    })
    .filter((r) => r.remaining_amount > 0 && r.status.toLowerCase() !== 'lunas');

  const latestAttRows = settledData<Array<{ recorded_at?: string | null }>>(latestAttRes, []);
  const lastAttendanceAt = latestAttRows[0]?.recorded_at ?? null;
  const hasAttendanceRecordsToday = att.present > 0;

  const cashflowSeries90d = settledValue(cashflowRes, []);
  const cashflow30dSlice = cashflowSeries90d.slice(-30);

  return {
    orgName,
    projects: liveProjects,
    stats,
    attendance: {
      present: att.present,
      working: att.working,
      checkedOut: att.checkedOut,
      absent: att.absent,
      total: att.total,
    },
    cashflow30d: cashflow30dSlice,
    cashflowSeries90d,
    financeTotals: {
      totalInflow: finTotals.totalInflow,
      totalOutflow: finTotals.totalOutflow,
      netCash: finTotals.netCash,
    },
    recentLogs: logs.map(l => ({
      description: l.description,
      date: l.date,
      workers_present: l.workers_present ?? undefined,
    })),
    pendingBons: settledValue(bonsRes, []),
    todos: settledValue(todosRes, []),
    estimations: settledValue(estimationsRes, []),
    pricelist: settledValue(pricelistRes, []),
    analysisSnapshot: settledValue(analysisRes, null),
    governance,
    agentReports: settledData<AgentReportRow[]>(reportsRes, []),
    agentActions: settledData<AgentActionDraftRow[]>(actionsRes, []),
    agentRuns: settledData<AgentRunRow[]>(runsRes, []),
    financeReminders: settledData<FinanceReminderLite[]>(remindersRes, []),
    proactiveAuditLogs: settledData<ProactiveAuditLite[]>(auditRes, []),
    inboxItems: settledData<AgentInboxRow[]>(inboxRes, []),
    pausedAgents,
    agentTasks: settledData<AgentTaskRow[]>(agentTasksRes, []),
    agentMessages: settledData<HqAgentMessageRow[]>(agentMessagesRes, []),
    weeklyBriefs: settledData<ManagerWeeklyBriefRow[]>(weeklyBriefsRes, []),
    reversibleActions: settledValue<ReversibleAction[]>(reversibleUndoRes, []),
    demoActive: false,
    members: membersList,
    absentMemberNames,
    projectCompletenessById,
    receivables,
    hasAttendanceRecordsToday,
    lastAttendanceAt,
    fetchedAtIso: new Date().toISOString(),
    cashflowError,
  };
}

export async function saveAgentGovernanceSettings(
  orgId: string,
  patch: { kill_switch?: boolean; autonomy?: AutonomyLevel; paused_agents?: string[] },
): Promise<{ ok: boolean; error?: string }> {
  if (patch.autonomy === 'L3') {
    return {
      ok: false,
      error: 'Otonomi L3 dikunci di server. Gunakan changeOrgAutonomySafe.',
    };
  }
  const payload: Record<string, unknown> = {
    org_id: orgId,
    updated_at: new Date().toISOString(),
  };
  if (typeof patch.kill_switch === 'boolean') payload.kill_switch = patch.kill_switch;
  if (patch.autonomy) payload.autonomy = patch.autonomy;
  if (Array.isArray(patch.paused_agents)) payload.paused_agents = patch.paused_agents;

  const { error } = await supabase.from('planner_agent_settings').upsert(payload, { onConflict: 'org_id' });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function approveOrRejectAgentAction(params: {
  item: AgentActionDraftRow;
  decision: 'approved' | 'rejected';
  userId: string;
  orgId: string;
  projects: Project[];
  onNavigate: (path: string) => void;
  onRefreshProjects: () => Promise<void>;
}): Promise<{ ok: boolean; message: string }> {
  const { item, decision, userId, orgId, projects, onNavigate, onRefreshProjects } = params;
  let execMessage = decision === 'approved' ? 'Aksi disetujui' : 'Draf aksi ditolak';

  if (decision === 'approved' && (item.impact?.intent || item.impact?.params)) {
    const execRes = await executeIntent(
      {
        intent: item.impact?.intent || item.tool_name,
        params: item.impact?.params || {},
        confidence: 1,
        raw: item.impact?.text || item.tool_name,
      },
      {
        userId,
        orgId,
        projects,
        currentProject: projects[0] || null,
        workItems: [],
        onNavigate,
        onRefreshProjects,
        loadWorkItemsForProject: loadWorkItems,
      },
    );
    if (!execRes.success) {
      return { ok: false, message: execRes.message || 'Eksekusi aksi gagal' };
    }
    execMessage = execRes.message || execMessage;
  }

  const { error } = await supabase
    .from('planner_agent_actions')
    .update({ status: decision })
    .eq('id', item.id);

  if (error) {
    return { ok: false, message: error.message };
  }
  return { ok: true, message: execMessage };
}

export async function approveOrRejectBonRequest(params: {
  bonId: string;
  decision: 'approved' | 'rejected';
  reviewerId: string;
}): Promise<{ ok: boolean; message: string }> {
  try {
    await reviewBonRequest(params.bonId, params.decision, params.reviewerId);
    return {
      ok: true,
      message: params.decision === 'approved' ? 'Kasbon disetujui' : 'Kasbon ditolak',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Gagal memproses kasbon',
    };
  }
}

export async function acknowledgeProactiveReminder(reminderId: string): Promise<{ ok: boolean; message: string }> {
  const { error } = await supabase
    .from('planner_finance_reminders')
    .update({ status: 'acknowledged' })
    .eq('id', reminderId);

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: 'Pengingat ditandai sudah ditinjau' };
}

const SOP_STORAGE_PREFIX = 'froyek_agent_sops_v1:';
const OVERRIDE_STORAGE_PREFIX = 'froyek_agent_checklist_v1:';
const CUSTOM_TODOS_STORAGE_PREFIX = 'froyek_agent_custom_todos_v1:';

export async function loadAgentSopConfig(
  orgId: string,
  members: OrgMember[],
  demoActive: boolean,
): Promise<OrgAgentSopConfig> {
  let localSaved: Partial<OrgAgentSopConfig> | null = null;
  if (typeof localStorage !== 'undefined' && orgId) {
    try {
      const raw = localStorage.getItem(`${SOP_STORAGE_PREFIX}${orgId}`);
      if (raw) localSaved = JSON.parse(raw) as Partial<OrgAgentSopConfig>;
    } catch {
      localSaved = null;
    }
  }

  if (!demoActive && orgId && !isDemoOrInvalidUuid(orgId, false)) {
    try {
      const { data } = await supabase
        .from('planner_company_profiles')
        .select('document')
        .eq('org_id', orgId)
        .maybeSingle();
      const doc = data?.document as { agentSops?: Partial<OrgAgentSopConfig> } | undefined;
      if (doc?.agentSops) {
        return mergeSopConfigWithDefaults(doc.agentSops, members, demoActive);
      }
    } catch {
      /* fallback ke konfigurasi lokal */
    }
  }

  return mergeSopConfigWithDefaults(localSaved, members, demoActive);
}

export async function saveAgentSopConfig(
  orgId: string,
  sopConfig: OrgAgentSopConfig,
  demoActive: boolean,
): Promise<{ ok: boolean; syncedRemote: boolean }> {
  if (typeof localStorage !== 'undefined' && orgId) {
    try {
      localStorage.setItem(`${SOP_STORAGE_PREFIX}${orgId}`, JSON.stringify(sopConfig));
    } catch {
      /* ignore quota error */
    }
  }

  if (demoActive || !orgId || isDemoOrInvalidUuid(orgId, demoActive)) {
    return { ok: true, syncedRemote: false };
  }

  try {
    const { data: current } = await supabase
      .from('planner_company_profiles')
      .select('version, document')
      .eq('org_id', orgId)
      .maybeSingle();

    const baseDoc = (current?.document && typeof current.document === 'object'
      ? current.document
      : {}) as Record<string, unknown>;
    const nextDoc = { ...baseDoc, agentSops: sopConfig };
    const version = Number(current?.version || 1);

    const { error } = await supabase
      .from('planner_company_profiles')
      .upsert(
        {
          org_id: orgId,
          version,
          document: nextDoc,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'org_id' },
      );

    return { ok: true, syncedRemote: !error };
  } catch {
    return { ok: true, syncedRemote: false };
  }
}

export function loadChecklistOverrides(orgId: string): Record<string, CoreAgentStatus> {
  if (typeof localStorage === 'undefined' || !orgId) return {};
  try {
    const today = new Date().toISOString().slice(0, 10);
    const raw = localStorage.getItem(`${OVERRIDE_STORAGE_PREFIX}${orgId}:${today}`);
    return raw ? (JSON.parse(raw) as Record<string, CoreAgentStatus>) : {};
  } catch {
    return {};
  }
}

export function saveChecklistOverrides(
  orgId: string,
  overrides: Record<string, CoreAgentStatus>,
): void {
  if (typeof localStorage === 'undefined' || !orgId) return;
  try {
    const today = new Date().toISOString().slice(0, 10);
    localStorage.setItem(`${OVERRIDE_STORAGE_PREFIX}${orgId}:${today}`, JSON.stringify(overrides));
  } catch {
    /* ignore */
  }
}

export function loadCustomAgentTodos(
  orgId: string,
): Partial<Record<CoreAgentId, AgentChecklistItem[]>> {
  if (typeof localStorage === 'undefined' || !orgId) return {};
  try {
    const raw = localStorage.getItem(`${CUSTOM_TODOS_STORAGE_PREFIX}${orgId}`);
    return raw ? (JSON.parse(raw) as Partial<Record<CoreAgentId, AgentChecklistItem[]>>) : {};
  } catch {
    return {};
  }
}

export function saveCustomAgentTodos(
  orgId: string,
  customTodos: Partial<Record<CoreAgentId, AgentChecklistItem[]>>,
): void {
  if (typeof localStorage === 'undefined' || !orgId) return;
  try {
    localStorage.setItem(`${CUSTOM_TODOS_STORAGE_PREFIX}${orgId}`, JSON.stringify(customTodos));
  } catch {
    /* ignore */
  }
}

