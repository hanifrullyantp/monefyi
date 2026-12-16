import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, handleCorsPreflightRequest } from "../_shared/cors.ts";
import { buildCoverageMatrix } from "../_shared/agent/answer/capabilities.ts";
import { KNOWLEDGE_INDEX, KNOWLEDGE_VERSION } from "../_shared/agent/answer/knowledgeIndex.generated.ts";
import { searchKnowledge } from "../_shared/agent/answer/knowledgeSearch.ts";
import { redactPii, redactSecrets } from "../_shared/agent/answer/permissions.ts";
import { answerQuestion, type LlmCall } from "../_shared/agent/answer/pipeline.ts";
import type { AnswerClass, AnswerResult, AnswerRole, KnowledgeModule, PageContext, StatusEvent, StructuredRef } from "../_shared/agent/answer/types.ts";
import {
  DEFAULT_FAST_FREE_MODELS,
  DEFAULT_MODEL_FALLBACK_CHAIN,
  isDeprecatedFreeModel,
} from "../_shared/agent/freeModels.ts";
import { logAuditEventServer } from "../_shared/agent/backup/auditLogger.ts";

const VALID_MODEL_SLUG_RE = /^[a-z0-9][a-z0-9._:/-]{2,120}$/i;

const MODULE_COUNTS = KNOWLEDGE_INDEX.reduce<Partial<Record<KnowledgeModule, number>>>((acc, c) => {
  acc[c.modul] = (acc[c.modul] ?? 0) + 1;
  return acc;
}, {});
const COVERAGE_MATRIX = buildCoverageMatrix(MODULE_COUNTS);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let cachedPlatformFreeChain: { at: number; models: string[] } | null = null;
async function loadPlatformFreeChainFromDb(
  client: ReturnType<typeof createClient>,
): Promise<string[]> {
  if (cachedPlatformFreeChain && Date.now() - cachedPlatformFreeChain.at < 60_000) {
    return [...cachedPlatformFreeChain.models];
  }
  const fallback = [...DEFAULT_MODEL_FALLBACK_CHAIN];
  try {
    const { data, error } = await client
      .from("planner_platform_ai_config")
      .select("free_model_chain")
      .eq("id", "global")
      .maybeSingle();
    if (!error && Array.isArray((data as { free_model_chain?: unknown })?.free_model_chain)) {
      const cleaned = Array.from(
        new Set(
          ((data as { free_model_chain: unknown[] }).free_model_chain)
            .map((m) => String(m ?? "").trim())
            .filter((m) => m.endsWith(":free") && !/[\s?#]/.test(m)),
        ),
      );
      if (cleaned.length > 0) {
        cachedPlatformFreeChain = { at: Date.now(), models: cleaned };
        return [...cleaned];
      }
    }
  } catch {
    // Gunakan default kode bila tabel belum dimigrasikan
  }
  cachedPlatformFreeChain = { at: Date.now(), models: fallback };
  return [...fallback];
}

function pickErrorResult(message: string): AnswerResult & { code: string; trace_id: null } {
  return {
    code: "galat_model",
    trace_id: null,
    text: "AI sedang sibuk atau koneksi model terganggu, coba lagi sebentar lagi.",
    blocks: [],
    quickReplies: ["Ringkasan proyek saya", "Kamu bisa bantu apa saja?"],
    sources: [],
    gap: { reason: "galat_tak_terduga", detail: message.slice(0, 120) },
    trace: {
      kelas: "ambigu",
      confidence: 0,
      routerTier: "pola",
      domain: null,
      metricIds: [],
      knowledgeIds: [],
      toolNames: [],
      fallbackStage: "galat_model",
      refused: false,
      dlpRedactions: 0,
      verification: { ok: false, problems: ["galat_model"] },
      modelCalls: 0,
      model: null,
      tokensIn: 0,
      tokensOut: 0,
      costUsd: 0,
      latencyMs: 0,
      cacheHit: false,
    },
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
    return json({ code: "metode_salah", error: "Pakai POST." }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return json({ code: "tanpa_sesi", error: "Masuk dulu." }, 401);
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const message = String(body.message ?? "").trim().slice(0, 2000);
    if (!message) {
      return json({ code: "input_kosong", error: "Isi pertanyaan Anda." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData?.user) {
      return json({ code: "sesi_tidak_sah", error: "Sesi tidak sah." }, 401);
    }
    const userId = String(authData.user.id);

    // 1. Auth & keanggotaan org (role selalu diambil dari DB, tidak pernah dari body)
    const { data: members, error: memberErr } = await userClient
      .from("planner_org_members")
      .select("org_id, role")
      .eq("user_id", userId)
      .eq("status", "active");

    if (memberErr) {
      return json(pickErrorResult("keanggotaan_gagal"), 200);
    }

    const activeMembers = (members ?? []) as Array<{ org_id: string; role: string }>;
    if (activeMembers.length === 0) {
      return json({ code: "tanpa_organisasi", error: "Belum terdaftar di organisasi aktif." }, 403);
    }

    const requestedOrgId = typeof body.org_id === "string" ? body.org_id.trim() : "";
    let chosenMember: { org_id: string; role: string } | null = null;

    if (requestedOrgId) {
      chosenMember = activeMembers.find((m) => m.org_id === requestedOrgId) ?? null;
      if (!chosenMember) {
        return json({ code: "org_bukan_anggota", error: "Bukan anggota organisasi yang diminta." }, 403);
      }
    } else if (activeMembers.length === 1) {
      chosenMember = activeMembers[0];
    } else {
      // >1 org tanpa org_id → kembalikan klarifikasi dengan nama org (bukan 409)
      const orgIds = activeMembers.map((m) => m.org_id);
      const { data: orgRows } = await userClient.from("planner_organizations").select("id, name").in("id", orgIds);
      const orgNames = new Map((orgRows ?? []).map((o: { id: string; name: string }) => [o.id, o.name]));
      const multiOrgResult: AnswerResult & { trace_id: null } = {
        trace_id: null,
        text: "Anda terdaftar di lebih dari satu organisasi. Pilih organisasi mana yang ingin Anda tanyakan:",
        blocks: [
          {
            v: 1,
            type: "pertanyaan_dengan_tombol",
            question: "Pilih organisasi aktif untuk pertanyaan ini:",
            options: activeMembers.slice(0, 5).map((m, idx) => {
              const nm = orgNames.get(m.org_id) || `Organisasi ${idx + 1}`;
              return { id: m.org_id, label: nm, prompt: message, variant: idx === 0 ? "primary" : "secondary" };
            }),
          },
        ],
        quickReplies: [],
        sources: [],
        gap: null,
        trace: {
          kelas: "ambigu",
          confidence: 0.4,
          routerTier: "pola",
          domain: null,
          metricIds: [],
          knowledgeIds: [],
          toolNames: [],
          fallbackStage: "b_klarifikasi",
          refused: false,
          dlpRedactions: 0,
          verification: { ok: true, problems: [] },
          modelCalls: 0,
          model: null,
          tokensIn: 0,
          tokensOut: 0,
          costUsd: 0,
          latencyMs: 0,
          cacheHit: false,
        },
      };
      return json(multiOrgResult, 200);
    }

    const orgId = String(chosenMember.org_id);

    // 2. Peran efektif (ditegakkan di server)
    let role: AnswerRole = chosenMember.role === "owner" || chosenMember.role === "manager" ? chosenMember.role : "worker";
    let isSuperAdmin = false;
    try {
      const r = await userClient.rpc("is_super_admin");
      isSuperAdmin = r.data === true;
    } catch {
      isSuperAdmin = false;
    }
    if (isSuperAdmin) role = "super_admin";

    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const admin = serviceRoleKey
      ? createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
      : null;

    // Konfigurasi model & versi data org (parallel, lewat userClient)
    const [{ data: modelCfg }, { data: latestProj }, platformFreeChain] = await Promise.all([
      userClient.from("planner_agent_model_configs").select("primary_model").eq("org_id", orgId).maybeSingle(),
      userClient
        .from("planner_projects")
        .select("updated_at")
        .eq("org_id", orgId)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      loadPlatformFreeChainFromDb(adminClient ?? userClient),
    ]);

    const configuredPrimary = typeof modelCfg?.primary_model === "string" ? modelCfg.primary_model.trim() : "";
    const susunPrimary =
      configuredPrimary &&
      configuredPrimary.endsWith(":free") &&
      VALID_MODEL_SLUG_RE.test(configuredPrimary) &&
      !isDeprecatedFreeModel(configuredPrimary)
        ? configuredPrimary
        : platformFreeChain[0];
    const susunChain = Array.from(new Set([susunPrimary, ...platformFreeChain])).slice(0, 5);

    const page = (body.page && typeof body.page === "object" ? body.page : null) as PageContext | null;
    const refs = Array.isArray(body.refs) ? (body.refs as StructuredRef[]) : [];
    const sessionId = typeof body.session_id === "string" && UUID_RE.test(body.session_id.trim()) ? body.session_id.trim() : null;
    const historySummary = typeof body.history_summary === "string" ? body.history_summary.slice(0, 1500) : null;
    const clarificationAnswered = Boolean(body.clarification_answered);
    const readOnlyAiMode = Boolean(body.read_only);
    const wantsStream = Boolean(body.stream);

    const cacheRole: "worker" | "manager" | "owner" = role === "owner" || role === "manager" ? role : "worker";
    const dataVersion = String(latestProj?.updated_at ?? "0").slice(0, 19);

    const llm: LlmCall = async (llmReq) => {
      const modelsToTry =
        llmReq.purpose === "klasifikasi" || llmReq.purpose === "reformulasi"
          ? Array.from(new Set([...DEFAULT_FAST_FREE_MODELS, ...susunChain])).slice(0, 4)
          : susunChain;

      let lastErr = "Model gagal merespons";
      let lastModel: string | null = null;

      for (const modelId of modelsToTry) {
        lastModel = modelId;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), Math.max(2000, llmReq.timeoutMs));
        try {
          const resp = await fetch(`${supabaseUrl}/functions/v1/planner-ai-proxy`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: authHeader,
              apikey: supabaseAnonKey,
            },
            signal: ctrl.signal,
            body: JSON.stringify({
              action: "chat",
              provider: "openrouter",
              org_id: orgId,
              model: modelId,
              systemPrompt: llmReq.system,
              messages: [{ role: "user", content: llmReq.user }],
              temperature: 0.1,
              maxTokens: llmReq.maxTokens,
              json: false,
            }),
          });
          const payload = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
          if (!resp.ok) {
            lastErr = String(payload.error ?? `HTTP ${resp.status}`);
            // Jika kunci OpenRouter belum diatur sama sekali, hentikan lebih cepat
            if (resp.status === 404 && /not configured/i.test(lastErr)) {
              return { ok: false, error: lastErr, model: modelId };
            }
            continue;
          }
          const usage = (payload.usage ?? {}) as Record<string, unknown>;
          return {
            ok: true,
            text: String(payload.text ?? ""),
            model: String(payload.model ?? modelId),
            tokensIn: Math.max(0, Number(usage.prompt_tokens ?? 0) || 0),
            tokensOut: Math.max(0, Number(usage.completion_tokens ?? 0) || 0),
            costUsd: Math.max(0, Number(usage.cost_usd ?? 0) || 0),
          };
        } catch (err) {
          lastErr = err instanceof Error ? err.message : "timeout";
        } finally {
          clearTimeout(timer);
        }
      }
      return { ok: false, error: lastErr, model: lastModel };
    };

    const runPipeline = async (emit: (ev: StatusEvent) => void) => {
      const result = await answerQuestion(
        {
          message,
          role,
          orgId,
          userId,
          page,
          refs,
          historySummary,
          clarificationAnswered,
          readOnlyAiMode,
        },
        {
          now: () => new Date(),
          emit,
          searchKnowledge: (q, f) => searchKnowledge(KNOWLEDGE_INDEX, q, f, 4),
          runMetric: async (mReq) => {
            const { data, error } = await userClient.rpc("planner_ai_metric", {
              p_org_id: orgId,
              p_metric: mReq.metricId,
              p_from: mReq.period?.from ?? null,
              p_to: mReq.period?.to ?? null,
              p_project_id: mReq.projectId ?? null,
              p_limit: mReq.limit ?? 20,
            });
            if (error) {
              const denied = error.code === "42501" || /izin_ditolak/i.test(error.message ?? "");
              return {
                metricId: mReq.metricId,
                ok: false,
                rows: [],
                total: null,
                rowCount: 0,
                truncated: false,
                period: mReq.period,
                projectId: mReq.projectId,
                error: denied ? "izin_ditolak" : "galat",
              };
            }
            const obj = (data ?? {}) as Record<string, unknown>;
            const rows = Array.isArray(obj.rows) ? (obj.rows as Array<Record<string, string | number | null>>) : [];
            return {
              metricId: mReq.metricId,
              ok: true,
              rows,
              total: typeof obj.total === "number" ? obj.total : obj.total !== null && obj.total !== undefined ? Number(obj.total) : null,
              rowCount: Number(obj.row_count ?? rows.length) || 0,
              truncated: Boolean(obj.truncated),
              period: mReq.period,
              projectId: mReq.projectId,
            };
          },
          llm,
          coverage: COVERAGE_MATRIX,
          cacheGet: async (key) => {
            if (role === "super_admin" || !admin) return null;
            const { data } = await admin
              .from("planner_ai_answer_cache")
              .select("result, expires_at")
              .eq("cache_key", key)
              .eq("org_id", orgId)
              .eq("min_role", cacheRole)
              .gt("expires_at", new Date().toISOString())
              .maybeSingle();
            return (data?.result as AnswerResult | undefined) ?? null;
          },
          cacheSet: async (key, val) => {
            if (role === "super_admin" || !admin) return;
            await admin.from("planner_ai_answer_cache").upsert(
              {
                cache_key: key,
                org_id: orgId,
                min_role: cacheRole,
                result: val,
                expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
              },
              { onConflict: "cache_key" },
            );
          },
          exemplars: async (kelas: AnswerClass) => {
            const { data } = await userClient
              .from("planner_ai_exemplars")
              .select("question_redacted, metric_ids, knowledge_ids")
              .eq("org_id", orgId)
              .eq("kelas", kelas)
              .order("created_at", { ascending: false })
              .limit(2);
            return (data ?? []).map((row: { question_redacted: string; metric_ids?: string[]; knowledge_ids?: string[] }) => {
              const used = [...(row.metric_ids ?? []), ...(row.knowledge_ids ?? [])].join(", ") || "panduan";
              return `Pertanyaan: ${row.question_redacted} → memakai: ${used}`;
            });
          },
          allowedIds: new Set<string>([orgId.toLowerCase(), ...(page?.entityId ? [page.entityId.toLowerCase()] : [])]),
          dataVersion,
          knowledgeVersion: KNOWLEDGE_VERSION,
        },
      );

      // 5. Simpan jejak terstruktur (best-effort via service_role server setelah auth/org terverifikasi, redaksi rahasia + PII terlebih dulu)
      let traceId: string | null = null;
      try {
        const cleanText = (s: string) => redactPii(redactSecrets(s).text).text;
        const redactedQ = cleanText(message).slice(0, 300);
        const { data: ins } = admin
          ? await admin
              .from("planner_ai_answer_traces")
              .insert({
                org_id: orgId,
                user_id: userId,
                session_id: sessionId,
                question_redacted: redactedQ,
                kelas: result.trace.kelas,
                confidence: result.trace.confidence,
                router_tier: result.trace.routerTier,
                domain: result.trace.domain,
                metric_ids: result.trace.metricIds,
                knowledge_ids: result.trace.knowledgeIds,
                tool_names: result.trace.toolNames,
                fallback_stage: result.trace.fallbackStage,
                refused: result.trace.refused,
                dlp_redactions: result.trace.dlpRedactions,
                verification_ok: result.trace.verification.ok,
                verification_problems: result.trace.verification.problems,
                model_calls: result.trace.modelCalls,
                model: result.trace.model,
                tokens_in: result.trace.tokensIn,
                tokens_out: result.trace.tokensOut,
                cost_usd: result.trace.costUsd,
                latency_ms: result.trace.latencyMs,
                cache_hit: result.trace.cacheHit,
                gap_reason: result.gap?.reason ?? null,
                gap_detail: result.gap?.detail ? cleanText(result.gap.detail).slice(0, 200) : null,
              })
              .select("id")
              .maybeSingle()
          : { data: null };
        if (ins?.id) traceId = String(ins.id);
        if (admin) {
          await logAuditEventServer(admin, {
            orgId,
            aktor: "ai",
            aktorId: userId,
            aksi: "ai.answer_generated",
            entitas: "planner_ai_answer_traces",
            entitasId: traceId ?? sessionId ?? orgId,
            nilaiSesudah: {
              kelas: result.trace.kelas,
              router_tier: result.trace.routerTier,
              domain: result.trace.domain,
              refused: result.trace.refused,
              model: result.trace.model,
            },
            sumber: "chat",
            sesiId: sessionId,
            hasil: result.trace.refused ? "ditolak" : "berhasil",
            catatan: `Mesin Jawab (${result.trace.kelas})`,
          });
        }
      } catch {
        // Best-effort telemetry
      }

      return { ...result, trace_id: traceId };
    };

    if (!wantsStream) {
      const out = await runPipeline(() => undefined);
      return json(out, 200);
    }

    const enc = new TextEncoder();
    const streamBody = new ReadableStream({
      async start(controller) {
        const sendEvent = (event: string, data: unknown) => {
          controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        };
        try {
          const out = await runPipeline((ev) => sendEvent("status", ev));
          sendEvent("hasil", out);
        } catch (err) {
          sendEvent("hasil", pickErrorResult(err instanceof Error ? err.message : "unknown"));
        } finally {
          controller.close();
        }
      },
    });

    return new Response(streamBody, {
      status: 200,
      headers: {
        ...CORS,
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (err) {
    return json(pickErrorResult(err instanceof Error ? err.message : "unknown"), 200);
  }
});
