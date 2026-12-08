import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  computeFindingsReconciliation,
  resolveDetectorImpactKind,
  runBusinessAudit,
  type AuditFindingDraft,
  type AuditOptions,
  type BusinessAuditSnapshot,
} from "../_shared/agent/businessAuditor.ts";
import { loadOrgBusinessSnapshot } from "../_shared/agent/businessSnapshotLoader.ts";
import {
  DEFAULT_MODEL_FALLBACK_CHAIN,
} from "../_shared/agent/llmEngine.ts";
import {
  applyStepDirectiveAndComputeDiff,
  buildAgentStepsPrompt,
  buildDomainClusterPrompt,
  buildPlanFromFindings,
  clusterFindingsDeterministic,
  PLAN_REQUEST_BUDGET,
  type OwnerAgentKey,
} from "../_shared/agent/planOrchestrator.ts";
import type { OrgRole } from "../_shared/agent/registry.ts";
import { getCorsHeaders, handleCorsPreflightRequest } from "../_shared/cors.ts";
import { monitorError, monitorEvent } from "../_shared/monitoring.ts";

const LLM_TIMEOUT_MS = 15_000;
const CONTINUE_STEP_WALLCLOCK_LIMIT_MS = 25_000;
const WATCHDOG_STALE_MS = 3 * 60_000;

function stripJsonBlock(raw: string): string {
  let s = String(raw || "").trim().replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const m = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (m?.[1]) s = m[1].trim();
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  return a >= 0 && b > a ? s.slice(a, b + 1) : s;
}

async function emitPlanEvent(
  client: SupabaseClient,
  orgId: string,
  planId: string,
  stage: string,
  message: string,
  level: "info" | "sukses" | "peringatan" | "galat" = "info",
  stepId: string | null = null,
  payload: Record<string, unknown> = {},
) {
  await client.from("planner_agent_plan_events").insert({
    org_id: orgId,
    plan_id: planId,
    step_id: stepId,
    stage,
    message,
    level,
    payload,
  });
}

async function callProxyJson(opts: {
  supabaseUrl: string;
  supabaseAnonKey: string;
  authHeader: string;
  modelChain: string[];
  systemPrompt: string;
  userPrompt: string;
}): Promise<
  | { ok: true; data: Record<string, unknown>; modelUsed: string; tokens: number; costUsd: number; requestsMade: number }
  | { ok: false; quotaExceeded: boolean; noKey: boolean; error: string; requestsMade: number }
> {
  const proxyUrl = `${opts.supabaseUrl}/functions/v1/planner-ai-proxy`;
  let requestsMade = 0;
  let quotaHits = 0;

  for (const model of opts.modelChain.slice(0, 2)) {
    requestsMade += 1;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort("timeout"), LLM_TIMEOUT_MS);
    try {
      const res = await fetch(proxyUrl, {
        method: "POST",
        signal: ctrl.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: opts.authHeader,
          apikey: opts.supabaseAnonKey,
        },
        body: JSON.stringify({
          action: "chat",
          provider: "openrouter",
          model,
          systemPrompt: opts.systemPrompt,
          messages: [{ role: "user", content: opts.userPrompt }],
          temperature: 0.1,
          maxTokens: 900,
          json: true,
        }),
      });
      clearTimeout(timer);
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        const msg = String(body.error || res.statusText || "");
        if (res.status === 404 && /not configured/i.test(msg)) {
          return { ok: false, quotaExceeded: false, noKey: true, error: msg, requestsMade };
        }
        const upstream = Number(body.upstream_status || res.status);
        if (upstream === 429 || upstream === 402 || res.status === 429 || res.status === 402) {
          quotaHits += 1;
          continue;
        }
        continue;
      }

      const rawText = String(body.text || "");
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(stripJsonBlock(rawText)) as Record<string, unknown>;
      } catch {
        // Satu kali auto-repair JSON bila gagal parse pertama
        if (requestsMade < 3) {
          requestsMade += 1;
          const repCtrl = new AbortController();
          const repTimer = setTimeout(() => repCtrl.abort("timeout"), 12_000);
          try {
            const repairRes = await fetch(proxyUrl, {
              method: "POST",
              signal: repCtrl.signal,
              headers: {
                "Content-Type": "application/json",
                Authorization: opts.authHeader,
                apikey: opts.supabaseAnonKey,
              },
              body: JSON.stringify({
                action: "chat",
                provider: "openrouter",
                model,
                systemPrompt: "Perbaiki teks berikut menjadi tepat 1 objek JSON valid tanpa markdown.",
                messages: [{ role: "user", content: rawText.slice(0, 1800) }],
                temperature: 0,
                maxTokens: 800,
                json: true,
              }),
            });
            if (repairRes.ok) {
              const repairBody = (await repairRes.json().catch(() => ({}))) as Record<string, unknown>;
              try {
                parsed = JSON.parse(stripJsonBlock(String(repairBody.text || ""))) as Record<string, unknown>;
              } catch {
                parsed = null;
              }
            }
          } finally {
            clearTimeout(repTimer);
          }
        }
      }

      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const usage = (body.usage ?? {}) as Record<string, unknown>;
        const totalTokens = Number(usage.total_tokens ?? 0) || (Number(usage.prompt_tokens ?? 0) + Number(usage.completion_tokens ?? 0));
        return {
          ok: true,
          data: parsed,
          modelUsed: String(body.model || model),
          tokens: Math.max(0, Math.round(totalTokens)),
          costUsd: Math.max(0, Number(usage.cost_usd ?? 0) || 0),
          requestsMade,
        };
      }
    } catch {
      clearTimeout(timer);
      continue;
    }
  }

  return {
    ok: false,
    quotaExceeded: quotaHits > 0 && quotaHits >= Math.min(3, opts.modelChain.length),
    noKey: false,
    error: quotaHits > 0 ? "Menunggu kuota OpenRouter (429/402)" : "Model gagal menghasilkan JSON valid",
    requestsMade,
  };
}

async function loadOrgAuditPolicyOptions(
  client: SupabaseClient,
  orgId: string,
): Promise<AuditOptions> {
  const { data } = await client
    .from("planner_org_audit_policies")
    .select("policy_key, policy_value")
    .eq("org_id", orgId);
  const opts: AuditOptions = {};
  const ignoredDetectors: string[] = [];
  for (const row of Array.isArray(data) ? data : []) {
    const key = String(row.policy_key || "");
    const val = (row.policy_value ?? {}) as Record<string, unknown>;
    if (key === "receipt_exempt_below_rp" && typeof val.amount === "number") {
      opts.receiptExemptBelowRp = val.amount;
    } else if (key.startsWith("ignore:") && val.active !== false) {
      ignoredDetectors.push(key.slice("ignore:".length));
    }
  }
  if (ignoredDetectors.length > 0) opts.ignoredDetectors = ignoredDetectors;
  return opts;
}

async function upsertAuditFindingsAndNotice(
  client: SupabaseClient,
  orgId: string,
  audit: ReturnType<typeof runBusinessAudit>,
  planId: string | null = null,
) {
  const nowIso = new Date().toISOString();

  // Baca seluruh temuan aktif & yang diabaikan dengan paginasi penuh (tanpa pemotongan 200/250)
  const existingRows: Array<{ id: string; dedupe_key: string; status: string }> = [];
  const ignoredKeys = new Set<string>();
  let page = 0;
  const pageSize = 500;
  while (page < 20) {
    const { data: chunk } = await client
      .from("planner_agent_findings")
      .select("id, dedupe_key, status")
      .eq("org_id", orgId)
      .neq("status", "selesai")
      .range(page * pageSize, (page + 1) * pageSize - 1);
    const list = Array.isArray(chunk) ? chunk : [];
    for (const r of list) {
      const dk = String(r.dedupe_key);
      const st = String(r.status);
      if (st === "diabaikan") {
        ignoredKeys.add(dk);
      } else {
        existingRows.push({
          id: String(r.id),
          dedupe_key: dk,
          status: st,
        });
      }
    }
    if (list.length < pageSize) break;
    page += 1;
  }

  const existingByKey = new Map<string, { id: string; status: string }>(
    existingRows.map((r) => [r.dedupe_key, { id: r.id, status: r.status }]),
  );

  const activeKeysNow = new Set(
    audit.findings.filter((f) => !ignoredKeys.has(f.dedupeKey)).map((f) => f.dedupeKey),
  );
  const toInsert: Record<string, unknown>[] = [];
  const toUpdateRows: Record<string, unknown>[] = [];

  for (const f of audit.findings) {
    if (ignoredKeys.has(f.dedupeKey)) continue;
    const prev = existingByKey.get(f.dedupeKey);
    const impactKind = f.impactKind ?? resolveDetectorImpactKind(f.detector);
    const baseFields = {
      domain: f.domain,
      detector: f.detector,
      severity: f.severity,
      title: f.title,
      description: f.description,
      rupiah_impact: f.rupiahImpact,
      impact_kind: impactKind,
      entity_type: f.entityType,
      entity_id: f.entityId,
      entity_display_name: f.entityDisplayName ?? f.entityId,
      event_date: f.eventDate ?? null,
      age_days: Math.max(0, Math.round(f.ageDays || 0)),
      reason_flagged: f.reasonFlagged ?? f.description,
      suggested_fix: f.suggestedFix ?? "",
      app_route: f.appRoute ?? "/app?tab=home",
      priority_tier: f.priorityTier ?? "penting",
      evidence_refs: f.evidenceRefs,
      metadata: f.metadata ?? {},
      root_cause_key: f.rootCauseKey,
      ...(planId ? { plan_id: planId } : {}),
    };

    if (prev) {
      toUpdateRows.push({
        id: prev.id,
        org_id: orgId,
        dedupe_key: f.dedupeKey,
        ...baseFields,
        last_seen_at: nowIso,
        updated_at: nowIso,
        ...(planId ? { status: "dalam_rencana", plan_id: planId } : {}),
      });
    } else {
      toInsert.push({
        org_id: orgId,
        dedupe_key: f.dedupeKey,
        status: planId ? "dalam_rencana" : "baru",
        first_seen_at: nowIso,
        last_seen_at: nowIso,
        ...baseFields,
      });
    }
  }

  for (const c of audit.candidateDetectors) {
    const key = `kandidat:${c.detectorCode}`;
    if (!existingByKey.has(key)) {
      toInsert.push({
        org_id: orgId,
        domain: "kandidat_detektor",
        detector: c.detectorCode,
        severity: "info",
        title: c.title,
        description: `${c.rationale} (Terdampak: ${c.affectedCount}/${c.sampleRows} baris, ${c.nullRatioPct}% null — usulan tinjauan saja).`,
        rupiah_impact: 0,
        impact_kind: "non_nominal",
        entity_type: c.tableName,
        entity_id: c.columnName,
        entity_display_name: `${c.tableName}.${c.columnName}`,
        age_days: 0,
        reason_flagged: c.rationale,
        suggested_fix: "Tinjau pada tab Developer Admin / Rencana.",
        app_route: "/app?tab=home&view=rencana",
        priority_tier: "catatan",
        evidence_refs: c.evidenceRefs,
        metadata: { reviewOnly: true, nullRatioPct: c.nullRatioPct, sampleRows: c.sampleRows },
        dedupe_key: key,
        status: "ditriase",
        root_cause_key: "pengamat_terbuka",
        first_seen_at: nowIso,
        last_seen_at: nowIso,
        ...(planId ? { plan_id: planId } : {}),
      });
    }
  }

  const chunkSize = 120;
  for (let i = 0; i < toUpdateRows.length; i += chunkSize) {
    const slice = toUpdateRows.slice(i, i + chunkSize);
    const { error: upsertErr } = await client
      .from("planner_agent_findings")
      .upsert(slice, { onConflict: "id" });
    if (upsertErr) {
      throw new Error(`Gagal memperbarui planner_agent_findings: ${upsertErr.message}`);
    }
  }

  for (let i = 0; i < toInsert.length; i += chunkSize) {
    const slice = toInsert.slice(i, i + chunkSize);
    const { error: insertErr } = await client.from("planner_agent_findings").insert(slice);
    if (insertErr) {
      throw new Error(`Gagal menyisipkan planner_agent_findings: ${insertErr.message}`);
    }
  }

  // Tutup temuan operasional lama yang tidak muncul lagi pada scan ini secara penuh (tanpa DELETE)
  const resolvedIds = Array.from(existingByKey.entries())
    .filter(([k]) => !k.startsWith("kandidat:") && !activeKeysNow.has(k))
    .map(([, v]) => v.id);
  for (let i = 0; i < resolvedIds.length; i += chunkSize) {
    const slice = resolvedIds.slice(i, i + chunkSize);
    const { error: resolveErr } = await client
      .from("planner_agent_findings")
      .update({ status: "selesai", resolved_at: nowIso, updated_at: nowIso })
      .in("id", slice);
    if (resolveErr) {
      throw new Error(`Gagal menutup temuan lama di planner_agent_findings: ${resolveErr.message}`);
    }
  }

  // Upsert 1 notifikasi aktif (anti-spam per kind='data_tidak_rapi')
  const { data: activeNotice } = await client
    .from("planner_agent_notices")
    .select("id, status, snoozed_until, plan_id")
    .eq("org_id", orgId)
    .eq("kind", "data_tidak_rapi")
    .in("status", ["baru", "dilihat", "ditunda", "diproses"])
    .maybeSingle();

  let noticeRow: Record<string, unknown> | null = null;
  if (activeNotice?.id) {
    const nextStatus = planId
      ? "diproses"
      : audit.notice.shouldNotify
        ? String(activeNotice.status)
        : "ditutup";
    const { data: updated } = await client
      .from("planner_agent_notices")
      .update({
        severity: audit.notice.severity,
        title: audit.notice.title,
        summary: audit.notice.summary,
        finding_count: audit.notice.findingCount,
        rupiah_impact: audit.notice.rupiahImpact,
        health_score: audit.notice.healthScore,
        affected_domains: audit.notice.affectedDomains,
        plan_id: planId ?? activeNotice.plan_id ?? null,
        status: nextStatus,
        updated_at: nowIso,
      })
      .eq("id", activeNotice.id)
      .select("*")
      .single();
    noticeRow = updated;
  } else if (audit.notice.shouldNotify || planId) {
    const { data: inserted } = await client
      .from("planner_agent_notices")
      .insert({
        org_id: orgId,
        kind: "data_tidak_rapi",
        severity: audit.notice.severity,
        title: audit.notice.title,
        summary: audit.notice.summary,
        finding_count: audit.notice.findingCount,
        rupiah_impact: audit.notice.rupiahImpact,
        health_score: audit.notice.healthScore,
        affected_domains: audit.notice.affectedDomains,
        plan_id: planId,
        status: planId ? "diproses" : "baru",
        dedupe_key: audit.notice.dedupeKey,
      })
      .select("*")
      .single();
    noticeRow = inserted;
  }

  return noticeRow;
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
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized" }, 401);

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action.trim() : "scan_only";

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData?.user) return json({ error: "Invalid JWT session" }, 401);
    const userId = String(authData.user.id);

    const { data: members, error: memErr } = await userClient
      .from("planner_org_members")
      .select("org_id, role")
      .eq("user_id", userId)
      .eq("status", "active");
    if (memErr || !members || members.length === 0) {
      return json({ error: "Organisasi aktif tidak ditemukan" }, 403);
    }

    const requestedOrgId = typeof body.org_id === "string" ? body.org_id.trim() : "";
    const member = requestedOrgId
      ? members.find((m) => String(m.org_id) === requestedOrgId)
      : members[0];
    if (!member) return json({ error: "Bukan anggota organisasi ini" }, 403);

    const orgId = String(member.org_id);
    const role = (member.role === "owner" || member.role === "manager" ? member.role : "worker") as OrgRole;

    const [{ data: settings }, { data: modelConfig }] = await Promise.all([
      userClient.from("planner_agent_settings").select("kill_switch, autonomy, paused_agents").eq("org_id", orgId).maybeSingle(),
      userClient.from("planner_agent_model_configs").select("primary_model, fallback_models").eq("org_id", orgId).maybeSingle(),
    ]);
    const killSwitch = Boolean(settings?.kill_switch);
    const configuredChain = Array.isArray(modelConfig?.fallback_models) && modelConfig.fallback_models.length > 0
      ? modelConfig.fallback_models.map((m: unknown) => String(m)).filter(Boolean)
      : [...DEFAULT_MODEL_FALLBACK_CHAIN];
    const primaryModel = typeof modelConfig?.primary_model === "string" && modelConfig.primary_model.trim()
      ? modelConfig.primary_model.trim()
      : configuredChain[0];
    const modelChain = [primaryModel, ...configuredChain.filter((m) => m !== primaryModel)];

    if (action === "scan_only") {
      const [snapshot, policyOpts, { data: activeNotice }] = await Promise.all([
        loadOrgBusinessSnapshot(userClient, orgId),
        loadOrgAuditPolicyOptions(userClient, orgId),
        userClient
          .from("planner_agent_notices")
          .select("snoozed_until")
          .eq("org_id", orgId)
          .eq("kind", "data_tidak_rapi")
          .maybeSingle(),
      ]);

      const audit = runBusinessAudit(snapshot, {
        ...policyOpts,
        killSwitch,
        snoozedUntil: (activeNotice?.snoozed_until as string | null) ?? null,
      });

      const clusters = clusterFindingsDeterministic(audit.findings);
      const reconciliation = computeFindingsReconciliation({
        findings: audit.findings,
        clustersCountBySum: clusters.reduce((s, c) => s + c.findingCount, 0),
        listRowCount: audit.findings.length,
        domainBreakdown: audit.health.domains,
      });

      let notice = null;
      if (role === "owner" || role === "manager") {
        notice = await upsertAuditFindingsAndNotice(userClient, orgId, audit, null);
      }

      return json({
        ok: true,
        action: "scan_only",
        health: audit.health,
        reconciliation,
        findings_count: audit.findings.length,
        findings_sample: audit.findings.slice(0, 25),
        candidate_detectors: audit.candidateDetectors,
        notice_eval: audit.notice,
        notice,
      });
    }

    if (role !== "owner" && role !== "manager") {
      return json({ error: "Hanya owner/manager yang dapat menyusun atau merevisi rencana" }, 403);
    }

    if (action === "snooze_notice") {
      const noticeId = typeof body.notice_id === "string" ? body.notice_id : "";
      const hours = Math.min(168, Math.max(1, Number(body.hours ?? 24) || 24));
      const untilIso = new Date(Date.now() + hours * 3_600_000).toISOString();
      if (!noticeId) return json({ error: "notice_id wajib" }, 400);
      const { data: updated, error } = await userClient
        .from("planner_agent_notices")
        .update({ status: "ditunda", snoozed_until: untilIso, updated_at: new Date().toISOString() })
        .eq("id", noticeId)
        .eq("org_id", orgId)
        .select("*")
        .single();
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, notice: updated });
    }

    if (action === "check_watchdog") {
      const requestedPlanId = typeof body.plan_id === "string" ? body.plan_id.trim() : "";
      let planRow: Record<string, unknown> | null = null;
      if (requestedPlanId) {
        const { data } = await userClient
          .from("planner_agent_plans")
          .select("*")
          .eq("id", requestedPlanId)
          .eq("org_id", orgId)
          .maybeSingle();
        planRow = data as Record<string, unknown> | null;
        if (!planRow) return json({ error: "Rencana tidak ditemukan" }, 404);
      } else {
        const { data } = await userClient
          .from("planner_agent_plans")
          .select("*")
          .eq("org_id", orgId)
          .eq("status", "menyusun")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        planRow = data as Record<string, unknown> | null;
        if (!planRow) return json({ ok: true, stalled: false, plan: null });
      }
      const planId = String(planRow.id);

      if (planRow.status === "menyusun") {
        const lastBeat = Date.parse(String(planRow.last_heartbeat_at || planRow.updated_at || planRow.created_at));
        if (Number.isFinite(lastBeat) && Date.now() - lastBeat > WATCHDOG_STALE_MS) {
          const reason = "Tahap penyusunan terlalu lama atau koneksi terputus. Klik Coba lagi untuk melanjutkan dari tahap terakhir.";
          const { data: stalledPlan } = await userClient
            .from("planner_agent_plans")
            .update({
              status: "tertunda",
              stalled_reason: reason,
              updated_at: new Date().toISOString(),
            })
            .eq("id", planId)
            .select("*")
            .single();
          await emitPlanEvent(
            userClient,
            orgId,
            planId,
            String(planRow.current_stage || "akar_masalah"),
            reason,
            "peringatan",
            null,
            { watchdog: true },
          );
          return json({ ok: true, stalled: true, plan: stalledPlan });
        }
      }
      return json({ ok: true, stalled: planRow.status === "tertunda", plan: planRow });
    }

    if (action === "save_audit_policy") {
      const policyKey = typeof body.policy_key === "string" ? body.policy_key.trim() : "";
      const answerLabel = typeof body.answer_label === "string" ? body.answer_label.trim() : null;
      const policyValue =
        body.policy_value && typeof body.policy_value === "object" && !Array.isArray(body.policy_value)
          ? (body.policy_value as Record<string, unknown>)
          : { value: body.policy_value ?? null };
      if (!policyKey) return json({ error: "policy_key wajib" }, 400);
      const nowIso = new Date().toISOString();
      const { data: saved, error: pErr } = await userClient
        .from("planner_org_audit_policies")
        .upsert(
          {
            org_id: orgId,
            policy_key: policyKey,
            policy_value: policyValue,
            answer_label: answerLabel,
            answered_by: userId,
            answered_at: nowIso,
            updated_at: nowIso,
          },
          { onConflict: "org_id,policy_key" },
        )
        .select("*")
        .single();
      if (pErr) return json({ error: pErr.message }, 400);
      return json({ ok: true, policy: saved });
    }

    if (action === "save_cluster_choice") {
      const planId = typeof body.plan_id === "string" ? body.plan_id.trim() : "";
      const rootCauseKey = typeof body.root_cause_key === "string" ? body.root_cause_key.trim() : "";
      const option = typeof body.option === "string" ? body.option.trim() : "";
      const ignoreReason = typeof body.ignore_reason === "string" ? body.ignore_reason.trim() : "";
      const directive = typeof body.directive === "string" ? body.directive.trim() : "";
      if (!planId || !rootCauseKey || !["A", "B", "C", "D"].includes(option)) {
        return json({ error: "plan_id, root_cause_key, dan option (A/B/C/D) wajib" }, 400);
      }

      const { data: planRow } = await userClient
        .from("planner_agent_plans")
        .select("id, cluster_choices")
        .eq("id", planId)
        .eq("org_id", orgId)
        .single();
      if (!planRow) return json({ error: "Rencana tidak ditemukan" }, 404);

      const nowIso = new Date().toISOString();
      const prevChoices = ((planRow.cluster_choices ?? {}) as Record<string, unknown>);
      const nextChoices = {
        ...prevChoices,
        [rootCauseKey]: {
          option,
          ignoreReason: ignoreReason || null,
          directive: directive || null,
          updatedBy: userId,
          updatedAt: nowIso,
        },
      };

      await userClient
        .from("planner_agent_plans")
        .update({ cluster_choices: nextChoices, updated_at: nowIso })
        .eq("id", planId);

      if (option === "D") {
        await userClient
          .from("planner_org_audit_policies")
          .upsert(
            {
              org_id: orgId,
              policy_key: `ignore:${rootCauseKey}`,
              policy_value: { active: true, reason: ignoreReason || "Diabaikan oleh pemilik" },
              answer_label: ignoreReason || "Diabaikan oleh pemilik",
              answered_by: userId,
              answered_at: nowIso,
              updated_at: nowIso,
            },
            { onConflict: "org_id,policy_key" },
          );
      }

      return json({ ok: true, cluster_choices: nextChoices });
    }

    if (action === "start_plan") {
      const trigger = typeof body.trigger === "string" && ["klik_pemilik", "jadwal", "notifikasi", "revisi_chat"].includes(body.trigger)
        ? body.trigger
        : "klik_pemilik";
      const titleOverride = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";

      const [snapshot, policyOpts] = await Promise.all([
        loadOrgBusinessSnapshot(userClient, orgId),
        loadOrgAuditPolicyOptions(userClient, orgId),
      ]);
      const audit = runBusinessAudit(snapshot, { ...policyOpts, killSwitch });
      const clusters = clusterFindingsDeterministic(audit.findings);
      const reconciliation = computeFindingsReconciliation({
        findings: audit.findings,
        clustersCountBySum: clusters.reduce((s, c) => s + c.findingCount, 0),
        listRowCount: audit.findings.length,
        domainBreakdown: audit.health.domains,
      });
      const nowIso = new Date().toISOString();
      const composingSummary =
        `AI sedang menyusun rencana (tahap 2 dari 6: menganalisa ${clusters.length} kelompok masalah dari ${audit.findings.length} catatan perlu dirapikan)…`;

      const { data: planRow, error: planErr } = await userClient
        .from("planner_agent_plans")
        .insert({
          org_id: orgId,
          version: 1,
          title: titleOverride || `Rencana Perbaikan Data (${audit.findings.length} catatan)`,
          status: "menyusun",
          trigger,
          current_stage: "akar_masalah",
          summary: composingSummary,
          health_before: audit.health.totalScore,
          request_count: 0,
          request_budget: PLAN_REQUEST_BUDGET,
          stage_started_at: nowIso,
          last_heartbeat_at: nowIso,
          reconciliation,
          cluster_choices: {},
          created_by: userId,
          analysis: {
            health_before_breakdown: audit.health,
            finding_keys: audit.findings.map((f) => f.dedupeKey),
            clusters,
            processed_domains: [],
            processed_agents: [],
            cluster_summaries: {},
            step_overrides: {},
            candidate_detectors: audit.candidateDetectors,
            llm_notes: [],
          },
        })
        .select("*")
        .single();

      if (planErr || !planRow) {
        return json({ error: planErr?.message || "Gagal membuat rencana" }, 500);
      }

      const planId = String(planRow.id);
      await upsertAuditFindingsAndNotice(userClient, orgId, audit, planId);
      await emitPlanEvent(
        userClient,
        orgId,
        planId,
        "pindai",
        `Pindai selesai: memeriksa ${audit.health.checkedRecordCount} catatan, ditemukan ${audit.findings.length} perlu dirapikan (Skor Kerapian ${audit.health.totalScore ?? 0}/100, 0 permintaan AI).`,
        "sukses",
      );

      monitorEvent({ level: "info", message: "plan_started", org_id: orgId, user_id: userId, plan_id: planId });
      return json({
        ok: true,
        plan: planRow,
        plan_id: planId,
        reconciliation,
        stage: "pindai",
        next_stage: "akar_masalah",
        done: false,
      });
    }

    if (action === "continue_plan") {
      const startedAtMs = Date.now();
      const planId = typeof body.plan_id === "string" ? body.plan_id.trim() : "";
      if (!planId) return json({ error: "plan_id wajib" }, 400);

      const { data: plan, error: pErr } = await userClient
        .from("planner_agent_plans")
        .select("*")
        .eq("id", planId)
        .eq("org_id", orgId)
        .single();
      if (pErr || !plan) return json({ error: "Rencana tidak ditemukan" }, 404);

      if (["menunggu_persetujuan", "disetujui", "selesai", "dibatalkan"].includes(String(plan.status))) {
        return json({ ok: true, plan, done: true, stage: plan.current_stage });
      }

      // Selalu pindai ulang sumber kebenaran planner_agent_findings agar rencana lama/baru tetap konsisten
      const analysis = (plan.analysis ?? {}) as Record<string, unknown>;
      let findings: AuditFindingDraft[] = [];
      const dbFindings: AuditFindingDraft[] = [];
      let fPage = 0;
      while (fPage < 20) {
        const { data: fChunk } = await userClient
          .from("planner_agent_findings")
          .select("*")
          .eq("org_id", orgId)
          .neq("domain", "kandidat_detektor")
          .not("status", "in", "(selesai,diabaikan)")
          .range(fPage * 500, (fPage + 1) * 500 - 1);
        const list = Array.isArray(fChunk) ? fChunk : [];
        for (const r of list) {
          dbFindings.push({
            domain: r.domain as AuditFindingDraft["domain"],
            detector: String(r.detector),
            severity: r.severity as AuditFindingDraft["severity"],
            title: String(r.title),
            description: String(r.description || ""),
            rupiahImpact: Number(r.rupiah_impact || 0),
            entityType: String(r.entity_type),
            entityId: String(r.entity_id),
            entityDisplayName: (r.entity_display_name as string | null) ?? String(r.entity_id),
            eventDate: (r.event_date as string | null) ?? null,
            impactKind: (r.impact_kind as AuditFindingDraft["impactKind"]) ?? resolveDetectorImpactKind(String(r.detector)),
            reasonFlagged: (r.reason_flagged as string | null) ?? String(r.description || ""),
            suggestedFix: (r.suggested_fix as string | null) ?? "",
            appRoute: (r.app_route as string | null) ?? "/app?tab=home",
            priorityTier: (r.priority_tier as AuditFindingDraft["priorityTier"]) ?? "penting",
            evidenceRefs: Array.isArray(r.evidence_refs) ? (r.evidence_refs as string[]) : [],
            dedupeKey: String(r.dedupe_key),
            rootCauseKey: String(r.root_cause_key || `${r.domain}:${r.detector}`),
            ageDays: Number(r.age_days || 0),
            metadata: (r.metadata ?? {}) as Record<string, unknown>,
          });
        }
        if (list.length < 500) break;
        fPage += 1;
      }

      if (dbFindings.length > 0) {
        findings = dbFindings;
      } else if (Array.isArray(analysis.findings) && analysis.findings.length > 0) {
        findings = analysis.findings as AuditFindingDraft[];
      }

      const healthBefore = (analysis.health_before_breakdown ?? {
        totalScore: typeof plan.health_before === "number" ? plan.health_before : null,
        criticalCount: 0,
        openFindingCount: findings.length,
        checkedRecordCount: findings.length,
        problemRecordCount: findings.length,
        totalRupiahImpact: 0,
        affectedDomains: [],
        domains: [],
        formulaSummary: "",
      }) as ReturnType<typeof runBusinessAudit>["health"];

      let reqCount = Number(plan.request_count ?? 0);
      let totalTokens = Number(plan.tokens ?? 0);
      let totalCost = Number(plan.cost ?? 0);
      let modelUsed = (plan.model_used as string | null) ?? primaryModel;
      const budget = Number(plan.request_budget ?? PLAN_REQUEST_BUDGET);

      const clusters = clusterFindingsDeterministic(findings);
      const clusterSummaries = { ...((analysis.cluster_summaries ?? {}) as Record<string, { explanation?: string; reviewStatus?: "ok" | "perlu_ditinjau" }>) };
      const stepOverrides = { ...((analysis.step_overrides ?? {}) as Record<string, { title?: string; verification?: string }>) };
      const processedDomains = new Set<string>(Array.isArray(analysis.processed_domains) ? (analysis.processed_domains as string[]) : []);
      const processedAgents = new Set<string>(Array.isArray(analysis.processed_agents) ? (analysis.processed_agents as string[]) : []);
      const stage = String(plan.current_stage || "akar_masalah");

      // Pastikan status kembali 'menyusun' dan heartbeat segar saat dicoba lagi
      await userClient
        .from("planner_agent_plans")
        .update({
          status: "menyusun",
          stalled_reason: null,
          stage_started_at: new Date().toISOString(),
          last_heartbeat_at: new Date().toISOString(),
        })
        .eq("id", planId);

      if (stage === "akar_masalah") {
        const byDomain = new Map<string, typeof clusters>();
        for (const c of clusters) {
          const list = byDomain.get(c.domain) ?? [];
          list.push(c);
          byDomain.set(c.domain, list);
        }

        let quotaPaused = false;
        let noKeyNotice = false;
        let pausedDomainError = "";

        for (const [dom, domClusters] of byDomain.entries()) {
          if (processedDomains.has(dom)) continue;
          if (reqCount >= budget || Date.now() - startedAtMs >= CONTINUE_STEP_WALLCLOCK_LIMIT_MS) {
            break;
          }
          const prompt = buildDomainClusterPrompt(dom as AuditFindingDraft["domain"] & string as never, domClusters);
          const llmRes = await callProxyJson({
            supabaseUrl,
            supabaseAnonKey,
            authHeader,
            modelChain,
            systemPrompt: prompt.systemPrompt,
            userPrompt: prompt.userPrompt,
          });
          reqCount += llmRes.requestsMade;
          if (llmRes.ok) {
            totalTokens += llmRes.tokens;
            totalCost += llmRes.costUsd;
            modelUsed = llmRes.modelUsed;
            const list = Array.isArray(llmRes.data.clusters) ? llmRes.data.clusters : [];
            for (const item of list) {
              if (!item || typeof item !== "object") continue;
              const obj = item as Record<string, unknown>;
              const k = String(obj.root_cause_key || "").trim();
              if (k) {
                clusterSummaries[k] = { explanation: String(obj.explanation || ""), reviewStatus: "ok" };
              }
            }
            processedDomains.add(dom);
            await emitPlanEvent(userClient, orgId, planId, "akar_masalah", `Bidang ${dom}: akar masalah dianalisa oleh ${modelUsed}.`, "info");
          } else {
            if (llmRes.noKey) noKeyNotice = true;
            if (llmRes.quotaExceeded) {
              quotaPaused = true;
              pausedDomainError = llmRes.error;
              break;
            }
            processedDomains.add(dom);
            for (const c of domClusters) {
              clusterSummaries[c.rootCauseKey] = {
                explanation: llmRes.noKey
                  ? "Analisa deterministik (kunci OpenRouter belum tersimpan)."
                  : "Kelompok ini ditandai perlu ditinjau (model AI tidak merespons tepat waktu).",
                reviewStatus: llmRes.noKey ? "ok" : "perlu_ditinjau",
              };
            }
            await emitPlanEvent(
              userClient,
              orgId,
              planId,
              "akar_masalah",
              llmRes.noKey
                ? `Bidang ${dom}: fallback deterministik (kunci OpenRouter belum aktif).`
                : `Bidang ${dom}: ditandai "perlu ditinjau" tanpa menghentikan rencana (${llmRes.error}).`,
              "peringatan",
            );
          }

          // CHECKPOINT PER DOMAIN agar progres & request_count TIDAK PERNAH hilang jika timeout!
          await userClient
            .from("planner_agent_plans")
            .update({
              request_count: reqCount,
              tokens: totalTokens,
              cost: totalCost,
              model_used: modelUsed,
              last_heartbeat_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              analysis: {
                ...analysis,
                processed_domains: Array.from(processedDomains),
                cluster_summaries: clusterSummaries,
                no_key_fallback: noKeyNotice,
              },
            })
            .eq("id", planId);
        }

        if (quotaPaused) {
          const reason = `Menunggu kuota model AI (${pausedDomainError || "429/402"}). Klik Coba lagi beberapa saat lagi.`;
          await userClient
            .from("planner_agent_plans")
            .update({
              status: "tertunda",
              stalled_reason: reason,
              request_count: reqCount,
              tokens: totalTokens,
              cost: totalCost,
              model_used: modelUsed,
              last_heartbeat_at: new Date().toISOString(),
              analysis: {
                ...analysis,
                processed_domains: Array.from(processedDomains),
                cluster_summaries: clusterSummaries,
              },
              updated_at: new Date().toISOString(),
            })
            .eq("id", planId);
          await emitPlanEvent(userClient, orgId, planId, "akar_masalah", reason, "peringatan");
          return json({ ok: true, plan_id: planId, stage: "akar_masalah", paused_reason: "menunggu_kuota", done: false });
        }

        const remainingDomains = Array.from(byDomain.keys()).filter((d) => !processedDomains.has(d));
        if (remainingDomains.length > 0 && reqCount < budget) {
          // Masih ada domain tersisa dan mendekati budget wall-clock: kembalikan progress untuk pass lanjut otomatis oleh client
          return json({
            ok: true,
            plan_id: planId,
            stage: "akar_masalah",
            next_stage: "akar_masalah",
            remaining_domains: remainingDomains.length,
            done: false,
          });
        }

        await userClient
          .from("planner_agent_plans")
          .update({
            status: "menyusun",
            current_stage: "langkah_agen",
            summary: `AI sedang menyusun rencana (tahap 4 dari 6: menyiapkan langkah per asisten bidang)…`,
            request_count: reqCount,
            tokens: totalTokens,
            cost: totalCost,
            model_used: modelUsed,
            stage_started_at: new Date().toISOString(),
            last_heartbeat_at: new Date().toISOString(),
            analysis: {
              ...analysis,
              processed_domains: Array.from(processedDomains),
              cluster_summaries: clusterSummaries,
              no_key_fallback: noKeyNotice,
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", planId);

        return json({ ok: true, plan_id: planId, stage: "akar_masalah", next_stage: "langkah_agen", done: false });
      }

      if (stage === "urutan" || stage === "langkah_agen") {
        const byAgent = new Map<OwnerAgentKey, typeof clusters>();
        for (const c of clusters) {
          const list = byAgent.get(c.ownerAgent) ?? [];
          list.push(c);
          byAgent.set(c.ownerAgent, list);
        }

        for (const [agent, agentClusters] of byAgent.entries()) {
          if (processedAgents.has(agent)) continue;
          if (reqCount >= budget || analysis.no_key_fallback) {
            processedAgents.add(agent);
            continue;
          }
          if (Date.now() - startedAtMs >= CONTINUE_STEP_WALLCLOCK_LIMIT_MS) {
            break;
          }
          const prompt = buildAgentStepsPrompt(agent, agentClusters);
          const llmRes = await callProxyJson({
            supabaseUrl,
            supabaseAnonKey,
            authHeader,
            modelChain,
            systemPrompt: prompt.systemPrompt,
            userPrompt: prompt.userPrompt,
          });
          reqCount += llmRes.requestsMade;
          processedAgents.add(agent);
          if (llmRes.ok) {
            totalTokens += llmRes.tokens;
            totalCost += llmRes.costUsd;
            modelUsed = llmRes.modelUsed;
            const list = Array.isArray(llmRes.data.steps) ? llmRes.data.steps : [];
            for (const item of list) {
              if (!item || typeof item !== "object") continue;
              const obj = item as Record<string, unknown>;
              const k = String(obj.root_cause_key || "").trim();
              if (k) {
                stepOverrides[k] = {
                  title: typeof obj.title === "string" ? obj.title : undefined,
                  verification: typeof obj.verification === "string" ? obj.verification : undefined,
                };
              }
            }
          }

          await userClient
            .from("planner_agent_plans")
            .update({
              request_count: reqCount,
              tokens: totalTokens,
              cost: totalCost,
              model_used: modelUsed,
              last_heartbeat_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              analysis: {
                ...analysis,
                processed_agents: Array.from(processedAgents),
                step_overrides: stepOverrides,
              },
            })
            .eq("id", planId);
        }

        const remainingAgents = Array.from(byAgent.keys()).filter((a) => !processedAgents.has(a));
        if (remainingAgents.length > 0 && reqCount < budget && !analysis.no_key_fallback) {
          return json({
            ok: true,
            plan_id: planId,
            stage: "langkah_agen",
            next_stage: "langkah_agen",
            remaining_agents: remainingAgents.length,
            done: false,
          });
        }

        await emitPlanEvent(
          userClient,
          orgId,
          planId,
          "langkah_agen",
          `Susun urutan & langkah per asisten selesai untuk ${byAgent.size} bidang (${reqCount}/${budget} permintaan).`,
          "info",
        );

        await userClient
          .from("planner_agent_plans")
          .update({
            current_stage: "validasi",
            summary: `AI memvalidasi langkah & menghitung proyeksi skor (tahap 5 dari 6)…`,
            request_count: reqCount,
            tokens: totalTokens,
            cost: totalCost,
            model_used: modelUsed,
            stage_started_at: new Date().toISOString(),
            last_heartbeat_at: new Date().toISOString(),
            analysis: {
              ...analysis,
              processed_agents: Array.from(processedAgents),
              step_overrides: stepOverrides,
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", planId);

        return json({ ok: true, plan_id: planId, stage: "langkah_agen", next_stage: "validasi", done: false });
      }

      // Tahap 'validasi' & 'finalisasi' dijalankan deterministik dalam 1 pass cepat (0 LLM)
      const built = buildPlanFromFindings({
        findings,
        health: healthBefore,
        clusterSummaries,
        stepOverrides,
        role,
      });
      const reconciliation = computeFindingsReconciliation({
        findings,
        clustersCountBySum: built.clusters.reduce((s, c) => s + c.findingCount, 0),
        listRowCount: findings.length,
        domainBreakdown: healthBefore.domains,
      });

      // Simpan langkah ke planner_agent_plan_steps & map seq -> step.id untuk depends_on
      const { data: existingSteps } = await userClient
        .from("planner_agent_plan_steps")
        .select("id, seq")
        .eq("plan_id", planId);
      const insertedSteps: Array<{ id: string; seq: number }> = Array.isArray(existingSteps)
        ? existingSteps.map((s) => ({ id: String(s.id), seq: Number(s.seq) }))
        : [];

      if (insertedSteps.length === 0 && built.steps.length > 0) {
        const { data: createdSteps, error: stepInsErr } = await userClient
          .from("planner_agent_plan_steps")
          .insert(
            built.steps.map((s) => ({
              org_id: orgId,
              plan_id: planId,
              seq: s.seq,
              owner_agent: s.ownerAgent,
              domain: s.domain,
              title: s.title,
              description: s.description,
              finding_ids: s.findingKeys,
              fix_class: s.fixClass,
              risk: s.risk,
              rupiah_impact: s.rupiahImpact,
              tool_name: s.toolName,
              intent: s.intent,
              params: s.params,
              depends_on: [],
              verification: s.verification,
              rollback_note: s.rollbackNote,
              status: s.status,
              requires_approval: s.requiresApproval,
              kanban_column: s.kanbanColumn,
              evidence_refs: s.evidenceRefs,
              idempotency_key: `plan:${planId}:seq:${s.seq}`,
            })),
          )
          .select("id, seq");
        if (stepInsErr) {
          return json({ error: `Gagal menyimpan langkah: ${stepInsErr.message}` }, 500);
        }

        const seqToId = new Map<number, string>(
          (createdSteps ?? []).map((cs) => [Number(cs.seq), String(cs.id)]),
        );
        for (const s of built.steps) {
          if (s.dependsOnSeqs.length > 0) {
            const stepId = seqToId.get(s.seq);
            const depIds = s.dependsOnSeqs.map((d) => seqToId.get(d)).filter(Boolean);
            if (stepId && depIds.length > 0) {
              await userClient
                .from("planner_agent_plan_steps")
                .update({ depends_on: depIds })
                .eq("id", stepId);
            }
          }
        }
      }

      // Simpan Keluhan Sistem (Kelas D)
      for (const lim of built.limitations) {
        const { data: existingLim } = await userClient
          .from("planner_agent_limitations")
          .select("id")
          .eq("org_id", orgId)
          .eq("dedupe_key", lim.dedupeKey)
          .not("status", "in", "(ditolak,selesai)")
          .maybeSingle();
        if (!existingLim?.id) {
          await userClient.from("planner_agent_limitations").insert({
            org_id: orgId,
            plan_id: planId,
            owner_agent: lim.ownerAgent,
            domain: lim.domain,
            feature: lim.feature,
            hambatan: lim.hambatan,
            penyebab: lim.penyebab,
            usulan: lim.usulan,
            contoh_temuan: lim.contohTemuan,
            jumlah_terdampak: lim.jumlahTerdampak,
            severity: lim.severity,
            status: "baru",
            dedupe_key: lim.dedupeKey,
          });
        }
      }

      const execSummary =
        `Rencana v${plan.version} siap ditinjau: ${built.steps.length} langkah lintas ${built.clusters.length} akar masalah ` +
        `(${built.steps.filter((s) => s.fixClass === "A_otomatis_reversible").length} Kelas A, ` +
        `${built.steps.filter((s) => s.fixClass === "B_draf_persetujuan").length} Kelas B, ` +
        `${built.steps.filter((s) => s.fixClass === "C_tanya_manusia").length} Kelas C, ` +
        `${built.steps.filter((s) => s.fixClass === "D_keterbatasan_sistem").length} Kelas D/Keluhan).`;

      const { data: finalPlan } = await userClient
        .from("planner_agent_plans")
        .update({
          status: "menunggu_persetujuan",
          stalled_reason: null,
          current_stage: "finalisasi",
          summary: execSummary,
          request_count: reqCount,
          tokens: totalTokens,
          cost: totalCost,
          model_used: modelUsed,
          reconciliation,
          last_heartbeat_at: new Date().toISOString(),
          analysis: {
            health_before_breakdown: healthBefore,
            finding_keys: findings.map((f) => f.dedupeKey),
            clusters: built.clusters,
            untouched_items: built.untouchedItems,
            domain_targets: built.domainTargets,
            projected_total_score: built.projectedTotalScore,
            cluster_summaries: clusterSummaries,
            step_overrides: stepOverrides,
            candidate_detectors: analysis.candidate_detectors ?? [],
          },
          updated_at: new Date().toISOString(),
        })
        .eq("id", planId)
        .select("*")
        .single();

      await emitPlanEvent(userClient, orgId, planId, "finalisasi", execSummary, "sukses");

      return json({
        ok: true,
        plan: finalPlan,
        plan_id: planId,
        stage: "finalisasi",
        done: true,
        steps_count: built.steps.length,
        limitations_count: built.limitations.length,
      });
    }

    if (action === "revise_step") {
      const stepId = typeof body.step_id === "string" ? body.step_id.trim() : "";
      if (!stepId) return json({ error: "step_id wajib" }, 400);

      const { data: step, error: sErr } = await userClient
        .from("planner_agent_plan_steps")
        .select("*")
        .eq("id", stepId)
        .eq("org_id", orgId)
        .single();
      if (sErr || !step) return json({ error: "Langkah tidak ditemukan" }, 404);

      const directive = typeof body.directive === "string" ? body.directive.trim() : undefined;
      const newTitle = typeof body.title === "string" ? body.title.trim() : undefined;
      const newParams = body.params && typeof body.params === "object" && !Array.isArray(body.params)
        ? (body.params as Record<string, unknown>)
        : undefined;
      const rememberRule = Boolean(body.remember_rule);

      const res = applyStepDirectiveAndComputeDiff(
        {
          title: String(step.title),
          description: String(step.description || ""),
          fixClass: step.fix_class as never,
          rupiahImpact: Number(step.rupiah_impact || 0),
          params: (step.params ?? {}) as Record<string, unknown>,
          intent: (step.intent as string | null) ?? null,
          toolName: (step.tool_name as string | null) ?? null,
        },
        { directive, newParams, newTitle },
      );

      if (!res.ok) return json({ error: res.error }, 400);

      const isOwner = role === "owner";
      const canAutoApprove =
        Boolean(body.approve_after_revise) &&
        !res.nominalChanged &&
        step.fix_class !== "D_keterbatasan_sistem" &&
        (isOwner || step.risk !== "kritis");
      const mustClearCriticalApproval = !isOwner && step.risk === "kritis";
      const { data: updatedStep, error: uErr } = await userClient
        .from("planner_agent_plan_steps")
        .update({
          title: res.updatedTitle,
          description: res.updatedDescription,
          params: res.updatedParams,
          directive: directive ?? step.directive,
          previous_snapshot: res.previousSnapshot,
          ...(canAutoApprove
            ? { status: "disetujui", kanban_column: "direncanakan", approved_by: userId, approved_at: new Date().toISOString() }
            : {
                status: "diusulkan",
                kanban_column: "menunggu_persetujuan",
                ...(mustClearCriticalApproval ? { approved_by: null, approved_at: null } : {}),
              }),
          updated_at: new Date().toISOString(),
        })
        .eq("id", stepId)
        .select("*")
        .single();

      if (uErr) return json({ error: uErr.message }, 500);

      if (rememberRule && directive) {
        await userClient.from("planner_agent_correction_memory").insert({
          org_id: orgId,
          agent_id: String(step.owner_agent),
          sop_id: String(step.intent || step.domain),
          action_key: String(step.tool_name || step.domain),
          pattern_key: `step_directive:${step.domain}:${String(step.intent || "umum")}`,
          rejection_reason: "Arahan revisi pemilik pada rencana",
          correction_rule: directive,
          evidence_refs: [`planner_agent_plan_steps:${stepId}`],
          active: true,
          created_by: userId,
        });
      }

      await emitPlanEvent(
        userClient,
        orgId,
        String(step.plan_id),
        "revisi",
        `Langkah #${step.seq} direvisi${res.nominalChanged ? " (nominal berubah — butuh konfirmasi ulang)" : ""}.`,
        res.nominalChanged ? "peringatan" : "info",
        stepId,
      );

      return json({
        ok: true,
        step: updatedStep,
        diffs: res.diffs,
        nominal_changed: res.nominalChanged,
      });
    }

    if (action === "revise_plan") {
      const parentPlanId = typeof body.plan_id === "string" ? body.plan_id.trim() : "";
      const instruction = typeof body.instruction === "string" ? body.instruction.trim() : "Revisi rencana oleh pemilik";
      if (!parentPlanId) return json({ error: "plan_id wajib" }, 400);

      const [{ data: oldPlan }, { data: oldSteps }] = await Promise.all([
        userClient.from("planner_agent_plans").select("*").eq("id", parentPlanId).eq("org_id", orgId).single(),
        userClient.from("planner_agent_plan_steps").select("*").eq("plan_id", parentPlanId).order("seq", { ascending: true }),
      ]);
      if (!oldPlan) return json({ error: "Rencana induk tidak ditemukan" }, 404);

      const newVersion = Number(oldPlan.version || 1) + 1;
      const { data: newPlan, error: nErr } = await userClient
        .from("planner_agent_plans")
        .insert({
          org_id: orgId,
          version: newVersion,
          parent_plan_id: parentPlanId,
          title: `${String(oldPlan.title).replace(/\s*\(v\d+\)$/, "")} (v${newVersion})`,
          status: "menunggu_persetujuan",
          trigger: "revisi_chat",
          current_stage: "finalisasi",
          summary: `Revisi v${newVersion}: ${instruction}`,
          analysis: { ...(oldPlan.analysis as Record<string, unknown>), revision_instruction: instruction },
          health_before: oldPlan.health_before,
          model_used: oldPlan.model_used,
          created_by: userId,
        })
        .select("*")
        .single();
      if (nErr || !newPlan) return json({ error: nErr?.message || "Gagal membuat revisi rencana" }, 500);

      const newPlanId = String(newPlan.id);
      const stepsArr = Array.isArray(oldSteps) ? oldSteps : [];
      if (stepsArr.length > 0) {
        const { data: insertedNewSteps } = await userClient
          .from("planner_agent_plan_steps")
          .insert(
            stepsArr.map((s) => ({
              org_id: orgId,
              plan_id: newPlanId,
              seq: s.seq,
              owner_agent: s.owner_agent,
              domain: s.domain,
              title: s.title,
              description: `${s.description}\n[Revisi v${newVersion}: ${instruction}]`,
              finding_ids: s.finding_ids,
              fix_class: s.fix_class,
              risk: s.risk,
              rupiah_impact: s.rupiah_impact,
              tool_name: s.tool_name,
              intent: s.intent,
              params: s.params,
              depends_on: [],
              verification: s.verification,
              rollback_note: s.rollback_note,
              status: "diusulkan",
              requires_approval: s.requires_approval,
              directive: instruction,
              previous_snapshot: { parent_step_id: s.id, title: s.title, status: s.status },
              kanban_column: "menunggu_persetujuan",
              evidence_refs: s.evidence_refs,
              idempotency_key: `plan:${newPlanId}:seq:${s.seq}`,
            })),
          )
          .select("id, seq");

        const seqMap = new Map<number, string>((insertedNewSteps ?? []).map((ns) => [Number(ns.seq), String(ns.id)]));
        const oldIdToSeq = new Map<string, number>(stepsArr.map((s) => [String(s.id), Number(s.seq)]));
        for (const s of stepsArr) {
          const oldDeps = Array.isArray(s.depends_on) ? s.depends_on : [];
          if (oldDeps.length > 0) {
            const newId = seqMap.get(Number(s.seq));
            const newDeps = oldDeps
              .map((oid) => seqMap.get(oldIdToSeq.get(String(oid)) ?? -1))
              .filter(Boolean);
            if (newId && newDeps.length > 0) {
              await userClient.from("planner_agent_plan_steps").update({ depends_on: newDeps }).eq("id", newId);
            }
          }
        }
      }

      await emitPlanEvent(userClient, orgId, newPlanId, "revisi", `Versi baru v${newVersion} dibuat dari instruksi pemilik.`, "sukses");
      return json({ ok: true, plan: newPlan, plan_id: newPlanId });
    }

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    monitorError(err, { message: "planner-agent-plan error" });
    return json({ error: err instanceof Error ? err.message : "Internal server error" }, 500);
  }
});
