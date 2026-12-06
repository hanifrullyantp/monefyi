import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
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
import { TOOLS } from "../_shared/agent/registry.ts";
import { routeTiered } from "../_shared/agent/loop.ts";
import { checkProfilePrerequisites } from "../_shared/agent/profileBootstrap.ts";
import type { CompanyProfile } from "../_shared/agent/profileCore.ts";
import { SOP_CATALOG } from "../_shared/agent/sopData.ts";
import { screenFlowBody } from "../_shared/agent/flow.ts";
import { writeAudit } from "../_shared/audit.ts";
import { getCorsHeaders, handleCorsPreflightRequest } from "../_shared/cors.ts";
import { monitorEvent, monitorError, monitorAsync } from "../_shared/monitoring.ts";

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

// Bersihkan entri lama setiap 5 menit
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimitStore.entries()) {
    if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS * 2) {
      rateLimitStore.delete(key);
    }
  }
}, RATE_LIMIT_WINDOW_MS * 5);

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

    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData?.user) {
      return json({ code: "sesi_tidak_sah", message_id: "sesi_tidak_sah", fix_hint: "Masuk ulang.", valid_options: [] }, 401);
    }
    userId = String(authData.user.id);

    // Rate limit per user: maksimal 60 request per menit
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
    const { data: org } = await userClient
      .from("planner_organizations")
      .select("plan_type, timezone")
      .eq("id", orgId)
      .maybeSingle();
    const { data: settings } = await userClient
      .from("planner_agent_settings")
      .select("kill_switch, autonomy")
      .eq("org_id", orgId)
      .maybeSingle();
    const rawFailures = Number(body.failures || 0);
    const failures = Number.isFinite(rawFailures) ? Math.max(0, Math.min(10, Math.trunc(rawFailures))) : 0;

    // Ambil penggunaan kuota hari ini dari database untuk admitRun yang akurat
    const v_tz = String(org?.timezone || "Asia/Jakarta");
    const v_date = formatOrgDate(v_tz); // YYYY-MM-DD
    const { data: usage } = await userClient
      .from("planner_agent_usage")
      .select("runs, tokens")
      .eq("org_id", orgId)
      .eq("usage_date", v_date)
      .maybeSingle();

    const route = await monitorAsync(
      () => Promise.resolve(routeTiered({ text, failures, risk: "prepare" })),
      {
        operation: "route_request",
        org_id: orgId,
        user_id: userId,
        metadata: { input: text, failures },
      },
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
    logAgentEvent(orgId, userId, "route_request", {
      input: text,
      sop_id: route.sopId,
      agent_id: agentSpec.id,
      confidence: route.confidence,
      tier: route.tier,
      model_hint: route.modelHint,
      escalate: route.escalate,
      failures,
    });
    const gate = await monitorAsync(
      () => Promise.resolve(admitRun({
        killSwitch: effectiveKillSwitch,
        planType: String(org?.plan_type || "free"),
        usedRuns: usage?.runs ?? 0,
        usedTokens: usage?.tokens ?? 0,
        iteration: 1,
        tokens: 32,
        costIdr: 0,
      })),
      {
        operation: "admit_run",
        org_id: orgId,
        user_id: userId,
        metadata: { plan_type: org?.plan_type, kill_switch: effectiveKillSwitch },
      },
    );
    if (!gate.ok) {
      monitorEvent({
        level: "warn",
        message: "quota_rejected",
        org_id: orgId,
        user_id: userId,
        error_code: gate.error.code,
        metadata: { gate_error: gate.error.code },
      });
      return json(gate.error, 429);
    }
    if (!route.sopId) {
      monitorEvent({
        level: "warn",
        message: "sop_not_matched",
        org_id: orgId,
        user_id: userId,
        metadata: { input: text },
      });
      return json({
        code: "sop_belum_yakin",
        message_id: "sop_belum_yakin",
        fix_hint: "Perjelas permintaan. Model yang lebih besar dipakai bila aturan tidak yakin.",
        valid_options: [],
        tier: route.tier,
        escalate: route.escalate,
      }, 422);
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
        monitorEvent({
          level: "warn",
          message: "profile_incomplete",
          org_id: orgId,
          user_id: userId,
          error_code: prereq.error.code,
          metadata: { sop_id: route.sopId, missing_keys: prereq.missingKeys },
        });
        return json({
          ...prereq.error,
          next_question: prereq.nextQuestion,
          missing_keys: prereq.missingKeys,
          profile_version: profileRow?.version ?? 0,
        }, 422);
      }
    }
    const quotaResult = await userClient.rpc("planner_agent_consume_quota", { p_org_id: orgId, p_tokens: 32 });
    if (quotaResult.error || quotaResult.data?.ok === false) {
      const code = quotaResult.data?.code || "kuota_gagal";
      monitorEvent({
        level: "warn",
        message: "quota_consume_rejected",
        org_id: orgId,
        user_id: userId,
        error_code: code,
        metadata: { quota_code: code },
      });
      return json({ code, message_id: code, fix_hint: "Coba lagi besok atau minta pemilik menaikkan paket.", valid_options: [] }, 429);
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
    const status = decideActionStatus(
      autonomy,
      resolved.risk,
      resolved.amount,
      approvalLimitRupiah,
      false,
      {
        actionKey: resolved.actionKey,
        dailyCapRupiah,
        dailyUsedRupiah,
      },
    );
    const startedAt = Date.now();
    const { data: run, error: runErr } = await userClient.from("planner_agent_runs").insert({
      org_id: orgId,
      user_id: authData.user.id,
      sop_id: route.sopId,
      tier: route.tier,
      autonomy,
      status: "active",
    }).select("id").single();
    if (runErr || !run) {
      monitorError(runErr ?? new Error("run_insert_null"), {
        org_id: orgId,
        user_id: userId,
        message: "run_gagal_simpan",
      });
      return json({ code: "run_gagal_simpan", message_id: "run_gagal_simpan", fix_hint: "Coba lagi.", valid_options: [] }, 500);
    }
    const step = "cari_proyek";
    const policyKey = policy ? `autonomy:${policy.intent}:${policy.current_level}` : null;
    const explanation = explainAction({ sopId: route.sopId, sopStep: step, policyKey });
    const { data: actionRow, error: actionErr } = await userClient.from("planner_agent_actions").insert({
      run_id: run.id,
      org_id: orgId,
      tool_name: requestedTool,
      status,
      impact: {
        text,
        confidence: route.confidence,
        sop_id: route.sopId,
        agent_id: agentSpec.id,
        model_hint: route.modelHint,
        action_key: resolved.actionKey,
        intent: typeof body.intent === "string" ? body.intent : null,
        amount: resolved.amount ?? 0,
      },
      sop_step: step,
      policy_key: policyKey,
    }).select("id").maybeSingle();
    if (actionErr) {
      monitorError(actionErr, {
        org_id: orgId,
        user_id: userId,
        message: "action_gagal_simpan",
      });
    }
    if (status === "draft") {
      const { error: inboxErr } = await userClient.from("planner_agent_inbox").insert({
        org_id: orgId,
        action_id: actionRow?.id ?? null,
        agent_id: agentSpec.id,
        title: `Butuh persetujuan: ${route.sopId}`,
        reason: explanation,
        priority_score: route.escalate ? 85 : 60,
        impact_rupiah: resolved.amount ?? 0,
        evidence_refs: [{ table: "planner_agent_runs", id: run.id }],
        status: "pending",
      });
      if (inboxErr) {
        monitorError(inboxErr, {
          org_id: orgId,
          user_id: userId,
          message: "inbox_gagal_simpan",
        });
      }
    }
    const latencyMs = Date.now() - startedAt;
    const { error: usageLogErr } = await userClient.rpc("planner_agent_log_usage", {
      p_tenant_id: orgId,
      p_user_id: userId,
      p_session_id: run.id,
      p_provider: "agent-kernel",
      p_model: route.modelHint,
      p_success: true,
      p_response_time_ms: latencyMs,
      p_confidence: route.confidence,
      p_prompt_tokens: 20,
      p_completion_tokens: 12,
      p_cost_usd: 0,
    });
    if (usageLogErr) {
      monitorError(usageLogErr, {
        org_id: orgId,
        user_id: userId,
        message: "usage_log_gagal",
      });
    }
    logAgentEvent(orgId, userId, "run_started", {
      run_id: run.id,
      sop_id: route.sopId,
      agent_id: agentSpec.id,
      tier: route.tier,
      model_hint: route.modelHint,
      autonomy,
      status,
      latency_ms: latencyMs,
    });
    await writeAudit(userClient, {
      orgId,
      userId,
      action: "agent_run_started",
      metadata: { run_id: run.id, sop_id: route.sopId, agent_id: agentSpec.id, tier: route.tier, autonomy },
    });
    return json({
      run_id: run.id,
      sop_id: route.sopId,
      agent_id: agentSpec.id,
      tier: route.tier,
      model_hint: route.modelHint,
      escalate: route.escalate,
      status,
      penjelasan: explanation,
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
