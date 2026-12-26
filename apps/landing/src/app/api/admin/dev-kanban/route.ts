import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

const CARD_COLUMNS = "card_code,feature_node_id,module_code,layer,title,description,acceptance_criteria,target_paths,doc_paths,column_status,assigned_team,assignee_name,priority,honest_score_before,target_score_after,agent_execution_prompt,last_agent_summary,last_commit_sha,sort_order,created_at,updated_at";
const REPORT_COLUMNS = "id,actor_team,agent_name,commit_sha,branch_name,touched_nodes,gate_results,honest_findings,next_targets,created_at";
const STATUS: Record<string, string> = { backlog: "mvp_target", planned: "planned", in_progress: "in_progress", needs_audit: "needs_audit", human_gate: "human_gate", done: "done_live" };
const LAYER: Record<string, string> = { L0: "product", L1: "product", L2: "backend", L3: "frontend", L4: "system", frontend: "frontend", backend: "backend", database: "database", system: "system", systemInfra: "system", ai: "ai", product: "product" };
const TEAM = new Set(["team_1", "team_2", "ai_agent", "owner", "unassigned"]);
const ALLOWED_ORIGINS = new Set(["https://froyek.com", "https://www.froyek.com", "http://localhost:5173", "http://localhost:3000"]);
function cors(req: NextRequest, response: NextResponse): NextResponse { const origin = req.headers.get("origin") || ""; if (ALLOWED_ORIGINS.has(origin)) { response.headers.set("Access-Control-Allow-Origin", origin); response.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type"); response.headers.set("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS"); response.headers.set("Vary", "Origin"); } return response; }
export async function OPTIONS(req: NextRequest) { return cors(req, new NextResponse(null, { status: 204 })); }

function json(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function dbCard(body: Record<string, unknown>) {
  const code = String(body.card_code || body.id || "").trim();
  if (!code) throw new Error("card_code wajib diisi.");
  return {
    card_code: code,
    feature_node_id: String(body.feature_node_id || body.featureNodeId || code),
    module_code: String(body.module_code || body.moduleCode || code.slice(0, 2)),
    layer: LAYER[String(body.layer || "L1")] || "product",
    title: String(body.title || code).trim(),
    description: String(body.description || ""),
    acceptance_criteria: json(body.acceptance_criteria || body.acceptanceCriteria),
    target_paths: json(body.target_paths || body.targetPaths),
    doc_paths: json(body.doc_paths || body.docPaths),
    column_status: STATUS[String(body.column_status || body.columnStatus || "backlog")] || "mvp_target",
    assigned_team: TEAM.has(String(body.assigned_team || body.assignedTeam)) ? String(body.assigned_team || body.assignedTeam) : "unassigned",
    assignee_name: body.assignee_name || body.assigneeName || null,
    priority: ["P0_BLOCKER", "P1_MVP", "P2_POLISH", "P3_LATER"].includes(String(body.priority)) ? String(body.priority) : "P2_POLISH",
    honest_score_before: typeof body.honest_score_before === "number" ? body.honest_score_before : null,
    target_score_after: typeof body.target_score_after === "number" ? body.target_score_after : null,
    agent_execution_prompt: String(body.agent_execution_prompt || body.agentExecutionPrompt || ""),
    last_agent_summary: body.last_agent_summary || body.lastAgentSummary || null,
    last_commit_sha: body.last_commit_sha || body.lastCommitSha || null,
    sort_order: typeof body.sort_order === "number" ? body.sort_order : 0,
  };
}

export async function GET(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) return cors(req, NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }));
  const result = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    const [cards, reports] = await Promise.all([
      sb.from("admin_dev_kanban_cards").select(CARD_COLUMNS).order("sort_order").order("updated_at", { ascending: false }),
      sb.from("admin_dev_agent_reports").select(REPORT_COLUMNS).order("created_at", { ascending: false }).limit(50),
    ]);
    return { data: { cards: cards.data || [], reports: reports.data || [] }, error: cards.error || reports.error };
  });
  if (result.error) return cors(req, NextResponse.json({ ok: false, error: result.error.message }, { status: 400 }));
  return cors(req, NextResponse.json({ ok: true, ...(result.data || {}) }));
}

export async function POST(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) return cors(req, NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }));
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action || "card");
  const result = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    if (action === "report") {
      const row = { actor_team: TEAM.has(String(body.actor_team || body.actorTeam)) ? String(body.actor_team || body.actorTeam) : "unassigned", agent_name: String(body.agent_name || body.agentName || "Developer Agent"), commit_sha: body.commit_sha || body.commitSha || null, branch_name: body.branch_name || body.branchName || null, touched_nodes: json(body.touched_nodes || body.touchedNodes), gate_results: body.gate_results || body.gateResults || {}, honest_findings: String(body.honest_findings || body.honestFindings || ""), next_targets: json(body.next_targets || body.nextTargets) };
      return sb.from("admin_dev_agent_reports").insert(row).select(REPORT_COLUMNS).single();
    }
    return sb.from("admin_dev_kanban_cards").upsert(dbCard(body), { onConflict: "card_code" }).select(CARD_COLUMNS).single();
  });
  if (result.error) return cors(req, NextResponse.json({ ok: false, error: result.error.message }, { status: 400 }));
  return cors(req, NextResponse.json({ ok: true, item: result.data }));
}

export async function PATCH(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) return cors(req, NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }));
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const cardCode = String(body.card_code || body.id || "").trim();
  if (!cardCode) return cors(req, NextResponse.json({ ok: false, error: "card_code wajib diisi." }, { status: 400 }));
  const row = dbCard({ ...body, card_code: cardCode });
  const result = await runWithSupabaseFallback(auth.accessToken, async (sb) => sb.from("admin_dev_kanban_cards").update(row).eq("card_code", cardCode).select(CARD_COLUMNS).single());
  if (result.error) return cors(req, NextResponse.json({ ok: false, error: result.error.message }, { status: 400 }));
  return cors(req, NextResponse.json({ ok: true, item: result.data }));
}
