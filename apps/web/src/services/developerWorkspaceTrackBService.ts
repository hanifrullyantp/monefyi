import { supabase } from '../lib/supabase';

const LOCAL_KEY = 'froyek.developer-command-center.actions.v1';
const TABLE = 'admin_dev_kanban_cards';
const STATUS_TO_DB: Record<string, string> = {
  Inbox: 'mvp_target',
  Triaged: 'human_gate',
  Ready: 'planned',
  'In progress': 'in_progress',
  Review: 'needs_audit',
  Done: 'done_live',
};
const DB_TO_STATUS: Record<string, string> = {
  mvp_target: 'Inbox',
  planned: 'Ready',
  in_progress: 'In progress',
  needs_audit: 'Review',
  human_gate: 'Triaged',
  done_live: 'Done',
};
const DB_TO_LAYER: Record<string, string> = { frontend: 'L3', backend: 'L2', database: 'L2', system: 'L3', ai: 'L3', product: 'L1' };
const configuredAdminUrl = (import.meta.env.VITE_FROYEK_ADMIN_URL as string | undefined)?.replace(/\/$/, '');
const runtimeAdminUrl = typeof window !== 'undefined' && /(^|\.)froyek\.com$/i.test(window.location.hostname) && !/^www?\.froyek\.com$/i.test(window.location.hostname) ? 'https://froyek.com' : window.location.origin;
const ADMIN_API_BASE = configuredAdminUrl || (runtimeAdminUrl || 'https://froyek.com');
const adminApiUrl = (path: string) => `${ADMIN_API_BASE}${path}`;

export interface DeveloperAction {
  id: string;
  title: string;
  status: string;
  updatedAt: string;
  moduleCode?: string;
  layer?: string;
  assignedTeam?: string;
  featureNodeId?: string;
  source: 'supabase' | 'local';
  description?: string;
  acceptanceCriteria?: string[];
  targetPaths?: string[];
  docPaths?: string[];
  agentExecutionPrompt?: string;
}

export interface DeveloperAgentReport {
  id: string;
  agentName: string;
  actorTeam: string;
  branchName?: string;
  commitSha?: string;
  honestFindings: string;
  createdAt: string;
}

function readLocal(): DeveloperAction[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as DeveloperAction[]) : [];
  } catch {
    return [];
  }
}

function writeLocal(actions: DeveloperAction[]): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(LOCAL_KEY, JSON.stringify(actions));
}

export async function loadDeveloperActions(): Promise<DeveloperAction[]> {
  try {
    const { data: session } = await supabase.auth.getSession();
    if (session.session?.access_token) {
      const response = await fetch(adminApiUrl('/api/admin/dev-kanban'), { headers: { Authorization: `Bearer ${session.session.access_token}` }, cache: 'no-store' });
      const body = await response.json().catch(() => ({})) as { cards?: Record<string, unknown>[] };
      if (response.ok && Array.isArray(body.cards)) return body.cards.map((row) => ({ id: String(row.card_code), title: String(row.title), status: DB_TO_STATUS[String(row.column_status)] || 'Inbox', updatedAt: String(row.updated_at || new Date().toISOString()), moduleCode: row.module_code ? String(row.module_code) : undefined, layer: DB_TO_LAYER[String(row.layer)] || String(row.layer || 'L1'), assignedTeam: row.assigned_team ? String(row.assigned_team) : undefined, featureNodeId: row.feature_node_id ? String(row.feature_node_id) : undefined, source: 'supabase' as const }));
    }
  } catch { /* API is optional during local development */ }
  try {
      const { data, error } = await supabase.from(TABLE).select('card_code,feature_node_id,title,column_status,module_code,layer,assigned_team,updated_at').order('updated_at', { ascending: false });
    if (!error && Array.isArray(data)) {
      return data.map((row) => ({
        id: String(row.card_code),
        title: String(row.title),
        status: DB_TO_STATUS[String(row.column_status)] || 'Inbox',
        updatedAt: String(row.updated_at),
        moduleCode: row.module_code ? String(row.module_code) : undefined,
        layer: row.layer ? String(row.layer) : undefined,
        assignedTeam: row.assigned_team ? String(row.assigned_team) : undefined,
        featureNodeId: row.feature_node_id ? String(row.feature_node_id) : undefined,
        source: 'supabase' as const,
      }));
    }
  } catch {
    // The optional table is additive and may not exist in this deployment.
  }
  return readLocal();
}

export async function saveDeveloperAction(action: Omit<DeveloperAction, 'source'>): Promise<DeveloperAction> {
  const localAction: DeveloperAction = { ...action, source: 'local' };
  const current = readLocal().filter((item) => item.id !== action.id);
  writeLocal([localAction, ...current]);
  try {
    const { data: session } = await supabase.auth.getSession();
    if (session.session?.access_token) {
      const response = await fetch(adminApiUrl('/api/admin/dev-kanban'), { method: 'POST', headers: { Authorization: `Bearer ${session.session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'card', id: action.id, card_code: action.id, feature_node_id: action.featureNodeId || action.id, title: action.title, description: action.description, acceptanceCriteria: action.acceptanceCriteria, targetPaths: action.targetPaths, docPaths: action.docPaths, agentExecutionPrompt: action.agentExecutionPrompt, columnStatus: action.status, moduleCode: action.moduleCode, layer: action.layer, assignedTeam: action.assignedTeam, priority: action.status === 'Inbox' ? 'P0_BLOCKER' : 'P2_POLISH' }) });
      const body = await response.json().catch(() => ({})) as { item?: Record<string, unknown> };
      if (response.ok && body.item) return { ...localAction, source: 'supabase' };
    }
  } catch { /* keep browser fallback */ }
  try {
    const { data, error } = await supabase.from(TABLE).upsert({
      card_code: action.id,
      feature_node_id: action.id,
      module_code: action.moduleCode || action.id.slice(0, 2),
      layer: ['frontend', 'backend', 'database', 'system', 'ai', 'product'].includes(action.layer || '') ? action.layer : 'product',
      assigned_team: action.assignedTeam || 'unassigned',
      title: action.title,
      description: '',
      column_status: STATUS_TO_DB[action.status] || 'planned',
      target_paths: [],
      doc_paths: [],
      priority: 'P2_POLISH',
      updated_at: action.updatedAt,
    }, { onConflict: 'card_code' }).select('card_code,feature_node_id,title,column_status,module_code,layer,assigned_team,updated_at').single();
    if (!error && data) {
      return {
        id: String(data.card_code),
        title: String(data.title),
        status: DB_TO_STATUS[String(data.column_status)] || 'Inbox',
        updatedAt: String(data.updated_at),
        moduleCode: data.module_code ? String(data.module_code) : undefined,
        layer: data.layer ? String(data.layer) : undefined,
        assignedTeam: data.assigned_team ? String(data.assigned_team) : undefined,
        featureNodeId: data.feature_node_id ? String(data.feature_node_id) : undefined,
        source: 'supabase',
      };
    }
  } catch {
    // Keep the local action when the optional persistence table is unavailable.
  }
  return localAction;
}

export async function loadDeveloperAgentReports(): Promise<DeveloperAgentReport[]> {
  try {
    const { data: session } = await supabase.auth.getSession();
    if (session.session?.access_token) {
      const response = await fetch(adminApiUrl('/api/admin/dev-kanban'), { headers: { Authorization: `Bearer ${session.session.access_token}` }, cache: 'no-store' });
      const body = await response.json().catch(() => ({})) as { reports?: Record<string, unknown>[] };
      if (response.ok && Array.isArray(body.reports)) return body.reports.map((row) => ({ id: String(row.id), agentName: String(row.agent_name), actorTeam: String(row.actor_team), branchName: row.branch_name ? String(row.branch_name) : undefined, commitSha: row.commit_sha ? String(row.commit_sha) : undefined, honestFindings: String(row.honest_findings), createdAt: String(row.created_at) }));
    }
  } catch { /* API is optional during local development */ }
  try {
    const { data, error } = await supabase.from('admin_dev_agent_reports').select('id,agent_name,actor_team,branch_name,commit_sha,honest_findings,created_at').order('created_at', { ascending: false }).limit(12);
    if (!error && Array.isArray(data)) {
      return data.map((row) => ({
        id: String(row.id),
        agentName: String(row.agent_name),
        actorTeam: String(row.actor_team),
        branchName: row.branch_name ? String(row.branch_name) : undefined,
        commitSha: row.commit_sha ? String(row.commit_sha) : undefined,
        honestFindings: String(row.honest_findings),
        createdAt: String(row.created_at),
      }));
    }
  } catch {
    // Reports are optional until the additive migration is deployed.
  }
  return [];
}
