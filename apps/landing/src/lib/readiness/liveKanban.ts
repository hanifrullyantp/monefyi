import { getSupabaseClient } from "@/lib/supabase/client";
import { DATA, type KanbanCard } from "@/lib/readiness/commandCenter";

export const LOCAL_KEY = "froyek.command-center.kanban.v2";
const STATUS: Record<string, KanbanCard["columnStatus"]> = { mvp_target: "backlog", planned: "planned", in_progress: "in_progress", needs_audit: "needs_audit", human_gate: "human_gate", done_live: "done" };
const LAYER: Record<string, string> = { frontend: "L3", backend: "L2", database: "L2", system: "L3", ai: "L3", product: "L1" };

export function reconcileKanbanCards(canonical: KanbanCard[], live: KanbanCard[]): KanbanCard[] {
  const merged = new Map(canonical.map((card) => [card.cardCode || card.id, card]));
  for (const card of live) merged.set(card.cardCode || card.id, { ...merged.get(card.cardCode || card.id), ...card });
  return [...merged.values()].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
}

export function blockerCards(): KanbanCard[] {
  return DATA.modules.flatMap((module) => module.remainingItems.map((item) => ({
    id: item.id,
    cardCode: item.id,
    featureNodeId: item.id,
    moduleCode: module.code,
    layer: "L1",
    title: item.title,
    description: item.impact,
    acceptanceCriteria: [item.nextAction],
    targetPaths: module.repoPaths,
    docPaths: [module.docPath],
    columnStatus: item.severity === "KRITIS" ? "human_gate" : "planned",
    assignedTeam: "unassigned",
    priority: item.severity === "KRITIS" ? "P0_BLOCKER" : item.severity === "TINGGI" ? "P1_MVP" : "P2_POLISH",
    agentExecutionPrompt: item.nextAction,
  })));
}

export interface LiveKanbanPayload { cards: KanbanCard[]; reports: Array<{ id: string; agentName: string; actorTeam: string; branchName?: string; commitSha?: string; honestFindings: string; createdAt: string }> }

function fromDb(row: Record<string, unknown>): KanbanCard {
  return { id: String(row.card_code), cardCode: String(row.card_code), featureNodeId: String(row.feature_node_id || row.card_code), moduleCode: String(row.module_code || ""), layer: LAYER[String(row.layer)] || "L1", title: String(row.title || ""), description: String(row.description || ""), acceptanceCriteria: Array.isArray(row.acceptance_criteria) ? row.acceptance_criteria.map(String) : [], targetPaths: Array.isArray(row.target_paths) ? row.target_paths.map(String) : [], docPaths: Array.isArray(row.doc_paths) ? row.doc_paths.map(String) : [], columnStatus: STATUS[String(row.column_status)] || "backlog", assignedTeam: String(row.assigned_team || "unassigned"), assigneeName: row.assignee_name ? String(row.assignee_name) : undefined, priority: String(row.priority || "P2"), agentExecutionPrompt: String(row.agent_execution_prompt || ""), lastAgentSummary: row.last_agent_summary ? String(row.last_agent_summary) : undefined, sortOrder: Number(row.sort_order || 0) };
}

function localCards(): KanbanCard[] { try { const raw = typeof window !== "undefined" ? window.localStorage.getItem(LOCAL_KEY) : null; const parsed = raw ? JSON.parse(raw) : []; return Array.isArray(parsed) ? parsed : []; } catch { return []; } }
export function saveLocalKanban(cards: KanbanCard[]): void { try { window.localStorage.setItem(LOCAL_KEY, JSON.stringify(cards)); } catch { /* browser storage is optional */ } }

export async function loadLiveKanban(canonical: KanbanCard[]): Promise<LiveKanbanPayload> {
  const fallback = reconcileKanbanCards(canonical, localCards());
  const client = getSupabaseClient();
  const token = client ? (await client.auth.getSession()).data.session?.access_token : null;
  if (!token) return { cards: fallback, reports: [] };
  try {
    const response = await fetch("/api/admin/dev-kanban", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    const body = (await response.json().catch(() => ({}))) as { cards?: Record<string, unknown>[] };
    if (!response.ok || !Array.isArray(body.cards)) return { cards: fallback, reports: [] };
    const result = reconcileKanbanCards(reconcileKanbanCards(blockerCards(), body.cards.map(fromDb)), localCards());
    saveLocalKanban(result);
    const reports = Array.isArray((body as { reports?: unknown }).reports) ? (body as { reports: LiveKanbanPayload["reports"] }).reports : [];
    return { cards: result, reports };
  } catch { return { cards: fallback, reports: [] }; }
}

export async function persistLiveKanban(card: KanbanCard): Promise<void> {
  const client = getSupabaseClient();
  const token = client ? (await client.auth.getSession()).data.session?.access_token : null;
  if (!token) return;
  await fetch("/api/admin/dev-kanban", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ ...card, action: "card" }) }).catch(() => undefined);
}
