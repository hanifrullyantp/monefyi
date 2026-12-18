import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  admitRun,
  canonicalizeActionKey,
  decideActionStatus,
  explainAction,
  isNeverAutonomousAction,
  resolveToolRiskAndAmount,
  type Autonomy,
} from "../_shared/agent/runtime.ts";
import { specForSop } from "../_shared/agent/agentSpec.ts";
import { TOOLS, toolsFor, type OrgRole, type Specialist } from "../_shared/agent/registry.ts";
import { routeTiered, runSopLoop, type LoopExecutorResult } from "../_shared/agent/loop.ts";
import {
  DEFAULT_MODEL_FALLBACK_CHAIN,
  DEFAULT_VISION_MODEL,
  executeWithFallbackAndRepair,
  type LlmCallRequest,
  type LlmCallResult,
} from "../_shared/agent/llmEngine.ts";
import { checkProfilePrerequisites } from "../_shared/agent/profileBootstrap.ts";
import type { CompanyProfile } from "../_shared/agent/profileCore.ts";
import { SOP_CATALOG } from "../_shared/agent/sopData.ts";
import { screenFlowBody } from "../_shared/agent/flow.ts";
import { writeAudit } from "../_shared/audit.ts";
import { getCorsHeaders, handleCorsPreflightRequest } from "../_shared/cors.ts";
import { monitorEvent, monitorError, monitorAsync } from "../_shared/monitoring.ts";
import { logAuditEventServer } from "../_shared/agent/backup/auditLogger.ts";

const AUTONOMY_RANK: Record<Autonomy, number> = { L0: 0, L1: 1, L2: 2, L3: 3 };

function formatOrgDate(timeZone: string): string {
  try {
    return new Date().toLocaleDateString("en-CA", { timeZone });
  } catch {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  }
}

function logAgentEvent(
  orgId: string,
  userId: string,
  action: string,
  metadata: Record<string, unknown>,
) {
  monitorEvent({
    level: "info",
    message: action,
    org_id: orgId,
    user_id: userId,
    ...(metadata),
  });
}

// Rate limiter sederhana per user (sliding window 1 menit, max 60 request)
const rateLimitStore = new Map<string, { count: number; windowStart: number }>();
const RATE_LIMIT_MAX = 60;
const RATE_LIMIT_WINDOW_MS = 60_000;

function checkRateLimit(userId: string): { ok: true } | { ok: false; retryAfter: number } {
  const now = Date.now();
  const entry = rateLimitStore.get(userId);
  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    rateLimitStore.set(userId, { count: 1, windowStart: now });
    return { ok: true };
  }
  if (entry.count >= RATE_LIMIT_MAX) {
    return { ok: false, retryAfter: RATE_LIMIT_WINDOW_MS - (now - entry.windowStart) };
  }
  entry.count += 1;
  return { ok: true };
}

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimitStore.entries()) {
    if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS * 2) {
      rateLimitStore.delete(key);
    }
  }
}, RATE_LIMIT_WINDOW_MS * 5);

type AttachmentInput = { name: string; url: string; mimeType?: string };

function sanitizeAttachments(raw: unknown): AttachmentInput[] {
  if (!Array.isArray(raw)) return [];
  const out: AttachmentInput[] = [];
  for (const item of raw.slice(0, 4)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const url = typeof obj.url === "string" ? obj.url.trim() : "";
    if (!url || !/^https?:\/\/|^data:image\/(png|jpeg|jpg|webp);base64,/i.test(url)) continue;
    out.push({
      name: typeof obj.name === "string" ? obj.name.slice(0, 80) : "lampiran",
      url,
      mimeType: typeof obj.mimeType === "string" ? obj.mimeType.slice(0, 40) : undefined,
    });
  }
  return out;
}

async function buildCompactOrgContext(
  userClient: SupabaseClient,
  orgId: string,
): Promise<{ summary: Record<string, unknown>; evidenceRefs: Array<{ table: string; id: string }> }> {
  const evidenceRefs: Array<{ table: string; id: string }> = [];

  const [projRes, workRes, recRes] = await Promise.all([
    userClient
      .from("planner_projects")
      .select("id, name, status, total_budget, total_spent, total_received")
      .eq("org_id", orgId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(5),
    userClient
      .from("planner_work_items")
      .select("id, project_id, name, progress_pct, attachments, planner_projects!inner(org_id, deleted_at)")
      .eq("planner_projects.org_id", orgId)
      .is("planner_projects.deleted_at", null)
      .limit(25),
    userClient
      .from("planner_receivables")
      .select("id, debtor_name, amount, paid_amount, due_date, status")
      .eq("org_id", orgId)
      .neq("status", "paid")
      .order("due_date", { ascending: true })
      .limit(10),
  ]);

  const projects = Array.isArray(projRes.data) ? projRes.data : [];
  for (const p of projects.slice(0, 3)) {
    if (p?.id) evidenceRefs.push({ table: "planner_projects", id: String(p.id) });
  }

  const workItems = Array.isArray(workRes.data) ? workRes.data : [];
  const missingAttachmentItems = workItems.filter(
    (w) => Number(w?.progress_pct ?? 0) > 0 && (!Array.isArray(w?.attachments) || w.attachments.length === 0),
  );

  const receivables = Array.isArray(recRes.data) ? recRes.data : [];
  const todayIso = new Date().toISOString().slice(0, 10);
  const overdueReceivables = receivables.filter(
    (r) => typeof r?.due_date === "string" && r.due_date < todayIso,
  );

  return {
    summary: {
      projects_sample: projects.map((p) => ({
        id: p.id,
        name: p.name,
        status: p.status,
        budget: p.total_budget,
        spent: p.total_spent,
        received: p.total_received,
      })),
      work_items_missing_attachments_count: missingAttachmentItems.length,
      overdue_receivables_sample_count: overdueReceivables.length,
      overdue_receivables_top: overdueReceivables.slice(0, 3).map((r) => ({
        id: r.id,
        debtor: r.debtor_name,
        amount: r.amount,
        paid: r.paid_amount,
        due_date: r.due_date,
      })),
    },
    evidenceRefs,
  };
}

async function executeDbTool(
  userClient: SupabaseClient,
  orgId: string,
  toolName: string,
  args: Record<string, unknown>,
  fallbackText: string,
): Promise<LoopExecutorResult> {
  if (toolName === "find_project") {
    const query = String(args.query || fallbackText || "").trim();
    const q = userClient
      .from("planner_projects")
      .select("id, name, status, total_budget, total_spent, total_received")
      .eq("org_id", orgId)
      .is("deleted_at", null)
      .limit(5);
    const { data } = query ? await q.ilike("name", `%${query.slice(0, 40)}%`) : await q;
    const rows = Array.isArray(data) && data.length > 0
      ? data
      : ((await userClient
          .from("planner_projects")
          .select("id, name, status, total_budget, total_spent, total_received")
          .eq("org_id", orgId)
          .is("deleted_at", null)
          .limit(5)).data ?? []);
    return {
      outcome: rows.length > 0 ? "success" : "not_found",
      evidenceRefs: rows.map((r) => ({ table: "planner_projects", id: String(r.id) })),
      tokens: 0,
      costIdr: 0,
      output: { projects: rows },
    };
  }

  if (toolName === "get_project_cash") {
    const projectId = String(args.project_id || "").trim();
    const { data } = projectId
      ? await userClient
          .from("planner_projects")
          .select("id, name, total_budget, total_spent, total_received")
          .eq("org_id", orgId)
          .eq("id", projectId)
          .maybeSingle()
      : await userClient
          .from("planner_projects")
          .select("id, name, total_budget, total_spent, total_received")
          .eq("org_id", orgId)
          .is("deleted_at", null)
          .limit(1)
          .maybeSingle();
    if (!data) {
      return { outcome: "not_found", evidenceRefs: [], tokens: 0, costIdr: 0, output: {} };
    }
    return {
      outcome: "success",
      evidenceRefs: [{ table: "planner_projects", id: String(data.id) }],
      tokens: 0,
      costIdr: 0,
      output: data as Record<string, unknown>,
    };
  }

  if (toolName === "find_party" || toolName === "get_party_debt") {
    const { data } = await userClient
      .from("planner_receivables")
      .select("id, debtor_name, amount, paid_amount, due_date, status")
      .eq("org_id", orgId)
      .limit(5);
    const rows = Array.isArray(data) ? data : [];
    return {
      outcome: rows.length > 0 ? "success" : "not_found",
      evidenceRefs: rows.map((r) => ({ table: "planner_receivables", id: String(r.id) })),
      tokens: 0,
      costIdr: 0,
      output: { receivables: rows },
    };
  }

  if (toolName === "get_finance_snapshot" || toolName === "get_advisor_brief") {
    const { data } = await userClient
      .from("planner_projects")
      .select("id, name, total_budget, total_spent, total_received")
      .eq("org_id", orgId)
      .is("deleted_at", null)
      .limit(10);
    const rows = Array.isArray(data) ? data : [];
    return {
      outcome: "success",
      evidenceRefs: rows.slice(0, 5).map((r) => ({ table: "planner_projects", id: String(r.id) })),
      tokens: 0,
      costIdr: 0,
      output: { projects_count: rows.length, projects: rows },
    };
  }

  return {
    outcome: toolName.startsWith("prepare_") ? "prepared" : "success",
    evidenceRefs: [],
    tokens: 0,
    costIdr: 0,
    output: { prepared_only: true, args },
  };
}

serve(async (req) => {
  const corsResponse = handleCorsPreflightRequest(req);
  if (corsResponse) return corsResponse;
  const CORS = getCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...CORS, "Content-Type": "application/json" },
    });

  if (req.method !== "POST") {
    return json({ code: "metode_salah", message_id: "metode_salah", fix_hint: "Pakai POST.", valid_options: [] }, 405);
  }

  let orgId = "";
  let userId = "";

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return json({ code: "tanpa_sesi", message_id: "tanpa_sesi", fix_hint: "Masuk dulu.", valid_options: [] }, 401);
    }
    const body = await req.json();
    const screened = screenFlowBody(body);
    if (!screened.ok) return json(screened.error, 400);
    const text = String(body.text || "").trim();
    if (!text) {
      return json({ code: "input_kosong", message_id: "input_kosong", fix_hint: "Isi permintaan.", valid_options: [] }, 400);
    }

    const mode: "dry_run" | "execute" = body.mode === "dry_run" ? "dry_run" : "execute";
    const attachments = sanitizeAttachments(body.attachments);
    const modelOverride = typeof body.model_override === "string" ? body.model_override.trim() : "";
    const rawSessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const requestedSessionId = uuidRegex.test(rawSessionId) ? rawSessionId : null;
    const rawScopeType = typeof body.scope_type === "string" ? body.scope_type.trim() : "global";
    const scopeType = ["global", "proyek", "domain", "rencana", "langkah", "temuan"].includes(rawScopeType)
      ? rawScopeType
      : "global";
    const scopeId = typeof body.scope_id === "string" ? body.scope_id.trim().slice(0, 120) : null;
    const scopeLabel = typeof body.scope_label === "string" ? body.scope_label.trim().slice(0, 120) : null;
    const rollingSummary = typeof body.rolling_summary === "string" ? body.rolling_summary.trim().slice(0, 1500) : "";

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData?.user) {
      return json({ code: "sesi_tidak_sah", message_id: "sesi_tidak_sah", fix_hint: "Masuk ulang.", valid_options: [] }, 401);
    }
    userId = String(authData.user.id);

    const rateLimit = checkRateLimit(userId);
    if (!rateLimit.ok) {
      return json({
        code: "rate_limit_terlampaui",
        message_id: "rate_limit_terlampaui",
        fix_hint: `Terlalu banyak permintaan. Coba lagi dalam ${Math.ceil(rateLimit.retryAfter / 1000)} detik.`,
        valid_options: [],
      }, 429);
    }

    const { data: members, error: memberErr } = await userClient
      .from("planner_org_members")
      .select("org_id, role")
      .eq("user_id", authData.user.id)
      .eq("status", "active");
    if (memberErr) {
      return json({ code: "keanggotaan_gagal", message_id: "keanggotaan_gagal", fix_hint: "Coba lagi.", valid_options: [] }, 500);
    }
    if (!members || members.length !== 1) {
      return json({
        code: "pilih_organisasi_di_aplikasi",
        message_id: "pilih_organisasi_di_aplikasi",
        fix_hint: "Ikatan organisasi di server belum ada.",
        valid_options: [],
      }, 409);
    }
    orgId = String(members[0].org_id);
    const memberRole = (members[0].role === "owner" || members[0].role === "manager" ? members[0].role : "worker") as OrgRole;

    const [{ data: org }, { data: settings }, { data: modelConfig }] = await Promise.all([
      userClient.from("planner_organizations").select("plan_type, timezone").eq("id", orgId).maybeSingle(),
      userClient.from("planner_agent_settings").select("kill_switch, autonomy, paused_agents").eq("org_id", orgId).maybeSingle(),
      userClient
        .from("planner_agent_model_configs")
        .select("primary_model, fallback_models, vision_model, max_retries, temperature")
        .eq("org_id", orgId)
        .maybeSingle(),
    ]);

    const rawFailures = Number(body.failures || 0);
    const failures = Number.isFinite(rawFailures) ? Math.max(0, Math.min(10, Math.trunc(rawFailures))) : 0;

    const v_tz = String(org?.timezone || "Asia/Jakarta");
    const v_date = formatOrgDate(v_tz);
    const { data: usage } = await userClient
      .from("planner_agent_usage")
      .select("runs, tokens")
      .eq("org_id", orgId)
      .eq("usage_date", v_date)
      .maybeSingle();

    const route = await monitorAsync(
      () => Promise.resolve(routeTiered({ text, failures, risk: "prepare" })),
      { operation: "route_request", org_id: orgId, user_id: userId, metadata: { input: text, failures } },
    );
    const agentSpec = specForSop(route.sopId);
    const sopDef = route.sopId ? (SOP_CATALOG.find((s) => s.id === route.sopId) ?? null) : null;
    const requestedToolRaw = typeof body.tool_name === "string" ? body.tool_name.trim() : "";
    const defaultTool = sopDef?.steps?.[0]?.tools?.[0] ?? "find_project";
    const requestedTool = requestedToolRaw && TOOLS.some((t) => t.name === requestedToolRaw)
      ? requestedToolRaw
      : defaultTool;
    const resolved = resolveToolRiskAndAmount(route.sopId, requestedTool, body as Record<string, unknown>);
    const amountValue = resolved.amount ?? 0;
    const amountBand: "small" | "medium" | "large" = amountValue <= 1_000_000
      ? "small"
      : amountValue <= 10_000_000
        ? "medium"
        : "large";
    const isLockedRequest =
      resolved.risk === "critical" ||
      isNeverAutonomousAction(route.sopId) ||
      isNeverAutonomousAction(sopDef?.intent) ||
      isNeverAutonomousAction(resolved.actionKey);
    const policyIntentKeys = Array.from(
      new Set([route.sopId, sopDef?.intent].map((v) => canonicalizeActionKey(v)).filter(Boolean)),
    );
    const { data: policies } = policyIntentKeys.length > 0
      ? await userClient
          .from("planner_autonomy_policies")
          .select("intent, current_level, kill_switch_enabled, daily_cap_rupiah")
          .eq("org_id", orgId)
          .eq("amount_band", amountBand)
          .in("intent", policyIntentKeys)
      : { data: [] };
    const policyRows = Array.isArray(policies) ? policies : [];
    const policy = policyRows.length > 0
      ? policyRows.reduce((acc, row) => {
          const curLevel = (row.current_level || "L1") as Autonomy;
          const accLevel = (acc.current_level || "L1") as Autonomy;
          const lowestLevel = (AUTONOMY_RANK[curLevel] ?? 1) < (AUTONOMY_RANK[accLevel] ?? 1) ? curLevel : accLevel;
          const rowCap = row.daily_cap_rupiah != null ? Number(row.daily_cap_rupiah) : null;
          const accCap = acc.daily_cap_rupiah != null ? Number(acc.daily_cap_rupiah) : null;
          const minCap = rowCap != null && accCap != null ? Math.min(rowCap, accCap) : (rowCap ?? accCap);
          return {
            intent: acc.intent,
            current_level: lowestLevel,
            kill_switch_enabled: Boolean(acc.kill_switch_enabled) || Boolean(row.kill_switch_enabled),
            daily_cap_rupiah: minCap,
          };
        })
      : null;

    const orgAutonomy = (settings?.autonomy || "L1") as Autonomy;
    const policyLevel = (policy?.current_level || orgAutonomy) as Autonomy;
    const rawAutonomy: Autonomy =
      (AUTONOMY_RANK[policyLevel] ?? 1) < (AUTONOMY_RANK[orgAutonomy] ?? 1) ? policyLevel : orgAutonomy;
    const autonomy: Autonomy =
      (amountBand === "large" || isLockedRequest) && (AUTONOMY_RANK[rawAutonomy] ?? 1) > 1
        ? "L1"
        : rawAutonomy;
    const effectiveKillSwitch = Boolean(settings?.kill_switch) || Boolean(policy?.kill_switch_enabled);

    const srKeyEarly = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const logEarlyRejection = async (code: string, note: string) => {
      if (!srKeyEarly) return;
      await logAuditEventServer(createClient(supabaseUrl, srKeyEarly), {
        orgId,
        aktor: "ai",
        aktorId: agentSpec.id,
        aksi: "ai.chat_rejected",
        entitas: "planner_agent_runs",
        entitasId: orgId,
        nilaiSesudah: { code, agent_id: agentSpec.id, requested_by_user: userId },
        sumber: "chat",
        hasil: "ditolak",
        catatan: note,
      });
    };

    const gate = await monitorAsync(
      () => Promise.resolve(admitRun({
        killSwitch: effectiveKillSwitch,
        planType: String(org?.plan_type || "free"),
        usedRuns: usage?.runs ?? 0,
        usedTokens: usage?.tokens ?? 0,
        iteration: 1,
        tokens: 0,
        costIdr: 0,
      })),
      { operation: "admit_run", org_id: orgId, user_id: userId, metadata: { plan_type: org?.plan_type, kill_switch: effectiveKillSwitch } },
    );
    if (!gate.ok) {
      await logEarlyRejection(String(gate.error?.code || "admit_rejected"), "Aksi AI ditolak gerbang masuk");
      return json(gate.error, 429);
    }

    const pausedAgents = Array.isArray((settings as Record<string, unknown> | null)?.paused_agents)
      ? ((settings as Record<string, unknown>).paused_agents as unknown[]).map((v) => String(v || "").trim().toLowerCase())
      : [];
    if (pausedAgents.includes(agentSpec.id)) {
      await logEarlyRejection("agen_dijeda", `Aksi AI ditolak karena agen ${agentSpec.name} dijeda`);
      return json(
        {
          code: "agen_dijeda",
          message_id: "agen_dijeda",
          agent_id: agentSpec.id,
          fix_hint: `Agen ${agentSpec.name} sedang dijeda oleh pemilik di Dashboard Kantor AI. Aktifkan kembali untuk menjalankan SOP ini.`,
          valid_options: ["Lanjutkan di Chat", "Aktifkan Agen di Monitor"],
        },
        423,
      );
    }

    const { data: profileRow } = await userClient
      .from("planner_company_profiles")
      .select("version, document")
      .eq("org_id", orgId)
      .maybeSingle();

    if (sopDef) {
      const prereq = checkProfilePrerequisites(
        sopDef,
        (profileRow?.document as CompanyProfile | undefined) ?? null,
      );
      if (!prereq.ok) {
        await logEarlyRejection("prasyarat_profil", `Aksi AI tertahan prasyarat profil (${agentSpec.id})`);
        return json({
          ...prereq.error,
          next_question: prereq.nextQuestion,
          missing_keys: prereq.missingKeys,
          profile_version: profileRow?.version ?? 0,
        }, 422);
      }
    }

    const dailyCapRupiah = policy?.daily_cap_rupiah != null ? Number(policy.daily_cap_rupiah) : null;
    const approvalLimitRupiah = dailyCapRupiah != null ? Math.min(dailyCapRupiah, 1_000_000) : 0;
    const { data: todayActions } = await userClient
      .from("planner_agent_actions")
      .select("impact")
      .eq("org_id", orgId)
      .in("status", ["approved", "executed"])
      .gte("created_at", `${v_date}T00:00:00Z`);
    const dailyUsedRupiah = Array.isArray(todayActions)
      ? todayActions.reduce((sum, row) => {
          const imp = (row?.impact ?? {}) as Record<string, unknown>;
          const amt = Number(imp.amount ?? imp.total ?? imp.nominal ?? 0);
          return Number.isFinite(amt) && amt > 0 ? sum + amt : sum;
        }, 0)
      : 0;

    const orgCtx = await buildCompactOrgContext(userClient, orgId);
    if (scopeType !== "global" || scopeId || scopeLabel || rollingSummary) {
      orgCtx.summary = {
        ...orgCtx.summary,
        chat_scope: { type: scopeType, id: scopeId, label: scopeLabel },
        ...(rollingSummary ? { rolling_summary: rollingSummary } : {}),
      };
    }
    const allowedTools = toolsFor(agentSpec.id as Specialist, memberRole);

    const configuredChain = Array.isArray(modelConfig?.fallback_models) && modelConfig.fallback_models.length > 0
      ? modelConfig.fallback_models.map((m: unknown) => String(m)).filter(Boolean)
      : [...DEFAULT_MODEL_FALLBACK_CHAIN];
    const primaryModel = typeof modelConfig?.primary_model === "string" && modelConfig.primary_model.trim()
      ? modelConfig.primary_model.trim()
      : configuredChain[0];
    const modelChain = modelOverride
      ? [modelOverride, ...configuredChain.filter((m) => m !== modelOverride)]
      : [primaryModel, ...configuredChain.filter((m) => m !== primaryModel)];

    const startedAt = Date.now();
    const proxyUrl = `${supabaseUrl}/functions/v1/planner-ai-proxy`;

    const llmCaller = async (llmReq: LlmCallRequest): Promise<LlmCallResult> => {
      const callStart = Date.now();
      const userParts: Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }> = [
        { type: "text", text: llmReq.repairMessage ? `${llmReq.userPrompt}\n\n${llmReq.repairMessage}` : llmReq.userPrompt },
      ];
      if (attachments.length > 0) {
        for (const att of attachments) {
          userParts.push({ type: "image_url", image_url: { url: att.url } });
        }
      }
      const proxyCtrl = new AbortController();
      const proxyTimer = setTimeout(() => proxyCtrl.abort(), 20_000);
      try {
        const res = await fetch(proxyUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: authHeader,
            apikey: supabaseAnonKey,
          },
          signal: proxyCtrl.signal,
          body: JSON.stringify({
            action: "chat",
            provider: "openrouter",
            org_id: orgId,
            model: llmReq.model,
            systemPrompt: llmReq.systemPrompt,
            messages: [
              {
                role: "user",
                content: attachments.length > 0 ? userParts : userParts[0].text,
              },
            ],
            temperature: llmReq.temperature,
            maxTokens: llmReq.maxTokens,
            json: llmReq.useStructuredOutputs,
          }),
        });
        const latencyMs = Math.max(0, Date.now() - callStart);
        const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) {
          const errMsg = String(payload.error || res.statusText || "Proxy error");
          const code = res.status === 404 && /not configured/i.test(errMsg)
            ? "kunci_openrouter_belum_diatur"
            : `http_${res.status}`;
          return {
            ok: false,
            httpStatus: Number(payload.upstream_status || res.status),
            code,
            error: errMsg,
            latencyMs,
          };
        }
        const usageObj = (payload.usage ?? {}) as Record<string, unknown>;
        return {
          ok: true,
          text: String(payload.text ?? ""),
          model: String(payload.model || llmReq.model),
          promptTokens: Math.max(0, Number(usageObj.prompt_tokens ?? 0) || 0),
          completionTokens: Math.max(0, Number(usageObj.completion_tokens ?? 0) || 0),
          costUsd: Math.max(0, Number(usageObj.cost_usd ?? 0) || 0),
          latencyMs: Math.max(0, Number(payload.latency_ms ?? latencyMs) || latencyMs),
        };
      } catch (err) {
        return {
          ok: false,
          httpStatus: 504,
          code: "proxy_timeout",
          error: err instanceof Error ? err.message : "Gagal menghubungi planner-ai-proxy",
          latencyMs: Math.max(0, Date.now() - callStart),
        };
      } finally {
        clearTimeout(proxyTimer);
      }
    };

    const recentHistory = Array.isArray(body.recent_history)
      ? (body.recent_history as unknown[])
          .slice(-10)
          .map((m) => {
            const rec = (m ?? {}) as Record<string, unknown>;
            const role = rec.role === "assistant" ? "assistant" : "user";
            const content = String(rec.content ?? "").slice(0, 500);
            return content ? { role: role as "user" | "assistant", content } : null;
          })
          .filter((m): m is { role: "user" | "assistant"; content: string } => m !== null)
      : [];

    const aiLessons = Array.isArray(body.ai_lessons)
      ? (body.ai_lessons as unknown[])
          .slice(0, 8)
          .map((l) => {
            const rec = (l ?? {}) as Record<string, unknown>;
            const rule = String(rec.rule ?? "").trim().slice(0, 280);
            if (!rule) return null;
            return {
              kind: String(rec.kind ?? "koreksi").slice(0, 24),
              topic: String(rec.topic ?? "").slice(0, 120),
              rule,
            };
          })
          .filter((l): l is { kind: string; topic: string; rule: string } => l !== null)
      : [];

    const llmOutcome = await executeWithFallbackAndRepair(
      {
        sopId: route.sopId,
        agentId: agentSpec.id,
        tier: route.tier,
        userText: text,
        contextSummary: {
          ...orgCtx.summary,
          ...(recentHistory.length > 0 ? { recent_history: recentHistory } : {}),
          ...(aiLessons.length > 0 ? { ai_lessons: aiLessons } : {}),
        },
        allowedTools,
        modelChain,
        visionModel: String(modelConfig?.vision_model || DEFAULT_VISION_MODEL),
        hasAttachments: attachments.length > 0,
        maxRepairRetries: Number(modelConfig?.max_retries ?? 1),
        temperature: Number(modelConfig?.temperature ?? 0.1),
        killSwitch: effectiveKillSwitch,
        planType: String(org?.plan_type || "free"),
        usedRuns: usage?.runs ?? 0,
        usedTokens: usage?.tokens ?? 0,
      },
      llmCaller,
    );

    const actualPromptTokens = llmOutcome.promptTokens;
    const actualCompletionTokens = llmOutcome.completionTokens;
    const actualTotalTokens = actualPromptTokens + actualCompletionTokens;
    const actualCostUsd = llmOutcome.costUsd;
    const modelUsed = llmOutcome.ok ? llmOutcome.modelUsed : (llmOutcome.attemptedModels[0] || primaryModel);

    // Catat kuota dengan token NYATA (bukan hard-coded 32)
    const quotaTokens = Math.min(4000, Math.max(0, actualTotalTokens));
    const quotaResult = await userClient.rpc("planner_agent_consume_quota", { p_org_id: orgId, p_tokens: quotaTokens });
    if (quotaResult.error || quotaResult.data?.ok === false) {
      const code = quotaResult.data?.code || "kuota_gagal";
      await logEarlyRejection(String(code), `Aksi AI ditolak batas kuota (${code})`);
      return json({ code, message_id: code, fix_hint: "Coba lagi besok atau minta pemilik menaikkan paket.", valid_options: [] }, 429);
    }

    // Jalankan runSopLoop nyata bila ada SOP cocok & butuh eksekusi alat DB
    let loopResult: Awaited<ReturnType<typeof runSopLoop>> | null = null;
    if (sopDef) {
      const llmTool = llmOutcome.ok ? llmOutcome.turn.toolName : null;
      const llmArgs = llmOutcome.ok ? llmOutcome.turn.toolArgs : {};
      loopResult = await runSopLoop({
        runId: crypto.randomUUID(),
        sop: sopDef,
        role: memberRole,
        autonomy,
        killSwitch: effectiveKillSwitch,
        planType: String(org?.plan_type || "free"),
        usedRuns: usage?.runs ?? 0,
        usedTokens: (usage?.tokens ?? 0) + actualTotalTokens,
        approvalLimitRupiah,
        dailyCapRupiah,
        dailyUsedRupiah,
        tier: route.tier,
        profile: (profileRow?.document as CompanyProfile | undefined) ?? null,
        enforceProfile: false,
        stepArgs: llmTool ? { [llmTool]: llmArgs } : undefined,
        now: Date.now(),
        executor: async (toolName, args) => {
          if (mode === "dry_run" && !toolName.startsWith("find_") && !toolName.startsWith("get_")) {
            return {
              outcome: "prepared",
              evidenceRefs: orgCtx.evidenceRefs,
              tokens: 0,
              costIdr: 0,
              output: { dry_run: true, tool: toolName, args },
            };
          }
          return await executeDbTool(userClient, orgId, toolName, args, text);
        },
      });
    }

    const chosenTool = (llmOutcome.ok && llmOutcome.turn.toolName) || requestedTool;
    const finalArgs = llmOutcome.ok ? llmOutcome.turn.toolArgs : {};
    const postResolved = resolveToolRiskAndAmount(route.sopId, chosenTool, {
      ...(body as Record<string, unknown>),
      ...finalArgs,
    });
    const effectiveAmount = postResolved.amount ?? resolved.amount;
    const effectiveRisk = postResolved.risk === "critical" || resolved.risk === "critical"
      ? "critical"
      : postResolved.risk;
    const effectiveActionKey = isNeverAutonomousAction(postResolved.actionKey)
      ? postResolved.actionKey
      : resolved.actionKey;
    const postLocked =
      effectiveRisk === "critical" ||
      isLockedRequest ||
      isNeverAutonomousAction(chosenTool) ||
      isNeverAutonomousAction(effectiveActionKey) ||
      (effectiveAmount != null && effectiveAmount > 10_000_000);
    const effectiveAutonomy: Autonomy =
      postLocked && (AUTONOMY_RANK[autonomy] ?? 1) > 1 ? "L1" : autonomy;

    const status = decideActionStatus(
      effectiveAutonomy,
      effectiveRisk,
      effectiveAmount,
      approvalLimitRupiah,
      false,
      { actionKey: effectiveActionKey, dailyCapRupiah, dailyUsedRupiah },
    );

    const mergedEvidence = [
      ...orgCtx.evidenceRefs,
      ...(loopResult?.trace?.flatMap((t) => t.evidenceRefs) ?? []),
    ];
    if (llmOutcome.ok) {
      for (const ref of llmOutcome.turn.evidenceRefs) {
        const [tbl, id] = ref.split(":");
        mergedEvidence.push({ table: tbl || "context", id: id || ref });
      }
    }

    const isAuthKeyRejected =
      !llmOutcome.ok &&
      (llmOutcome.code === "http_401" ||
        llmOutcome.code === "http_403" ||
        /401|missing authentication|invalid api key|unauthorized/i.test(llmOutcome.error || ""));

    const explanation = llmOutcome.ok
      ? (llmOutcome.turn.needsClarification && llmOutcome.turn.question
          ? llmOutcome.turn.question
          : llmOutcome.turn.answer || llmOutcome.turn.thought || explainAction({ sopId: route.sopId || "umum", sopStep: "analisis", policyKey: null }))
      : llmOutcome.code === "kunci_openrouter_belum_diatur"
        ? "Kunci OpenRouter belum diatur di Pengaturan Kantor AI. Jalur deterministik DB berjalan dengan bukti riil, tetapi penalaran LLM menunggu kunci OpenRouter pemilik."
        : isAuthKeyRejected
          ? "Kunci API OpenRouter ditolak (401). Kemungkinan kunci yang tersimpan terpotong, salah format, atau terisi otomatis oleh browser. Buka tab Model & AI, masukkan ulang kunci OpenRouter utuh (diawali sk-or-v1-...), lalu klik Tes Koneksi."
          : `Eksekusi fallback: ${llmOutcome.error}`;

    let runId: string | null = null;
    if (mode === "execute") {
      const { data: runRow, error: runErr } = await userClient
        .from("planner_agent_runs")
        .insert({
          org_id: orgId,
          user_id: userId,
          sop_id: route.sopId || "chat_umum",
          tier: route.tier,
          autonomy: effectiveAutonomy,
          status: loopResult?.ok === false ? "failed" : status === "draft" ? "awaiting_approval" : "done",
        })
        .select("id")
        .single();
      if (runErr) {
        monitorError(runErr, { org_id: orgId, user_id: userId, message: "run_gagal_simpan" });
      } else {
        runId = runRow?.id ?? null;
      }

      if (runId) {
        const policyKey = policy ? `autonomy:${policy.intent}:${policy.current_level}` : null;
        const { data: actionRow } = await userClient
          .from("planner_agent_actions")
          .insert({
            run_id: runId,
            org_id: orgId,
            tool_name: chosenTool,
            status,
            impact: {
              text,
              mode,
              confidence: route.confidence,
              sop_id: route.sopId,
              agent_id: agentSpec.id,
              model_used: modelUsed,
              degraded: llmOutcome.degraded,
              prompt_tokens: actualPromptTokens,
              completion_tokens: actualCompletionTokens,
              cost_usd: actualCostUsd,
              retry_count: llmOutcome.retryCount,
              validation_ok: llmOutcome.validationOk,
              action_key: effectiveActionKey,
              amount: effectiveAmount ?? 0,
            },
            sop_step: loopResult?.trace?.[0]?.stepId || "llm_step",
            policy_key: policyKey,
          })
          .select("id")
          .maybeSingle();

        if (status === "draft") {
          await userClient.from("planner_agent_inbox").insert({
            org_id: orgId,
            action_id: actionRow?.id ?? null,
            agent_id: agentSpec.id,
            title: `Butuh persetujuan: ${route.sopId || chosenTool}`,
            reason: explanation.slice(0, 500),
            priority_score: route.escalate ? 85 : 60,
            impact_rupiah: effectiveAmount ?? 0,
            evidence_refs: mergedEvidence.length > 0 ? mergedEvidence : [{ table: "planner_agent_runs", id: runId }],
            status: "pending",
          });
        }
      }
    }

    // Resolusi atau pembuatan sesi chat + persistensi pesan untuk dry_run DAN execute
    // (dry_run tetap 0 mutasi pada tabel runs/actions/inbox/bisnis).
    let activeSessionId = requestedSessionId;
    if (activeSessionId) {
      const { data: existingSess } = await userClient
        .from("planner_agent_chat_sessions")
        .select("id")
        .eq("id", activeSessionId)
        .eq("org_id", orgId)
        .maybeSingle();
      if (!existingSess?.id) activeSessionId = null;
    }
    if (!activeSessionId) {
      const { data: latestSess } = await userClient
        .from("planner_agent_chat_sessions")
        .select("id")
        .eq("org_id", orgId)
        .eq("archived", false)
        .eq("scope_type", scopeType)
        .order("pinned", { ascending: false })
        .order("last_message_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestSess?.id) {
        activeSessionId = String(latestSess.id);
      } else {
        const autoTitle = scopeLabel
          ? `${scopeLabel}`
          : text.replace(/\s+/g, " ").trim().slice(0, 48) || "Sesi Utama";
        const { data: createdSess } = await userClient
          .from("planner_agent_chat_sessions")
          .insert({
            org_id: orgId,
            user_id: userId,
            title: autoTitle,
            scope_type: scopeType,
            scope_id: scopeId,
            scope_label: scopeLabel || "Semua Domain",
          })
          .select("id")
          .maybeSingle();
        activeSessionId = createdSess?.id ? String(createdSess.id) : null;
      }
    }

    const finishedMs = Math.max(Date.now(), startedAt + 1);
    const chatLatencyMs = Math.max(0, finishedMs - startedAt);
    const { error: chatPersistErr } = await userClient.from("planner_agent_chat_messages").insert([
      {
        org_id: orgId,
        user_id: userId,
        run_id: runId,
        session_id: activeSessionId,
        mode,
        role: "user",
        agent_id: "manager",
        content: text,
        attachments,
        evidence_refs: [],
        created_at: new Date(startedAt).toISOString(),
      },
      {
        org_id: orgId,
        user_id: userId,
        run_id: runId,
        session_id: activeSessionId,
        mode,
        role: "assistant",
        agent_id: agentSpec.id,
        content: explanation,
        attachments: [],
        tool_trace: loopResult?.trace ?? [],
        evidence_refs: mergedEvidence,
        model_used: modelUsed,
        degraded: llmOutcome.degraded,
        prompt_tokens: actualPromptTokens,
        completion_tokens: actualCompletionTokens,
        cost_usd: actualCostUsd,
        latency_ms: chatLatencyMs,
        created_at: new Date(finishedMs).toISOString(),
      },
    ]);
    if (chatPersistErr) {
      monitorError(chatPersistErr, { org_id: orgId, user_id: userId, message: "chat_messages_persist_gagal" });
    } else if (activeSessionId) {
      await userClient
        .from("planner_agent_chat_sessions")
        .update({ last_message_at: new Date(finishedMs).toISOString(), updated_at: new Date(finishedMs).toISOString() })
        .eq("id", activeSessionId)
        .eq("org_id", orgId);
    }

    const latencyMs = Math.max(0, Date.now() - startedAt);
    const { error: usageLogErr } = await userClient.rpc("planner_agent_log_usage", {
      p_tenant_id: orgId,
      p_user_id: userId,
      p_session_id: runId ?? activeSessionId ?? crypto.randomUUID(),
      p_provider: llmOutcome.ok ? "openrouter" : "agent-kernel",
      p_model: modelUsed,
      p_success: llmOutcome.ok || Boolean(loopResult?.ok),
      p_response_time_ms: latencyMs,
      p_confidence: route.confidence,
      p_prompt_tokens: actualPromptTokens,
      p_completion_tokens: actualCompletionTokens,
      p_cost_usd: actualCostUsd,
      p_error_message: llmOutcome.ok ? null : llmOutcome.code,
    });
    if (usageLogErr) {
      monitorError(usageLogErr, { org_id: orgId, user_id: userId, message: "usage_log_gagal" });
    }

    logAgentEvent(orgId, userId, "run_completed", {
      run_id: runId,
      mode,
      sop_id: route.sopId,
      agent_id: agentSpec.id,
      model_used: modelUsed,
      degraded: llmOutcome.degraded,
      prompt_tokens: actualPromptTokens,
      completion_tokens: actualCompletionTokens,
      cost_usd: actualCostUsd,
      retry_count: llmOutcome.retryCount,
      validation_ok: llmOutcome.validationOk,
      status,
      latency_ms: latencyMs,
    });

    await writeAudit(userClient, {
      orgId,
      userId,
      action: mode === "dry_run" ? "agent_dry_run" : "agent_run_executed",
      metadata: { run_id: runId, sop_id: route.sopId, agent_id: agentSpec.id, model_used: modelUsed, status },
    });

    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (serviceRoleKey) {
      const auditAdmin = createClient(supabaseUrl, serviceRoleKey);
      await logAuditEventServer(auditAdmin, {
        orgId,
        aktor: "ai",
        aktorId: agentSpec.id,
        aksi: mode === "dry_run" ? "ai.chat_dry_run" : "ai.chat_executed",
        entitas: "planner_agent_runs",
        entitasId: runId ?? activeSessionId ?? orgId,
        nilaiSesudah: {
          sop_id: route.sopId,
          agent_id: agentSpec.id,
          model_used: modelUsed,
          status,
          requested_by_user: userId,
        },
        sumber: "chat",
        sesiId: activeSessionId ?? runId,
        hasil: status === "blocked" ? "ditolak" : "berhasil",
        catatan: `Aksi AI (${agentSpec.id}): ${route.sopId || "chat"}`,
      });
    }

    return json({
      run_id: runId,
      session_id: activeSessionId,
      mode,
      sop_id: route.sopId,
      agent_id: agentSpec.id,
      tier: route.tier,
      model_used: modelUsed,
      degraded: llmOutcome.degraded,
      attempted_models: llmOutcome.attemptedModels,
      llm_status: llmOutcome.ok ? "ok" : llmOutcome.code,
      telemetry: {
        prompt_tokens: actualPromptTokens,
        completion_tokens: actualCompletionTokens,
        cost_usd: actualCostUsd,
        latency_ms: latencyMs,
        retry_count: llmOutcome.retryCount,
        validation_ok: llmOutcome.validationOk,
      },
      escalate: route.escalate,
      status,
      penjelasan: explanation,
      evidence_refs: mergedEvidence,
      tool_trace: loopResult?.trace ?? [],
    });
  } catch (error) {
    monitorError(error, {
      org_id: orgId || undefined,
      user_id: userId || undefined,
      message: "planner-agent-run gagal",
    });
    return json({ code: "agen_gagal", message_id: "agen_gagal", fix_hint: "Coba lagi.", valid_options: [] }, 500);
  }
});
