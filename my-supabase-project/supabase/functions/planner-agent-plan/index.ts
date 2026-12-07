import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  runBusinessAudit,
  type AuditFindingDraft,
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

  for (const model of opts.modelChain.slice(0, 3)) {
    requestsMade += 1;
    try {
      const res = await fetch(proxyUrl, {
        method: "POST",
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
        if (requestsMade < 4) {
          requestsMade += 1;
          const repairRes = await fetch(proxyUrl, {
            method: "POST",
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

async function upsertAuditFindingsAndNotice(
  client: SupabaseClient,
  orgId: string,
  audit: ReturnType<typeof runBusinessAudit>,
  planId: string | null = null,
) {
  const nowIso = new Date().toISOString();

  // Upsert atau update temuan aktif per dedupe_key
  const { data: existingRows } = await client
    .from("planner_agent_findings")
    .select("id, dedupe_key, status")
    .eq("org_id", orgId)
    .not("status", "in", "(selesai,diabaikan)");

  const existingByKey = new Map<string, { id: string; status: string }>(
    (Array.isArray(existingRows) ? existingRows : []).map((r) => [
      String(r.dedupe_key),
      { id: String(r.id), status: String(r.status) },
    ]),
  );

  const activeKeysNow = new Set(audit.findings.map((f) => f.dedupeKey));
  const toInsert: Record<string, unknown>[] = [];
  const toUpdateIds: string[] = [];

  for (const f of audit.findings.slice(0, 250)) {
    const prev = existingByKey.get(f.dedupeKey);
    if (prev) {
      toUpdateIds.push(prev.id);
    } else {
      toInsert.push({
        org_id: orgId,
        domain: f.domain,
        detector: f.detector,
        severity: f.severity,
        title: f.title,
        description: f.description,
        rupiah_impact: f.rupiahImpact,
        entity_type: f.entityType,
        entity_id: f.entityId,
        evidence_refs: f.evidenceRefs,
        metadata: f.metadata ?? {},
        dedupe_key: f.dedupeKey,
        status: planId ? "dalam_rencana" : "baru",
        root_cause_key: f.rootCauseKey,
        first_seen_at: nowIso,
        last_seen_at: nowIso,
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
        entity_type: c.tableName,
        entity_id: c.columnName,
        evidence_refs: c.evidenceRefs,
        metadata: { reviewOnly: true, nullRatioPct: c.nullRatioPct, sampleRows: c.sampleRows },
        dedupe_key: key,
        status: "ditriase",
        root_cause_key: "pengamat_terbuka",
        first_seen_at: nowIso,
        last_seen_at: nowIso,
      });
    }
  }

  if (toUpdateIds.length > 0) {
    await client
      .from("planner_agent_findings")
      .update({
        last_seen_at: nowIso,
        updated_at: nowIso,
        ...(planId ? { status: "dalam_rencana" } : {}),
      })
      .in("id", toUpdateIds.slice(0, 200));
  }

  if (toInsert.length > 0) {
    await client.from("planner_agent_findings").insert(toInsert);
  }

  // Tutup temuan operasional lama yang tidak muncul lagi pada scan ini
  const resolvedIds = Array.from(existingByKey.entries())
    .filter(([k]) => !k.startsWith("kandidat:") && !activeKeysNow.has(k))
    .map(([, v]) => v.id);
  if (resolvedIds.length > 0) {
    await client
      .from("planner_agent_findings")
      .update({ status: "selesai", resolved_at: nowIso, updated_at: nowIso })
      .in("id", resolvedIds.slice(0, 200));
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
      const snapshot: BusinessAuditSnapshot = await loadOrgBusinessSnapshot(userClient, orgId);
      const { data: activeNotice } = await userClient
        .from("planner_agent_notices")
        .select("snoozed_until")
        .eq("org_id", orgId)
        .eq("kind", "data_tidak_rapi")
        .maybeSingle();

      const audit = runBusinessAudit(snapshot, {
        killSwitch,
        snoozedUntil: (activeNotice?.snoozed_until as string | null) ?? null,
      });

      let notice = null;
      if (role === "owner" || role === "manager") {
        notice = await upsertAuditFindingsAndNotice(userClient, orgId, audit, null);
      }

      return json({
        ok: true,
        action: "scan_only",
        health: audit.health,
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

    if (action === "start_plan") {
      const trigger = typeof body.trigger === "string" && ["klik_pemilik", "jadwal", "notifikasi", "revisi_chat"].includes(body.trigger)
        ? body.trigger
        : "klik_pemilik";
      const titleOverride = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";

      const snapshot = await loadOrgBusinessSnapshot(userClient, orgId);
      const audit = runBusinessAudit(snapshot, { killSwitch });
      const clusters = clusterFindingsDeterministic(audit.findings);

      const { data: planRow, error: planErr } = await userClient
        .from("planner_agent_plans")
        .insert({
          org_id: orgId,
          version: 1,
          title: titleOverride || `Rencana Orkestrasi Perbaikan (${audit.findings.length} temuan)`,
          status: "menyusun",
          trigger,
          current_stage: "akar_masalah",
          summary: audit.notice.summary,
          health_before: audit.health.totalScore,
          request_count: 0,
          request_budget: PLAN_REQUEST_BUDGET,
          created_by: userId,
          analysis: {
            health_before_breakdown: audit.health,
            findings: audit.findings,
            clusters,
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
        `Pindai deterministik selesai: ${audit.findings.length} temuan lintas ${audit.health.affectedDomains.length} domain, Skor Kerapian awal ${audit.health.totalScore}/100 (0 permintaan LLM).`,
        "sukses",
      );

      monitorEvent({ level: "info", message: "plan_started", org_id: orgId, user_id: userId, plan_id: planId });
      return json({
        ok: true,
        plan: planRow,
        plan_id: planId,
        stage: "pindai",
        next_stage: "akar_masalah",
        done: false,
      });
    }

    if (action === "continue_plan") {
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

      const analysis = (plan.analysis ?? {}) as Record<string, unknown>;
      const findings = (Array.isArray(analysis.findings) ? analysis.findings : []) as AuditFindingDraft[];
      const healthBefore = (analysis.health_before_breakdown ?? {
        totalScore: Number(plan.health_before ?? 100),
        criticalCount: 0,
        openFindingCount: findings.length,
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
      const stage = String(plan.current_stage || "akar_masalah");

      if (stage === "akar_masalah") {
        const byDomain = new Map<string, typeof clusters>();
        for (const c of clusters) {
          const list = byDomain.get(c.domain) ?? [];
          list.push(c);
          byDomain.set(c.domain, list);
        }

        let quotaPaused = false;
        let noKeyNotice = false;

        for (const [dom, domClusters] of byDomain.entries()) {
          if (reqCount >= budget) break;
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
            await emitPlanEvent(userClient, orgId, planId, "akar_masalah", `Domain ${dom}: akar masalah dianalisa oleh ${modelUsed}.`, "info");
          } else {
            if (llmRes.noKey) noKeyNotice = true;
            if (llmRes.quotaExceeded) {
              quotaPaused = true;
              break;
            }
            for (const c of domClusters) {
              clusterSummaries[c.rootCauseKey] = {
                explanation: llmRes.noKey
                  ? "Analisa deterministik (kunci OpenRouter belum tersimpan)."
                  : "Kelompok ini ditandai perlu ditinjau (LLM tidak mengembalikan JSON valid).",
                reviewStatus: llmRes.noKey ? "ok" : "perlu_ditinjau",
              };
            }
            await emitPlanEvent(
              userClient,
              orgId,
              planId,
              "akar_masalah",
              llmRes.noKey
                ? `Domain ${dom}: fallback deterministik (kunci OpenRouter belum aktif).`
                : `Domain ${dom}: ditandai "perlu ditinjau" tanpa menggagalkan rencana.`,
              "peringatan",
            );
          }
        }

        if (quotaPaused) {
          await userClient
            .from("planner_agent_plans")
            .update({
              status: "dijeda",
              request_count: reqCount,
              tokens: totalTokens,
              cost: totalCost,
              model_used: modelUsed,
              analysis: { ...analysis, cluster_summaries: clusterSummaries },
              updated_at: new Date().toISOString(),
            })
            .eq("id", planId);
          await emitPlanEvent(userClient, orgId, planId, "akar_masalah", "Menunggu kuota OpenRouter (429/402). Klik Lanjutkan untuk meneruskan dari tahap akar_masalah.", "peringatan");
          return json({ ok: true, plan_id: planId, stage: "akar_masalah", paused_reason: "menunggu_kuota", done: false });
        }

        await userClient
          .from("planner_agent_plans")
          .update({
            status: "menyusun",
            current_stage: "langkah_agen",
            request_count: reqCount,
            tokens: totalTokens,
            cost: totalCost,
            model_used: modelUsed,
            analysis: { ...analysis, cluster_summaries: clusterSummaries, no_key_fallback: noKeyNotice },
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
          if (reqCount >= budget) break;
          if (analysis.no_key_fallback) break;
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
        }

        await emitPlanEvent(
          userClient,
          orgId,
          planId,
          "langkah_agen",
          `Susun urutan & langkah per agen selesai untuk ${byAgent.size} spesialis (${reqCount}/${budget} permintaan).`,
          "info",
        );

        await userClient
          .from("planner_agent_plans")
          .update({
            current_stage: "validasi",
            request_count: reqCount,
            tokens: totalTokens,
            cost: totalCost,
            model_used: modelUsed,
            analysis: { ...analysis, step_overrides: stepOverrides },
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
          current_stage: "finalisasi",
          summary: execSummary,
          request_count: reqCount,
          tokens: totalTokens,
          cost: totalCost,
          model_used: modelUsed,
          analysis: {
            ...analysis,
            clusters: built.clusters,
            untouched_items: built.untouchedItems,
            domain_targets: built.domainTargets,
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
