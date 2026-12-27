import { NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const STATUSES = new Set(["mvp_target", "planned", "in_progress", "needs_audit", "human_gate", "done_live"]);
const LAYERS = new Set(["frontend", "backend", "database", "system", "ai", "product"]);
const TEAMS = new Set(["team_1", "team_2", "ai_agent", "owner", "unassigned"]);
const PRIORITIES = new Set(["P0_BLOCKER", "P1_MVP", "P2_POLISH", "P3_LATER"]);
const LAYER_ALIASES: Record<string, string> = { L0: "system", L1: "frontend", L2: "backend", L3: "frontend", L4: "product" };
const PRIORITY_ALIASES: Record<string, string> = { KRITIS: "P0_BLOCKER", TINGGI: "P1_MVP", SEDANG: "P2_POLISH", RENDAH: "P3_LATER", P2: "P2_POLISH", P3: "P3_LATER" };
const CARD_FIELDS = "id,card_code,feature_node_id,module_code,layer,title,description,acceptance_criteria,target_paths,doc_paths,column_status,assigned_team,assignee_name,priority,agent_execution_prompt,last_agent_summary,sort_order,updated_at";

function responseError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(request: Request) {
  const auth = await requireContentAdmin(request);
  if (!auth.ok) return responseError(auth.error, auth.status);
  const supabase = getSupabaseServerClient();
  if (!supabase) return responseError("Supabase server belum dikonfigurasi.", 503);
  const { data, error } = await supabase.from("admin_dev_kanban_cards").select(CARD_FIELDS).order("sort_order").order("updated_at", { ascending: false });
  if (error) return responseError("Kartu Kanban gagal dimuat.", 500);
  return NextResponse.json({ cards: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requireContentAdmin(request);
  if (!auth.ok) return responseError(auth.error, auth.status);
  const supabase = getSupabaseServerClient();
  if (!supabase) return responseError("Supabase server belum dikonfigurasi.", 503);
  const body = await request.json().catch(() => null);
  const card = body?.card;
  const cardCode = String(card?.cardCode ?? card?.card_code ?? card?.id ?? "").trim();
  const title = String(card?.title ?? "").trim();
  const status = String(card?.columnStatus ?? card?.column_status ?? "mvp_target");
  if (!cardCode || !title || !STATUSES.has(status)) return responseError("cardCode, title, atau status tidak valid.", 400);
  const requestedLayer = LAYER_ALIASES[String(card?.layer ?? "product")] ?? String(card?.layer ?? "product");
  const requestedTeam = String(card?.assignedTeam ?? card?.assigned_team ?? "unassigned");
  const requestedPriority = PRIORITY_ALIASES[String(card?.priority ?? "P1_MVP")] ?? String(card?.priority ?? "P1_MVP");
  if (!LAYERS.has(requestedLayer) || !TEAMS.has(requestedTeam) || !PRIORITIES.has(requestedPriority)) {
    return responseError("Layer, tim, atau prioritas Kanban tidak valid.", 400);
  }
  const values = {
    card_code: cardCode,
    feature_node_id: card?.featureNodeId ?? card?.feature_node_id ?? cardCode,
    module_code: card?.moduleCode ?? card?.module_code ?? cardCode.slice(0, 2),
    layer: requestedLayer,
    title,
    description: card?.description ?? "",
    acceptance_criteria: card?.acceptanceCriteria ?? card?.acceptance_criteria ?? [],
    target_paths: card?.targetPaths ?? card?.target_paths ?? [],
    doc_paths: card?.docPaths ?? card?.doc_paths ?? [],
    column_status: status,
    assigned_team: requestedTeam,
    assignee_name: card?.assigneeName ?? card?.assignee_name ?? null,
    priority: requestedPriority,
    agent_execution_prompt: card?.agentExecutionPrompt ?? card?.agent_execution_prompt ?? "",
    last_agent_summary: card?.lastAgentSummary ?? card?.last_agent_summary ?? null,
    sort_order: Number.isFinite(card?.sortOrder) ? card.sortOrder : 0,
  };
  const { data: existing, error: existingError } = await supabase.from("admin_dev_kanban_cards").select("id").eq("card_code", cardCode).maybeSingle();
  if (existingError) return responseError("Kartu Kanban gagal divalidasi.", 500);
  if (existing) return responseError("cardCode sudah digunakan; gunakan PATCH untuk memperbarui kartu.", 409);
  const { data, error } = await supabase.from("admin_dev_kanban_cards").insert(values).select(CARD_FIELDS).single();
  if (error) return responseError("Kartu Kanban gagal disimpan.", 500);
  return NextResponse.json({ card: data }, { status: 200 });
}

export async function PATCH(request: Request) {
  const auth = await requireContentAdmin(request);
  if (!auth.ok) return responseError(auth.error, auth.status);
  const supabase = getSupabaseServerClient();
  if (!supabase) return responseError("Supabase server belum dikonfigurasi.", 503);
  const body = await request.json().catch(() => null);
  const cardCode = String(body?.cardCode ?? body?.card_code ?? "").trim();
  const updates = body?.updates;
  if (!cardCode || !updates || typeof updates !== "object") return responseError("cardCode dan updates wajib diisi.", 400);
  const patch: Record<string, unknown> = {};
  const mapping: Record<string, string> = { columnStatus: "column_status", column_status: "column_status", layer: "layer", assignedTeam: "assigned_team", assigned_team: "assigned_team", assigneeName: "assignee_name", assignee_name: "assignee_name", lastAgentSummary: "last_agent_summary", last_agent_summary: "last_agent_summary", agentExecutionPrompt: "agent_execution_prompt", agent_execution_prompt: "agent_execution_prompt", sortOrder: "sort_order", sort_order: "sort_order", title: "title", description: "description", priority: "priority" };
  for (const [key, column] of Object.entries(mapping)) if (Object.hasOwn(updates, key)) patch[column] = updates[key];
  const { data: current, error: currentError } = await supabase.from("admin_dev_kanban_cards").select("column_status").eq("card_code", cardCode).maybeSingle();
  if (currentError) return responseError("Kartu Kanban gagal divalidasi.", 500);
  if (!current) return responseError("Kartu Kanban tidak ditemukan.", 404);
  if (patch.layer !== undefined) patch.layer = LAYER_ALIASES[String(patch.layer)] ?? patch.layer;
  if (patch.priority !== undefined) patch.priority = PRIORITY_ALIASES[String(patch.priority)] ?? patch.priority;
  if (patch.layer !== undefined && !LAYERS.has(String(patch.layer))) return responseError("Layer Kanban tidak valid.", 400);
  if (patch.assigned_team !== undefined && !TEAMS.has(String(patch.assigned_team))) return responseError("Tim Kanban tidak valid.", 400);
  if (patch.priority !== undefined && !PRIORITIES.has(String(patch.priority))) return responseError("Prioritas Kanban tidak valid.", 400);
  if (patch.column_status !== undefined && !STATUSES.has(String(patch.column_status))) return responseError("Status Kanban tidak valid.", 400);
  if (current.column_status === "human_gate" && patch.column_status !== undefined && patch.column_status !== "human_gate") {
    return responseError("Kartu human_gate memerlukan verifikasi pemilik sebelum dipindahkan.", 409);
  }
  if (current.column_status === "done_live" && patch.column_status !== undefined && patch.column_status !== "done_live") {
    return responseError("Kartu done_live tidak dapat diturunkan melalui API ini.", 409);
  }
  if (patch.column_status === "done_live" && current.column_status !== "done_live") {
    return responseError("done_live memerlukan verifikasi produksi melalui alur pemilik.", 409);
  }
  if (patch.sort_order !== undefined) {
    const sortOrder = Number(patch.sort_order);
    if (!Number.isInteger(sortOrder)) return responseError("sortOrder harus berupa bilangan bulat.", 400);
    patch.sort_order = sortOrder;
  }
  for (const field of ["title", "description", "assigned_team", "assignee_name", "last_agent_summary", "agent_execution_prompt"]) {
    if (patch[field] !== undefined && patch[field] !== null && typeof patch[field] !== "string") return responseError(`${field} harus berupa teks.`, 400);
  }
  if (!Object.keys(patch).length) return responseError("Tidak ada field yang dapat diperbarui.", 400);
  const { data, error } = await supabase.from("admin_dev_kanban_cards").update(patch).eq("card_code", cardCode).select(CARD_FIELDS).maybeSingle();
  if (error) return responseError("Kartu Kanban gagal diperbarui.", 500);
  if (!data) return responseError("Kartu Kanban tidak ditemukan.", 404);
  return NextResponse.json({ card: data });
}
