import type { NextRequest } from "next/server";
import { KanbanCreateSchema, KanbanPatchSchema } from "@/lib/readiness/devKanbanSchema";
import { devOsJson, devOsOptions, devOsUnavailable, requireDevOsAdmin } from "@/lib/readiness/devOsAuth";

const cardsTable = "admin_dev_kanban_cards";
const pageSize = 200;
const columns = {
  cardCode: "card_code",
  featureNodeId: "feature_node_id",
  moduleCode: "module_code",
  layer: "layer",
  title: "title",
  description: "description",
  acceptanceCriteria: "acceptance_criteria",
  targetPaths: "target_paths",
  docPaths: "doc_paths",
  columnStatus: "column_status",
  assignedTeam: "assigned_team",
  priority: "priority",
  agentExecutionPrompt: "agent_execution_prompt",
} as const;

function toRow(input: Partial<Record<keyof typeof columns, unknown>>) {
  return Object.fromEntries(Object.entries(columns).filter(([key]) => key in input)
    .map(([key, column]) => [column, input[key as keyof typeof columns]]));
}

export async function OPTIONS(req: NextRequest) { return devOsOptions(req); }

export async function GET(req: NextRequest) {
  const auth = await requireDevOsAdmin(req);
  if (auth.response) return auth.response;
  const cards: object[] = [];
  let after: string | undefined;
  for (;;) {
    const page = auth.client.from(cardsTable).select("*").order("card_code").limit(pageSize);
    const { data, error } = await (after ? page.gt("card_code", after) : page);
    if (error) return devOsUnavailable(req);
    if (!data.length) break;
    cards.push(...data);
    after = data[data.length - 1].card_code;
  }
  const { data: reports, error } = await auth.client.from("admin_dev_agent_reports")
    .select("id,agent_name,actor_team,branch_name,commit_sha,honest_findings,created_at")
    .order("created_at", { ascending: false }).order("id").limit(20);
  return devOsJson(req, { ok: true, cards, reports: reports ?? [], reportConnection: error ? "unavailable" : "supabase" });
}

export async function POST(req: NextRequest) {
  const auth = await requireDevOsAdmin(req);
  if (auth.response) return auth.response;
  const parsed = KanbanCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return devOsJson(req, { ok: false, error: "Data kartu tidak valid." }, 400);
  if (parsed.data.columnStatus === "done_live") return devOsJson(req, { ok: false, error: "Done live memerlukan verifikasi produksi." }, 409);
  const { data, error } = await auth.client.from(cardsTable)
    .upsert(toRow(parsed.data), { onConflict: "card_code", ignoreDuplicates: true }).select("*").maybeSingle();
  if (error) return devOsUnavailable(req);
  if (data) return devOsJson(req, { ok: true, item: data }, 201);
  const existing = await auth.client.from(cardsTable).select("*").eq("card_code", parsed.data.cardCode).maybeSingle();
  if (existing.error) return devOsUnavailable(req);
  if (!existing.data) return devOsJson(req, { ok: false, error: "Kartu berubah. Muat ulang papan." }, 409);
  return devOsJson(req, { ok: true, item: existing.data });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireDevOsAdmin(req);
  if (auth.response) return auth.response;
  const parsed = KanbanPatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return devOsJson(req, { ok: false, error: "Perubahan kartu tidak valid." }, 400);
  const { cardCode, expectedUpdatedAt, ...changes } = parsed.data;
  let update = auth.client.from(cardsTable).update(toRow(changes))
    .eq("card_code", cardCode).eq("updated_at", expectedUpdatedAt);
  if (changes.columnStatus === "done_live") update = update.eq("column_status", "done_live");
  else if (changes.columnStatus === "human_gate") update = update.neq("column_status", "done_live");
  else if (changes.columnStatus) update = update.not("column_status", "in", "(human_gate,done_live)");
  const { data, error } = await update.select("*").maybeSingle();
  if (error) return devOsUnavailable(req);
  if (!data) return devOsJson(req, { ok: false, error: "Kartu berubah. Muat ulang papan." }, 409);
  return devOsJson(req, { ok: true, item: data });
}
