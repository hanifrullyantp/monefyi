import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { openSecret, redactSecrets, sealSecret } from "../_shared/channel/channelGate.ts";
import { handleCorsPreflightRequest, jsonResponse } from "../_shared/cors.ts";
import {
  DEFAULT_MODEL_FALLBACK_CHAIN,
  isReasoningFreeModel,
} from "../_shared/agent/freeModels.ts";

const VALID_PROVIDERS = ["openrouter", "gemini", "groq", "anthropic", "openai"] as const;
type AIProviderId = (typeof VALID_PROVIDERS)[number];

let cachedPlatformFreeChain: { at: number; models: string[] } | null = null;
async function loadPlatformFreeChainFromDb(
  admin: ReturnType<typeof createClient>,
): Promise<string[]> {
  if (cachedPlatformFreeChain && Date.now() - cachedPlatformFreeChain.at < 60_000) {
    return [...cachedPlatformFreeChain.models];
  }
  const fallback = [...DEFAULT_MODEL_FALLBACK_CHAIN];
  try {
    const { data, error } = await admin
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

const DEFAULT_MODELS: Record<AIProviderId, string> = {
  openrouter: DEFAULT_MODEL_FALLBACK_CHAIN[0],
  gemini: "gemini-2.5-flash",
  groq: "llama-3.3-70b-versatile",
  anthropic: "claude-3-5-haiku-latest",
  openai: "gpt-4o-mini",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USD_TO_IDR_RATE = 16_500;
const FALLBACK_SUPER_ADMIN_EMAIL = "hanif.rullyant@gmail.com";

const GEMINI_MODEL_FALLBACKS = ["gemini-2.5-flash", "gemini-3.5-flash-lite", "gemini-2.5-pro"];
const PROVIDER_TIMEOUT_MS = 45_000;

const OPENAI_COMPAT_CONFIGS: Partial<
  Record<AIProviderId, { url: string; extraHeaders?: Record<string, string> }>
> = {
  openrouter: {
    url: "https://openrouter.ai/api/v1/chat/completions",
    extraHeaders: {
      "HTTP-Referer": "https://froyek.com",
      "X-Title": "Froyek",
    },
  },
  groq: {
    url: "https://api.groq.com/openai/v1/chat/completions",
  },
  openai: {
    url: "https://api.openai.com/v1/chat/completions",
  },
};

type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

type ChatMessageContent = string | ChatContentPart[];

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: ChatMessageContent;
}

interface UsageMetrics {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  cost_usd: number;
}

class UpstreamProviderError extends Error {
  constructor(
    public readonly upstreamStatus: number,
    message: string,
  ) {
    super(message);
    this.name = "UpstreamProviderError";
  }
}

function parseProvider(raw: unknown): AIProviderId | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().toLowerCase();
  return (VALID_PROVIDERS as readonly string[]).includes(normalized)
    ? (normalized as AIProviderId)
    : null;
}

function maskKeyHint(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length <= 6) return "••••";
  if (trimmed.length <= 11) return `••••${trimmed.slice(-2)}`;
  return `${trimmed.slice(0, 3)}...${trimmed.slice(-4)}`;
}

function sanitizeError(raw: string, secrets: string[]): string {
  let out = redactSecrets(raw, secrets);
  out = out
    .replace(/\b(sk-[A-Za-z0-9_-]{8,})\b/g, "[rahasia]")
    .replace(/\b(AIza[A-Za-z0-9_-]{8,})\b/g, "[rahasia]")
    .replace(/\b(gsk_[A-Za-z0-9_-]{8,})\b/g, "[rahasia]")
    .replace(/(Bearer\s+)[A-Za-z0-9._-]{8,}/gi, "$1[rahasia]");
  return out.slice(0, 400);
}

function normalizeApiKey(raw: string): string {
  let out = raw.trim();
  if (
    (out.startsWith('"') && out.endsWith('"')) ||
    (out.startsWith("'") && out.endsWith("'"))
  ) {
    out = out.slice(1, -1).trim();
  }
  if (/^bearer\s+/i.test(out)) {
    out = out.replace(/^bearer\s+/i, "").trim();
  }
  if (
    (out.startsWith('"') && out.endsWith('"')) ||
    (out.startsWith("'") && out.endsWith("'"))
  ) {
    out = out.slice(1, -1).trim();
  }
  return out;
}

function validateOpenRouterKeyFormat(apiKey: string): string | null {
  if (!apiKey.startsWith("sk-or-")) {
    return `Format kunci OpenRouter tidak valid (${apiKey.length} karakter, hint: ${maskKeyHint(apiKey)}). Kunci OpenRouter asli diawali sk-or-v1-... (±73 karakter) — pastikan browser tidak mengisi otomatis field password.`;
  }
  if (apiKey.length < 24) {
    return `Kunci OpenRouter terlalu pendek (${apiKey.length} karakter, hint: ${maskKeyHint(apiKey)}). Salin ulang kunci penuh dari openrouter.ai/keys.`;
  }
  return null;
}

function resolveEncryptionKey(): string {
  return (Deno.env.get("AI_SECRET_KEY") ?? Deno.env.get("CHANNEL_SECRET_KEY") ?? "").trim();
}

type KeySourceKind =
  | "platform_super_admin"
  | "platform_env"
  | "user"
  | "org_owner"
  | "none";

interface ResolvedOpenRouterKey {
  source: KeySourceKind;
  apiKey: string | null;
  keyHint: string | null;
  ownerUserId: string | null;
  decryptError?: string;
}

// deno-lint-ignore no-explicit-any
async function fetchSuperAdminEmailSet(admin: any): Promise<Set<string>> {
  const emails = new Set<string>([FALLBACK_SUPER_ADMIN_EMAIL]);
  try {
    const { data } = await admin
      .from("app_super_admins")
      .select("email, email_verified")
      .eq("email_verified", true);
    for (const row of data ?? []) {
      const email = String((row as { email?: unknown }).email ?? "").trim().toLowerCase();
      if (email) emails.add(email);
    }
  } catch {
    // Fallback email tetap aktif jika tabel belum terbaca
  }
  return emails;
}

// deno-lint-ignore no-explicit-any
async function isCallerSuperAdmin(userClient: any, admin: any, user: { email?: string | null; email_confirmed_at?: string | null }): Promise<boolean> {
  try {
    const { data, error } = await userClient.rpc("is_super_admin");
    if (!error && typeof data === "boolean") return data;
  } catch {
    // Fallback check di bawah
  }
  const email = String(user?.email ?? "").trim().toLowerCase();
  if (!email || !user?.email_confirmed_at) return false;
  const set = await fetchSuperAdminEmailSet(admin);
  return set.has(email);
}

// deno-lint-ignore no-explicit-any
async function resolveOpenRouterKey(
  // deno-lint-ignore no-explicit-any
  admin: any,
  opts: { userId: string; orgId: string | null; secretKey: string; secrets: string[] },
): Promise<ResolvedOpenRouterKey> {
  const { data: rows, error: selErr } = await admin
    .from("planner_user_ai_secrets")
    .select("user_id, ciphertext, key_hint, updated_at")
    .eq("provider", "openrouter")
    .order("updated_at", { ascending: false })
    .limit(30);

  if (selErr) {
    throw new Error(sanitizeError(selErr.message, opts.secrets));
  }

  const allRows = (rows ?? []) as Array<{
    user_id?: string | null;
    ciphertext?: string | null;
    key_hint?: string | null;
  }>;

  const tryDecryptRow = async (
    row: { user_id?: string | null; ciphertext?: string | null; key_hint?: string | null },
    source: KeySourceKind,
  ): Promise<ResolvedOpenRouterKey> => {
    if (!row?.ciphertext) {
      return { source: "none", apiKey: null, keyHint: null, ownerUserId: null };
    }
    if (!opts.secretKey) {
      return {
        source,
        apiKey: null,
        keyHint: typeof row.key_hint === "string" ? row.key_hint : null,
        ownerUserId: row.user_id ? String(row.user_id) : null,
        decryptError: "Server encryption key is not configured",
      };
    }
    try {
      const apiKey = normalizeApiKey(await openSecret(String(row.ciphertext), opts.secretKey));
      if (!apiKey) {
        return {
          source,
          apiKey: null,
          keyHint: typeof row.key_hint === "string" ? row.key_hint : null,
          ownerUserId: row.user_id ? String(row.user_id) : null,
          decryptError: "Stored AI key is empty",
        };
      }
      opts.secrets.push(apiKey);
      return {
        source,
        apiKey,
        keyHint: maskKeyHint(apiKey),
        ownerUserId: row.user_id ? String(row.user_id) : null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        source,
        apiKey: null,
        keyHint: typeof row.key_hint === "string" ? row.key_hint : null,
        ownerUserId: row.user_id ? String(row.user_id) : null,
        decryptError: `Failed to decrypt stored AI key (${sanitizeError(msg, opts.secrets)})`,
      };
    }
  };

  // Prioritas 1: Kunci OpenRouter terpusat milik Super Admin
  const superAdminEmails = await fetchSuperAdminEmailSet(admin);
  for (const row of allRows) {
    const uid = String(row.user_id ?? "").trim();
    if (!uid || !row.ciphertext) continue;
    try {
      const { data: userRes } = await admin.auth.admin.getUserById(uid);
      const email = String(userRes?.user?.email ?? "").trim().toLowerCase();
      if (email && superAdminEmails.has(email) && userRes?.user?.email_confirmed_at) {
        return await tryDecryptRow(row, "platform_super_admin");
      }
    } catch {
      // Lanjutkan ke baris berikutnya
    }
  }

  // Prioritas 2: Environment secret OPENROUTER_API_KEY
  const envKey = normalizeApiKey(Deno.env.get("OPENROUTER_API_KEY") ?? "");
  if (envKey) {
    opts.secrets.push(envKey);
    return {
      source: "platform_env",
      apiKey: envKey,
      keyHint: maskKeyHint(envKey),
      ownerUserId: null,
    };
  }

  // Prioritas 3: Kunci pribadi milik pemanggil
  const selfRow = allRows.find((r) => String(r.user_id ?? "") === opts.userId);
  if (selfRow?.ciphertext) {
    return await tryDecryptRow(selfRow, "user");
  }

  // Prioritas 4: Fallback kunci owner organisasi bila diminta org_id
  if (opts.orgId && UUID_RE.test(opts.orgId)) {
    const { data: callerMember } = await admin
      .from("planner_org_members")
      .select("role")
      .eq("org_id", opts.orgId)
      .eq("user_id", opts.userId)
      .eq("status", "active")
      .maybeSingle();
    if (callerMember) {
      const { data: owners } = await admin
        .from("planner_org_members")
        .select("user_id")
        .eq("org_id", opts.orgId)
        .eq("role", "owner")
        .eq("status", "active");
      const ownerIds = new Set((owners ?? []).map((o: { user_id?: unknown }) => String(o.user_id ?? "")).filter(Boolean));
      const ownerRow = allRows.find((r) => ownerIds.has(String(r.user_id ?? "")) && r.ciphertext);
      if (ownerRow) {
        return await tryDecryptRow(ownerRow, "org_owner");
      }
    }
  }

  return { source: "none", apiKey: null, keyHint: null, ownerUserId: null };
}

// deno-lint-ignore no-explicit-any
async function inferTenantId(admin: any, userId: string, requestedOrgId: string | null): Promise<string | null> {
  if (requestedOrgId && UUID_RE.test(requestedOrgId)) return requestedOrgId;
  try {
    const { data } = await admin
      .from("planner_org_members")
      .select("org_id")
      .eq("user_id", userId)
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const orgId = data?.org_id ? String(data.org_id) : null;
    return orgId && UUID_RE.test(orgId) ? orgId : null;
  } catch {
    return null;
  }
}

async function recordAiUsageLog(
  // deno-lint-ignore no-explicit-any
  admin: any,
  params: {
    userId: string;
    tenantId: string | null;
    commandSessionId?: string | null;
    provider: string;
    model: string;
    success: boolean;
    responseTimeMs: number;
    promptTokens?: number;
    completionTokens?: number;
    costUsd?: number;
    errorMessage?: string | null;
    secrets: string[];
  },
): Promise<void> {
  try {
    const resolvedTenantId = await inferTenantId(admin, params.userId, params.tenantId);
    const cleanErr = params.errorMessage
      ? sanitizeError(params.errorMessage, params.secrets).slice(0, 500)
      : null;
    await admin.from("ai_usage_logs").insert({
      user_id: params.userId,
      tenant_id: resolvedTenantId,
      command_session_id: params.commandSessionId && UUID_RE.test(params.commandSessionId)
        ? params.commandSessionId
        : null,
      provider: params.provider,
      model: params.model,
      success: params.success,
      response_time_ms: Math.max(0, Math.round(params.responseTimeMs)),
      prompt_tokens: Math.max(0, Math.trunc(params.promptTokens ?? 0)),
      completion_tokens: Math.max(0, Math.trunc(params.completionTokens ?? 0)),
      cost_usd: Number(Math.max(0, params.costUsd ?? 0).toFixed(6)),
      error_message: cleanErr,
    });
  } catch {
    // Best-effort logging: jangan menggagalkan respons utama
  }
}

function toWibDateKey(isoStr: string): string {
  const ms = Date.parse(isoStr);
  if (!Number.isFinite(ms)) return isoStr.slice(0, 10);
  const wib = new Date(ms + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

async function readProviderError(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string }; message?: string };
    return String(parsed?.error?.message || parsed?.message || text.slice(0, 250) || res.statusText);
  } catch {
    return text.slice(0, 250) || res.statusText;
  }
}

async function callOpenAICompatible(opts: {
  url: string;
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  temperature: number;
  maxTokens: number;
  jsonMode: boolean;
  extraHeaders?: Record<string, string>;
  signal: AbortSignal;
}): Promise<{ text: string; usage: UsageMetrics; model?: string }> {
  const isOpenRouterFreeReasoning = opts.url.includes("openrouter.ai") && isReasoningFreeModel(opts.model);
  const safeMaxTokens = isOpenRouterFreeReasoning
    ? Math.max(opts.maxTokens, opts.jsonMode ? 2500 : 1024)
    : opts.maxTokens;

  const sendReq = (useJsonFormat: boolean, useMinimalReasoning: boolean) =>
    fetch(opts.url, {
      method: "POST",
      signal: opts.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.apiKey}`,
        ...(opts.extraHeaders ?? {}),
      },
      body: JSON.stringify({
        model: opts.model,
        messages: opts.messages,
        temperature: opts.temperature,
        max_tokens: safeMaxTokens,
        ...(useMinimalReasoning ? { reasoning: { effort: "minimal" } } : {}),
        ...(useJsonFormat ? { response_format: { type: "json_object" } } : {}),
      }),
    });

  let useMinimalReasoning = isOpenRouterFreeReasoning;
  let res = await sendReq(opts.jsonMode, useMinimalReasoning);
  if (!res.ok && useMinimalReasoning && (res.status === 400 || res.status === 422)) {
    useMinimalReasoning = false;
    res = await sendReq(opts.jsonMode, false);
  }
  if (!res.ok && opts.jsonMode && (res.status === 400 || res.status === 422)) {
    res = await sendReq(false, useMinimalReasoning);
  }
  if (!res.ok) {
    throw new UpstreamProviderError(res.status, `${res.status}: ${await readProviderError(res)}`);
  }
  const data = (await res.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: unknown } }>;
    usage?: {
      prompt_tokens?: unknown;
      completion_tokens?: unknown;
      total_tokens?: unknown;
      cost?: unknown;
      total_cost?: unknown;
    };
  };
  const rawContent = data?.choices?.[0]?.message?.content;
  const text = typeof rawContent === "string"
    ? rawContent
    : Array.isArray(rawContent)
    ? rawContent.map((c: { text?: unknown }) => (typeof c?.text === "string" ? c.text : "")).join("")
    : "";
  if (!text.length) {
    throw new UpstreamProviderError(502, "Empty response from AI provider");
  }
  const promptTokens = Math.max(0, Number(data?.usage?.prompt_tokens ?? 0) || 0);
  const completionTokens = Math.max(0, Number(data?.usage?.completion_tokens ?? 0) || 0);
  const totalTokens = Math.max(promptTokens + completionTokens, Number(data?.usage?.total_tokens ?? 0) || 0);
  const costUsd = Math.max(0, Number(data?.usage?.cost ?? data?.usage?.total_cost ?? 0) || 0);
  return {
    text,
    model: typeof data?.model === "string" && data.model.trim() ? data.model.trim() : opts.model,
    usage: {
      prompt_tokens: Math.trunc(promptTokens),
      completion_tokens: Math.trunc(completionTokens),
      total_tokens: Math.trunc(totalTokens),
      cost_usd: Number(costUsd.toFixed(6)),
    },
  };
}

async function callAnthropic(opts: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  temperature: number;
  maxTokens: number;
  signal: AbortSignal;
}): Promise<string> {
  // Server-side Anthropic call — never send anthropic-dangerous-direct-browser-access.
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal: opts.signal,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": opts.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: opts.model,
      ...(opts.systemPrompt ? { system: opts.systemPrompt } : {}),
      messages: opts.messages,
      temperature: Math.min(1, Math.max(0, opts.temperature)),
      max_tokens: opts.maxTokens,
    }),
  });
  if (!res.ok) {
    throw new UpstreamProviderError(res.status, `${res.status}: ${await readProviderError(res)}`);
  }
  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = data?.content?.find((c) => c.type === "text")?.text;
  if (typeof text !== "string" || !text.length) {
    throw new UpstreamProviderError(502, "Empty response from Anthropic");
  }
  return text;
}

async function callGeminiOnce(opts: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  temperature: number;
  maxTokens: number;
  jsonMode: boolean;
  signal: AbortSignal;
}): Promise<string> {
  const contents = opts.messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}:generateContent`,
    {
      method: "POST",
      signal: opts.signal,
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": opts.apiKey,
      },
      body: JSON.stringify({
        ...(opts.systemPrompt ? { systemInstruction: { parts: [{ text: opts.systemPrompt }] } } : {}),
        contents,
        generationConfig: {
          temperature: opts.temperature,
          maxOutputTokens: opts.maxTokens,
          ...(opts.jsonMode ? { responseMimeType: "application/json" } : {}),
        },
      }),
    },
  );
  if (!res.ok) {
    throw new UpstreamProviderError(res.status, `${res.status}: ${await readProviderError(res)}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text) {
    throw new UpstreamProviderError(502, "Empty response from Gemini");
  }
  return text;
}

function shouldRetryGeminiModel(status: number, msg: string): boolean {
  return status === 503 || status === 404 || /overloaded|unavailable|no longer available|not found/i.test(msg);
}

async function callGemini(opts: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  temperature: number;
  maxTokens: number;
  jsonMode: boolean;
  signal: AbortSignal;
}): Promise<{ text: string; usedModel: string }> {
  const candidates = [opts.model, ...GEMINI_MODEL_FALLBACKS.filter((m) => m !== opts.model)];
  let lastError: unknown = new UpstreamProviderError(502, "Failed to reach Gemini");

  for (const candidate of candidates) {
    try {
      const text = await callGeminiOnce({ ...opts, model: candidate });
      return { text, usedModel: candidate };
    } catch (err) {
      lastError = err;
      if (err instanceof UpstreamProviderError && shouldRetryGeminiModel(err.upstreamStatus, err.message)) {
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

function contentToPlainText(content: ChatMessageContent): string {
  if (typeof content === "string") return content;
  return content
    .map((p) => (p.type === "text" ? p.text : `[image:${p.image_url.url.slice(0, 64)}]`))
    .join("\n");
}

function normalizeMessages(
  rawSystemPrompt: unknown,
  rawMessages: unknown,
): {
  ok: true;
  systemPrompt: string;
  convoMessages: Array<{ role: "user" | "assistant"; content: string }>;
  fullMessages: ChatMessage[];
} | { ok: false; error: string } {
  const systemParts: string[] = [];
  if (typeof rawSystemPrompt === "string" && rawSystemPrompt.trim()) {
    systemParts.push(rawSystemPrompt.trim());
  }

  if (rawMessages !== undefined && !Array.isArray(rawMessages)) {
    return { ok: false, error: "messages must be an array" };
  }

  const convoMessages: Array<{ role: "user" | "assistant"; content: string }> = [];
  const rawConvoMessages: ChatMessage[] = [];
  for (const entry of Array.isArray(rawMessages) ? rawMessages : []) {
    if (!entry || typeof entry !== "object") {
      return { ok: false, error: "Each message must be an object" };
    }
    const role = (entry as { role?: unknown }).role;
    const rawContent = (entry as { content?: unknown }).content;
    let parsedContent: ChatMessageContent;
    if (typeof rawContent === "string") {
      parsedContent = rawContent;
    } else if (Array.isArray(rawContent) && rawContent.length > 0 && rawContent.length <= 6) {
      const parts: ChatContentPart[] = [];
      for (const part of rawContent) {
        if (!part || typeof part !== "object") {
          return { ok: false, error: "Invalid message content part" };
        }
        const pObj = part as Record<string, unknown>;
        if (pObj.type === "text" && typeof pObj.text === "string") {
          parts.push({ type: "text", text: pObj.text });
        } else if (
          pObj.type === "image_url" &&
          pObj.image_url &&
          typeof pObj.image_url === "object" &&
          typeof (pObj.image_url as { url?: unknown }).url === "string"
        ) {
          const url = String((pObj.image_url as { url: string }).url).trim();
          if (!/^https?:\/\/|^data:image\/(png|jpeg|jpg|webp);base64,/i.test(url)) {
            return { ok: false, error: "Invalid image_url format" };
          }
          parts.push({ type: "image_url", image_url: { url } });
        } else {
          return { ok: false, error: "Unsupported message content part" };
        }
      }
      parsedContent = parts;
    } else {
      return { ok: false, error: "Each message content must be a string or valid multimodal array" };
    }

    if (role === "system") {
      const txt = contentToPlainText(parsedContent).trim();
      if (txt) systemParts.push(txt);
    } else if (role === "user" || role === "assistant") {
      convoMessages.push({ role, content: contentToPlainText(parsedContent) });
      rawConvoMessages.push({ role, content: parsedContent });
    } else {
      return { ok: false, error: "Invalid message role" };
    }
  }

  if (convoMessages.length === 0) {
    return { ok: false, error: "At least one user or assistant message is required" };
  }

  const systemPrompt = systemParts.join("\n\n");
  const fullMessages: ChatMessage[] = [
    ...(systemPrompt ? [{ role: "system" as const, content: systemPrompt }] : []),
    ...rawConvoMessages,
  ];
  return { ok: true, systemPrompt, convoMessages, fullMessages };
}

serve(async (req) => {
  const corsResponse = handleCorsPreflightRequest(req);
  if (corsResponse) return corsResponse;

  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Method not allowed" }, 405);
  }

  const secrets: string[] = [];

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse(req, { error: "Server configuration incomplete" }, 503);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!authHeader.toLowerCase().startsWith("bearer ") || !token) {
      return jsonResponse(req, { error: "Unauthorized" }, 401);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: authData, error: authErr } = await userClient.auth.getUser(token);
    if (authErr || !authData?.user) {
      return jsonResponse(req, { error: "Unauthorized" }, 401);
    }
    const user = authData.user;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse(req, { error: "Invalid JSON body" }, 400);
    }

    const payload = body as Record<string, unknown>;
    const action = typeof payload.action === "string" ? payload.action.trim() : "";
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });
    const requestedOrgId = typeof payload.org_id === "string" && payload.org_id.trim()
      ? payload.org_id.trim()
      : null;
    const commandSessionId = typeof payload.command_session_id === "string" && payload.command_session_id.trim()
      ? payload.command_session_id.trim()
      : null;
    const isSuperAdmin = await isCallerSuperAdmin(userClient, admin, user);

    if (action === "status") {
      const { data: rows, error: selErr } = await admin
        .from("planner_user_ai_secrets")
        .select("provider, key_hint")
        .eq("user_id", user.id);

      if (selErr) {
        console.error("planner-ai-proxy status error:", sanitizeError(selErr.message, secrets));
        return jsonResponse(req, { error: "Failed to load AI key status" }, 500);
      }

      const providers: string[] = [];
      const hints: Record<string, string> = {};
      for (const row of rows ?? []) {
        const provider = parseProvider((row as { provider?: unknown }).provider);
        if (!provider) continue;
        providers.push(provider);
        hints[provider] = String((row as { key_hint?: unknown }).key_hint ?? "");
      }

      const resolvedOr = await resolveOpenRouterKey(admin, {
        userId: user.id,
        orgId: requestedOrgId,
        secretKey: resolveEncryptionKey(),
        secrets,
      });
      const platformOpenRouterConfigured =
        resolvedOr.source === "platform_super_admin" || resolvedOr.source === "platform_env";
      if (resolvedOr.source !== "none") {
        if (!providers.includes("openrouter")) {
          providers.push("openrouter");
        }
        if (platformOpenRouterConfigured && !isSuperAdmin) {
          hints.openrouter = "Pusat (Super Admin)";
        } else if (!hints.openrouter && resolvedOr.keyHint) {
          hints.openrouter = resolvedOr.keyHint;
        }
      }

      return jsonResponse(req, {
        ok: true,
        providers,
        hints,
        configuredProviders: providers,
        keyHints: hints,
        keySource: { openrouter: resolvedOr.source },
        platformOpenRouterConfigured,
        isSuperAdmin,
      });
    }

    if (action === "set_key") {
      const provider = parseProvider(payload.provider);
      if (!provider) {
        return jsonResponse(req, { error: "Invalid provider" }, 400);
      }

      const rawKey = typeof payload.apiKey === "string"
        ? payload.apiKey
        : typeof payload.api_key === "string"
        ? payload.api_key
        : "";
      const apiKey = normalizeApiKey(rawKey);
      if (apiKey) secrets.push(apiKey);

      if (!apiKey || apiKey.length > 1024) {
        return jsonResponse(req, { error: "Valid non-empty apiKey is required" }, 400);
      }
      if (provider === "openrouter") {
        const formatErr = validateOpenRouterKeyFormat(apiKey);
        if (formatErr) {
          return jsonResponse(req, { error: formatErr }, 400);
        }
      }

      const secretKey = resolveEncryptionKey();
      if (!secretKey) {
        return jsonResponse(req, { error: "Server encryption key is not configured" }, 503);
      }
      secrets.push(secretKey);

      const hint = maskKeyHint(apiKey);
      const ciphertext = await sealSecret(apiKey, secretKey);

      const { error: upsertErr } = await admin
        .from("planner_user_ai_secrets")
        .upsert(
          {
            user_id: user.id,
            provider,
            ciphertext,
            key_hint: hint,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,provider" },
        );

      if (upsertErr) {
        console.error("planner-ai-proxy set_key error:", sanitizeError(upsertErr.message, secrets));
        return jsonResponse(req, { error: "Failed to save encrypted AI key" }, 500);
      }

      return jsonResponse(req, { ok: true, provider, hint });
    }

    if (action === "delete_key") {
      const provider = parseProvider(payload.provider);
      if (!provider) {
        return jsonResponse(req, { error: "Invalid provider" }, 400);
      }

      const { error: delErr } = await admin
        .from("planner_user_ai_secrets")
        .delete()
        .eq("user_id", user.id)
        .eq("provider", provider);

      if (delErr) {
        console.error("planner-ai-proxy delete_key error:", sanitizeError(delErr.message, secrets));
        return jsonResponse(req, { error: "Failed to delete AI key" }, 500);
      }

      return jsonResponse(req, { ok: true, provider });
    }

    if (action === "chat") {
      const provider = parseProvider(payload.provider);
      if (!provider) {
        return jsonResponse(req, { error: "Invalid provider" }, 400);
      }

      const secretKey = resolveEncryptionKey();
      if (!secretKey) {
        return jsonResponse(req, { error: "Server encryption key is not configured" }, 503);
      }
      secrets.push(secretKey);

      const normalized = normalizeMessages(payload.systemPrompt, payload.messages);
      if (!normalized.ok) {
        return jsonResponse(req, { error: normalized.error }, 400);
      }

      const rawModel = typeof payload.model === "string" ? payload.model.trim() : "";
      if (rawModel && (rawModel.length > 200 || /[\s?#]/.test(rawModel))) {
        return jsonResponse(req, { error: "Invalid model identifier" }, 400);
      }
      const platformFreeChain = provider === "openrouter"
        ? await loadPlatformFreeChainFromDb(admin)
        : [...DEFAULT_MODEL_FALLBACK_CHAIN];
      let model = rawModel || (provider === "openrouter" ? platformFreeChain[0] : DEFAULT_MODELS[provider]);

      const rawTemp = typeof payload.temperature === "number" && Number.isFinite(payload.temperature)
        ? payload.temperature
        : 0.35;
      const temperature = Math.min(2, Math.max(0, rawTemp));

      const rawMaxTokens = typeof payload.maxTokens === "number" && Number.isFinite(payload.maxTokens)
        ? Math.floor(payload.maxTokens)
        : 4096;
      const maxTokens = Math.min(16384, Math.max(1, rawMaxTokens));
      const jsonMode = Boolean(payload.json);

      let apiKey = "";
      let keySource: KeySourceKind = "user";

      if (provider === "openrouter") {
        const resolvedOr = await resolveOpenRouterKey(admin, {
          userId: user.id,
          orgId: requestedOrgId,
          secretKey,
          secrets,
        });
        if (resolvedOr.decryptError) {
          console.error("planner-ai-proxy decrypt error:", resolvedOr.decryptError);
          return jsonResponse(req, { error: "Failed to decrypt stored AI key" }, 500);
        }
        if (!resolvedOr.apiKey || resolvedOr.source === "none") {
          return jsonResponse(req, { error: "API key for this provider is not configured" }, 404);
        }
        apiKey = resolvedOr.apiKey;
        keySource = resolvedOr.source;

        const isSharedPlatform = keySource === "platform_super_admin" || keySource === "platform_env";
        if ((keySource === "org_owner" || (isSharedPlatform && !isSuperAdmin)) && !model.endsWith(":free")) {
          if (!rawModel) {
            model = platformFreeChain[0];
          } else {
            return jsonResponse(
              req,
              {
                error: keySource === "org_owner"
                  ? "Hanya model gratis yang boleh dipakai dengan kunci organisasi"
                  : "Akun OpenRouter pusat saat ini hanya mengizinkan model gratis (:free).",
              },
              403,
            );
          }
        }

        const formatErr = validateOpenRouterKeyFormat(apiKey);
        if (formatErr) {
          return jsonResponse(req, { error: formatErr }, 400);
        }
      } else {
        // Non-OpenRouter providers: user's own key, or active org owner fallback.
        let { data: secretRow, error: selErr } = await admin
          .from("planner_user_ai_secrets")
          .select("ciphertext")
          .eq("user_id", user.id)
          .eq("provider", provider)
          .maybeSingle();

        if (selErr) {
          console.error("planner-ai-proxy lookup error:", sanitizeError(selErr.message, secrets));
          return jsonResponse(req, { error: "Failed to load AI key" }, 500);
        }

        if (!secretRow?.ciphertext && requestedOrgId && UUID_RE.test(requestedOrgId)) {
          const { data: callerMember } = await admin
            .from("planner_org_members")
            .select("role")
            .eq("org_id", requestedOrgId)
            .eq("user_id", user.id)
            .eq("status", "active")
            .maybeSingle();
          if (callerMember) {
            const { data: owners } = await admin
              .from("planner_org_members")
              .select("user_id")
              .eq("org_id", requestedOrgId)
              .eq("role", "owner")
              .eq("status", "active");
            const ownerIds = (owners ?? []).map((o: { user_id?: unknown }) => String(o.user_id ?? "")).filter(Boolean);
            if (ownerIds.length > 0) {
              const { data: ownerSecret, error: ownerErr } = await admin
                .from("planner_user_ai_secrets")
                .select("ciphertext")
                .in("user_id", ownerIds)
                .eq("provider", provider)
                .limit(1)
                .maybeSingle();
              if (!ownerErr && ownerSecret?.ciphertext) {
                secretRow = ownerSecret;
                keySource = "org_owner";
              }
            }
          }
        }

        if (!secretRow?.ciphertext) {
          return jsonResponse(req, { error: "API key for this provider is not configured" }, 404);
        }

        try {
          apiKey = normalizeApiKey(await openSecret(String(secretRow.ciphertext), secretKey));
        } catch (decryptErr) {
          const msg = decryptErr instanceof Error ? decryptErr.message : String(decryptErr);
          console.error("planner-ai-proxy decrypt error:", sanitizeError(msg, secrets));
          return jsonResponse(req, { error: "Failed to decrypt stored AI key" }, 500);
        }
        if (!apiKey) {
          return jsonResponse(req, { error: "Stored AI key is empty" }, 500);
        }
        secrets.push(apiKey);
      }

      const ctrl = new AbortController();
      const timerId = setTimeout(() => ctrl.abort(), PROVIDER_TIMEOUT_MS);

      const startedAt = Date.now();
      try {
        let text = "";
        let usedModel = model;
        let usage: UsageMetrics = {
          prompt_tokens: 0,
          completion_tokens: 0,
          total_tokens: 0,
          cost_usd: 0,
        };

        const openAICompat = OPENAI_COMPAT_CONFIGS[provider];
        if (openAICompat) {
          const openRes = await callOpenAICompatible({
            url: openAICompat.url,
            apiKey,
            model,
            messages: normalized.fullMessages,
            temperature,
            maxTokens,
            jsonMode,
            extraHeaders: openAICompat.extraHeaders,
            signal: ctrl.signal,
          });
          text = openRes.text;
          if (openRes.model) usedModel = openRes.model;
          usage = openRes.usage;
        } else if (provider === "gemini") {
          const gemRes = await callGemini({
            apiKey,
            model,
            systemPrompt: normalized.systemPrompt,
            messages: normalized.convoMessages,
            temperature,
            maxTokens,
            jsonMode,
            signal: ctrl.signal,
          });
          text = gemRes.text;
          usedModel = gemRes.usedModel;
        } else if (provider === "anthropic") {
          text = await callAnthropic({
            apiKey,
            model,
            systemPrompt: normalized.systemPrompt,
            messages: normalized.convoMessages,
            temperature,
            maxTokens,
            signal: ctrl.signal,
          });
        }

        const latencyMs = Math.max(0, Date.now() - startedAt);
        await recordAiUsageLog(admin, {
          userId: user.id,
          tenantId: requestedOrgId,
          commandSessionId,
          provider,
          model: usedModel,
          success: true,
          responseTimeMs: latencyMs,
          promptTokens: usage.prompt_tokens,
          completionTokens: usage.completion_tokens,
          costUsd: usage.cost_usd,
          secrets,
        });

        return jsonResponse(req, {
          ok: true,
          text,
          provider,
          model: usedModel,
          usage,
          latency_ms: latencyMs,
          key_source: keySource,
        });
      } catch (chatErr) {
        const latencyMs = Math.max(0, Date.now() - startedAt);
        await recordAiUsageLog(admin, {
          userId: user.id,
          tenantId: requestedOrgId,
          commandSessionId,
          provider,
          model,
          success: false,
          responseTimeMs: latencyMs,
          promptTokens: 0,
          completionTokens: 0,
          costUsd: 0,
          errorMessage: chatErr instanceof Error ? chatErr.message : String(chatErr),
          secrets,
        });
        throw chatErr;
      } finally {
        clearTimeout(timerId);
      }
    }

    if (action === "quota") {
      const provider = parseProvider(payload.provider ?? "openrouter");
      if (!provider || provider !== "openrouter") {
        return jsonResponse(req, { error: "Cek kuota saat ini mendukung provider openrouter" }, 400);
      }

      const secretKey = resolveEncryptionKey();
      const resolvedOr = await resolveOpenRouterKey(admin, {
        userId: user.id,
        orgId: requestedOrgId,
        secretKey,
        secrets,
      });

      if (resolvedOr.source === "none" || !resolvedOr.apiKey) {
        if (resolvedOr.decryptError) {
          return jsonResponse(req, { error: resolvedOr.decryptError }, 500);
        }
        return jsonResponse(req, {
          ok: true,
          configured: false,
          key_source: "none",
          provider: "openrouter",
          daily_free_limit: 1000,
          per_minute_limit: 20,
          free_model_daily_requests: null,
          remaining: null,
          usage_daily: null,
          fetched_at: new Date().toISOString(),
        });
      }

      const apiKey = resolvedOr.apiKey;
      const isPlatformShared =
        resolvedOr.source === "platform_super_admin" || resolvedOr.source === "platform_env";
      const safeHint = isPlatformShared && !isSuperAdmin ? "Pusat (Super Admin)" : maskKeyHint(apiKey);

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12_000);
      try {
        let keyRes = await fetch("https://openrouter.ai/api/v1/key", {
          method: "GET",
          signal: ctrl.signal,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "HTTP-Referer": "https://froyek.com",
            "X-Title": "Froyek",
          },
        });
        if (!keyRes.ok && keyRes.status === 404) {
          keyRes = await fetch("https://openrouter.ai/api/v1/auth/key", {
            method: "GET",
            signal: ctrl.signal,
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "HTTP-Referer": "https://froyek.com",
              "X-Title": "Froyek",
            },
          });
        }
        if (!keyRes.ok) {
          const safeErr = sanitizeError(await readProviderError(keyRes), secrets);
          return jsonResponse(req, {
            ok: false,
            configured: true,
            key_source: resolvedOr.source,
            provider: "openrouter",
            hint: safeHint,
            upstream_status: keyRes.status,
            error: `Gagal membaca kuota OpenRouter (${safeErr})`,
            fetched_at: new Date().toISOString(),
          }, keyRes.status >= 400 && keyRes.status < 500 ? keyRes.status : 502);
        }

        const keyJson = (await keyRes.json().catch(() => ({}))) as {
          data?: Record<string, unknown>;
        };
        const d = keyJson?.data ?? {};
        const usageDailyRaw = d.usage_daily ?? d.free_model_daily_requests ?? null;
        const limitRaw = d.limit ?? null;
        const remainingRaw = d.limit_remaining ?? d.remaining ?? null;
        const rateLimit = (d.rate_limit ?? {}) as Record<string, unknown>;
        const dailyFreeLimit =
          typeof d.is_free_tier === "boolean" && d.is_free_tier === false ? 1000 : 1000;

        return jsonResponse(req, {
          ok: true,
          configured: true,
          key_source: resolvedOr.source,
          provider: "openrouter",
          hint: safeHint,
          label: isPlatformShared && !isSuperAdmin ? "OpenRouter Pusat" : typeof d.label === "string" ? d.label : null,
          is_free_tier: typeof d.is_free_tier === "boolean" ? d.is_free_tier : null,
          limit: typeof limitRaw === "number" ? limitRaw : null,
          usage: typeof d.usage === "number" ? d.usage : null,
          usage_daily: typeof usageDailyRaw === "number" ? usageDailyRaw : null,
          remaining: typeof remainingRaw === "number" ? remainingRaw : null,
          free_model_daily_requests: typeof d.free_model_daily_requests === "number" ? d.free_model_daily_requests : null,
          rate_limit_requests: typeof rateLimit.requests === "number" ? rateLimit.requests : 20,
          rate_limit_interval: typeof rateLimit.interval === "string" ? rateLimit.interval : "1m",
          daily_free_limit: dailyFreeLimit,
          per_minute_limit: 20,
          fetched_at: new Date().toISOString(),
        });
      } finally {
        clearTimeout(timer);
      }
    }

    if (action === "test_connection") {
      const provider = parseProvider(payload.provider ?? "openrouter");
      if (!provider || provider !== "openrouter") {
        return jsonResponse(req, { error: "Tes koneksi saat ini mendukung provider openrouter" }, 400);
      }

      const rawModel = typeof payload.model === "string" ? payload.model.trim() : "";
      if (rawModel && (rawModel.length > 200 || /[\s?#]/.test(rawModel))) {
        return jsonResponse(req, { error: "Invalid model identifier" }, 400);
      }
      const platformFreeChain = await loadPlatformFreeChainFromDb(admin);
      const model = rawModel || platformFreeChain[0];

      const inlineRaw = typeof payload.apiKey === "string"
        ? payload.apiKey
        : typeof payload.api_key === "string"
        ? payload.api_key
        : "";
      let apiKey = normalizeApiKey(inlineRaw);
      let hint = apiKey ? maskKeyHint(apiKey) : null;
      let resolvedSource: KeySourceKind | "inline" = apiKey ? "inline" : "none";

      if (!apiKey) {
        const secretKey = resolveEncryptionKey();
        const resolvedOr = await resolveOpenRouterKey(admin, {
          userId: user.id,
          orgId: requestedOrgId,
          secretKey,
          secrets,
        });
        resolvedSource = resolvedOr.source;
        hint = resolvedOr.keyHint;
        if (resolvedOr.decryptError) {
          return jsonResponse(req, {
            ok: false,
            stage: "decrypt_failed",
            keyValid: false,
            chatOk: false,
            provider,
            model,
            hint: resolvedOr.source === "platform_super_admin" && !isSuperAdmin ? "Pusat (Super Admin)" : hint,
            latency_ms: 0,
            error: "Gagal mendekripsi kunci tersimpan di server. Hapus lalu simpan ulang kunci Anda.",
          });
        }
        if (!resolvedOr.apiKey || resolvedOr.source === "none") {
          return jsonResponse(req, {
            ok: false,
            stage: "no_key",
            keyValid: false,
            chatOk: false,
            provider,
            model,
            hint: null,
            latency_ms: 0,
            error: "Kunci OpenRouter belum disimpan di server.",
          });
        }
        apiKey = resolvedOr.apiKey;
      }

      if (apiKey) secrets.push(apiKey);
      const isPlatformShared = resolvedSource === "platform_super_admin" || resolvedSource === "platform_env";
      const safeHint = isPlatformShared && !isSuperAdmin ? "Pusat (Super Admin)" : (hint ?? maskKeyHint(apiKey));

      const formatErr = validateOpenRouterKeyFormat(apiKey);
      if (formatErr) {
        return jsonResponse(req, {
          ok: false,
          stage: "invalid_format",
          keyValid: false,
          chatOk: false,
          provider,
          model,
          hint: safeHint,
          key_length: apiKey.length,
          latency_ms: 0,
          error: `${formatErr} Hapus kunci lama lalu tempel ulang kunci penuh dan klik Simpan Kunci.`,
        });
      }

      const startedAt = Date.now();
      const authCtrl = new AbortController();
      const authTimer = setTimeout(() => authCtrl.abort(), 15_000);
      let keyLabel: string | undefined;
      let isFreeTier: boolean | undefined;

      try {
        const keyRes = await fetch("https://openrouter.ai/api/v1/auth/key", {
          method: "GET",
          signal: authCtrl.signal,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "HTTP-Referer": "https://froyek.com",
            "X-Title": "Froyek",
          },
        });
        if (!keyRes.ok) {
          const errMsg = sanitizeError(await readProviderError(keyRes), secrets);
          return jsonResponse(req, {
            ok: false,
            stage: "auth_failed",
            keyValid: false,
            chatOk: false,
            provider,
            model,
            upstream_status: keyRes.status,
            hint: safeHint,
            latency_ms: Math.max(0, Date.now() - startedAt),
            error: `Kunci ditolak OpenRouter (HTTP ${keyRes.status}: ${errMsg}). Pastikan kunci masih aktif di openrouter.ai/keys.`,
          });
        }
        const keyJson = (await keyRes.json().catch(() => ({}))) as {
          data?: { label?: unknown; is_free_tier?: unknown };
        };
        if (typeof keyJson?.data?.label === "string" && keyJson.data.label.trim()) {
          keyLabel = isPlatformShared && !isSuperAdmin ? "OpenRouter Pusat" : keyJson.data.label.trim();
        }
        if (typeof keyJson?.data?.is_free_tier === "boolean") {
          isFreeTier = keyJson.data.is_free_tier;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Gagal memeriksa kunci ke OpenRouter";
        return jsonResponse(req, {
          ok: false,
          stage: "network_error",
          keyValid: false,
          chatOk: false,
          provider,
          model,
          hint: safeHint,
          latency_ms: Math.max(0, Date.now() - startedAt),
          error: sanitizeError(msg, secrets),
        });
      } finally {
        clearTimeout(authTimer);
      }

      const chatCtrl = new AbortController();
      const chatTimer = setTimeout(() => chatCtrl.abort(), 25_000);
      try {
        const openRes = await callOpenAICompatible({
          url: "https://openrouter.ai/api/v1/chat/completions",
          apiKey,
          model,
          messages: [{ role: "user", content: "Balas tepat satu kata: OK" }],
          temperature: 0,
          maxTokens: 1024,
          jsonMode: false,
          extraHeaders: {
            "HTTP-Referer": "https://froyek.com",
            "X-Title": "Froyek",
          },
          signal: chatCtrl.signal,
        });
        const latencyMs = Math.max(0, Date.now() - startedAt);
        await recordAiUsageLog(admin, {
          userId: user.id,
          tenantId: requestedOrgId,
          provider,
          model: openRes.model || model,
          success: true,
          responseTimeMs: latencyMs,
          promptTokens: openRes.usage.prompt_tokens,
          completionTokens: openRes.usage.completion_tokens,
          costUsd: openRes.usage.cost_usd,
          secrets,
        });
        return jsonResponse(req, {
          ok: true,
          stage: "connected",
          keyValid: true,
          chatOk: true,
          provider,
          model: openRes.model || model,
          hint: safeHint,
          keyLabel,
          isFreeTier,
          key_source: resolvedSource,
          replyPreview: openRes.text.slice(0, 60),
          usage: openRes.usage,
          latency_ms: latencyMs,
        });
      } catch (chatErr) {
        const latencyMs = Math.max(0, Date.now() - startedAt);
        const upstreamStatus = chatErr instanceof UpstreamProviderError ? chatErr.upstreamStatus : 502;
        const safeErr = sanitizeError(
          chatErr instanceof Error ? chatErr.message : String(chatErr),
          secrets,
        );
        await recordAiUsageLog(admin, {
          userId: user.id,
          tenantId: requestedOrgId,
          provider,
          model,
          success: false,
          responseTimeMs: latencyMs,
          promptTokens: 0,
          completionTokens: 0,
          costUsd: 0,
          errorMessage: safeErr,
          secrets,
        });
        return jsonResponse(req, {
          ok: false,
          stage: "model_error",
          keyValid: true,
          chatOk: false,
          provider,
          model,
          upstream_status: upstreamStatus,
          hint: safeHint,
          keyLabel,
          isFreeTier,
          latency_ms: latencyMs,
          error: `Kunci OpenRouter VALID, tetapi model ${model} belum merespons (${safeErr}). Coba pilih model gratis lain atau ulangi sebentar lagi.`,
        });
      } finally {
        clearTimeout(chatTimer);
      }
    }

    if (action === "usage_analytics") {
      if (!isSuperAdmin) {
        return jsonResponse(req, { error: "Akses analisa pemakaian AI khusus Super Admin." }, 403);
      }

      const rawDays = Number(payload.days ?? 30);
      const days = Number.isFinite(rawDays) ? Math.max(0, Math.min(3650, Math.trunc(rawDays))) : 30;
      const filterOrgId = typeof payload.org_id === "string" && UUID_RE.test(payload.org_id.trim())
        ? payload.org_id.trim()
        : null;
      const includeOpenRouterBalance = payload.include_openrouter_balance !== false;

      let logsQuery = admin
        .from("ai_usage_logs")
        .select(
          "id, user_id, tenant_id, provider, model, success, response_time_ms, prompt_tokens, completion_tokens, cost_usd, error_message, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(10_000);

      if (days > 0) {
        const sinceIso = new Date(Date.now() - days * 86_400_000).toISOString();
        logsQuery = logsQuery.gte("created_at", sinceIso);
      }
      if (filterOrgId) {
        logsQuery = logsQuery.eq("tenant_id", filterOrgId);
      }

      const [{ data: logsData, error: logsErr }, { data: orgsData }] = await Promise.all([
        logsQuery,
        admin.from("planner_organizations").select("id, name, slug").order("name", { ascending: true }),
      ]);

      if (logsErr) {
        console.error("planner-ai-proxy usage_analytics error:", sanitizeError(logsErr.message, secrets));
        return jsonResponse(req, { error: "Gagal membaca log pemakaian AI" }, 500);
      }

      const orgMap = new Map<string, { name: string; slug: string | null }>();
      for (const org of orgsData ?? []) {
        const o = org as { id?: unknown; name?: unknown; slug?: unknown };
        const oid = String(o.id ?? "");
        if (oid) {
          orgMap.set(oid, {
            name: String(o.name ?? oid.slice(0, 8)),
            slug: typeof o.slug === "string" ? o.slug : null,
          });
        }
      }

      type LogRow = {
        id?: string;
        user_id?: string | null;
        tenant_id?: string | null;
        provider?: string | null;
        model?: string | null;
        success?: boolean;
        response_time_ms?: number | null;
        prompt_tokens?: number | null;
        completion_tokens?: number | null;
        cost_usd?: number | string | null;
        error_message?: string | null;
        created_at?: string | null;
      };

      const rows = (logsData ?? []) as LogRow[];
      let totalCalls = 0;
      let successCalls = 0;
      let failedCalls = 0;
      let totalPromptTokens = 0;
      let totalCompletionTokens = 0;
      let totalCostUsd = 0;
      let freeCalls = 0;
      let paidCalls = 0;
      const latencies: number[] = [];

      const byOrgMap = new Map<string, {
        orgId: string | null;
        orgName: string;
        calls: number;
        successCalls: number;
        failedCalls: number;
        totalTokens: number;
        costUsd: number;
        freeCalls: number;
        paidCalls: number;
      }>();

      const byModelMap = new Map<string, {
        model: string;
        provider: string;
        isFree: boolean;
        calls: number;
        successCalls: number;
        failedCalls: number;
        promptTokens: number;
        completionTokens: number;
        totalTokens: number;
        costUsd: number;
        latencySum: number;
      }>();

      const byDayMap = new Map<string, {
        date: string;
        calls: number;
        successCalls: number;
        failedCalls: number;
        totalTokens: number;
        costUsd: number;
      }>();

      const recentLogs = [];

      for (const r of rows) {
        totalCalls += 1;
        const ok = Boolean(r.success);
        if (ok) successCalls += 1;
        else failedCalls += 1;

        const pTok = Math.max(0, Number(r.prompt_tokens ?? 0) || 0);
        const cTok = Math.max(0, Number(r.completion_tokens ?? 0) || 0);
        const tok = pTok + cTok;
        const costUsd = Math.max(0, Number(r.cost_usd ?? 0) || 0);
        const lat = Math.max(0, Number(r.response_time_ms ?? 0) || 0);
        const providerName = String(r.provider ?? "unknown");
        const modelName = String(r.model ?? "unknown");
        const isFree = modelName.endsWith(":free") && costUsd === 0;

        totalPromptTokens += pTok;
        totalCompletionTokens += cTok;
        totalCostUsd += costUsd;
        if (isFree) freeCalls += 1;
        else paidCalls += 1;
        if (lat > 0) latencies.push(lat);

        const orgId = r.tenant_id ? String(r.tenant_id) : null;
        const orgKey = orgId ?? "__unassigned__";
        const orgMeta = orgId ? orgMap.get(orgId) : undefined;
        const orgName = orgMeta?.name ?? (orgId ? `Org ${orgId.slice(0, 8)}` : "Tanpa Organisasi");
        const orgBucket = byOrgMap.get(orgKey) ?? {
          orgId,
          orgName,
          calls: 0,
          successCalls: 0,
          failedCalls: 0,
          totalTokens: 0,
          costUsd: 0,
          freeCalls: 0,
          paidCalls: 0,
        };
        orgBucket.calls += 1;
        if (ok) orgBucket.successCalls += 1;
        else orgBucket.failedCalls += 1;
        orgBucket.totalTokens += tok;
        orgBucket.costUsd += costUsd;
        if (isFree) orgBucket.freeCalls += 1;
        else orgBucket.paidCalls += 1;
        byOrgMap.set(orgKey, orgBucket);

        const modelKey = `${providerName}::${modelName}`;
        const modelBucket = byModelMap.get(modelKey) ?? {
          model: modelName,
          provider: providerName,
          isFree,
          calls: 0,
          successCalls: 0,
          failedCalls: 0,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          costUsd: 0,
          latencySum: 0,
        };
        modelBucket.calls += 1;
        if (ok) modelBucket.successCalls += 1;
        else modelBucket.failedCalls += 1;
        modelBucket.promptTokens += pTok;
        modelBucket.completionTokens += cTok;
        modelBucket.totalTokens += tok;
        modelBucket.costUsd += costUsd;
        modelBucket.latencySum += lat;
        if (!isFree) modelBucket.isFree = false;
        byModelMap.set(modelKey, modelBucket);

        const dayKey = toWibDateKey(String(r.created_at ?? ""));
        const dayBucket = byDayMap.get(dayKey) ?? {
          date: dayKey,
          calls: 0,
          successCalls: 0,
          failedCalls: 0,
          totalTokens: 0,
          costUsd: 0,
        };
        dayBucket.calls += 1;
        if (ok) dayBucket.successCalls += 1;
        else dayBucket.failedCalls += 1;
        dayBucket.totalTokens += tok;
        dayBucket.costUsd += costUsd;
        byDayMap.set(dayKey, dayBucket);

        if (recentLogs.length < 50) {
          recentLogs.push({
            id: String(r.id ?? ""),
            createdAt: String(r.created_at ?? ""),
            orgId,
            orgName,
            userId: r.user_id ? String(r.user_id) : null,
            provider: providerName,
            model: modelName,
            isFree,
            success: ok,
            promptTokens: pTok,
            completionTokens: cTok,
            totalTokens: tok,
            costUsd: Number(costUsd.toFixed(6)),
            costIdr: Math.round(costUsd * USD_TO_IDR_RATE),
            latencyMs: lat,
            errorMessage: r.error_message ? sanitizeError(String(r.error_message), secrets) : null,
          });
        }
      }

      latencies.sort((a, b) => a - b);
      const avgLatencyMs = latencies.length > 0
        ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
        : 0;
      const p95LatencyMs = latencies.length > 0
        ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))]
        : 0;

      let openrouterAccount: Record<string, unknown> = { configured: false };
      if (includeOpenRouterBalance) {
        const resolvedOr = await resolveOpenRouterKey(admin, {
          userId: user.id,
          orgId: null,
          secretKey: resolveEncryptionKey(),
          secrets,
        });
        if (resolvedOr.apiKey) {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 10_000);
          try {
            let keyRes = await fetch("https://openrouter.ai/api/v1/key", {
              method: "GET",
              signal: ctrl.signal,
              headers: {
                Authorization: `Bearer ${resolvedOr.apiKey}`,
                "HTTP-Referer": "https://froyek.com",
                "X-Title": "Froyek",
              },
            });
            if (!keyRes.ok && keyRes.status === 404) {
              keyRes = await fetch("https://openrouter.ai/api/v1/auth/key", {
                method: "GET",
                signal: ctrl.signal,
                headers: {
                  Authorization: `Bearer ${resolvedOr.apiKey}`,
                  "HTTP-Referer": "https://froyek.com",
                  "X-Title": "Froyek",
                },
              });
            }
            if (keyRes.ok) {
              const kj = (await keyRes.json().catch(() => ({}))) as { data?: Record<string, unknown> };
              const d = kj?.data ?? {};
              const rateLimit = (d.rate_limit ?? {}) as Record<string, unknown>;
              openrouterAccount = {
                configured: true,
                source: resolvedOr.source,
                keyHint: resolvedOr.keyHint,
                label: typeof d.label === "string" ? d.label : null,
                isFreeTier: typeof d.is_free_tier === "boolean" ? d.is_free_tier : null,
                usageUsd: typeof d.usage === "number" ? d.usage : null,
                usageDailyUsd: typeof d.usage_daily === "number" ? d.usage_daily : null,
                limitUsd: typeof d.limit === "number" ? d.limit : null,
                remainingUsd: typeof (d.limit_remaining ?? d.remaining) === "number"
                  ? (d.limit_remaining ?? d.remaining)
                  : null,
                freeModelDailyRequests: typeof d.free_model_daily_requests === "number"
                  ? d.free_model_daily_requests
                  : null,
                rateLimitRequests: typeof rateLimit.requests === "number" ? rateLimit.requests : 20,
                rateLimitInterval: typeof rateLimit.interval === "string" ? rateLimit.interval : "1m",
              };
            } else {
              openrouterAccount = {
                configured: true,
                source: resolvedOr.source,
                keyHint: resolvedOr.keyHint,
                error: `HTTP ${keyRes.status}`,
              };
            }
          } catch (err) {
            openrouterAccount = {
              configured: true,
              source: resolvedOr.source,
              keyHint: resolvedOr.keyHint,
              error: err instanceof Error ? err.message : "timeout",
            };
          } finally {
            clearTimeout(timer);
          }
        }
      }

      const byOrg = Array.from(byOrgMap.values())
        .map((b) => ({
          ...b,
          costUsd: Number(b.costUsd.toFixed(6)),
          costIdr: Math.round(b.costUsd * USD_TO_IDR_RATE),
        }))
        .sort((a, b) => b.calls - a.calls);

      const byModel = Array.from(byModelMap.values())
        .map((m) => ({
          model: m.model,
          provider: m.provider,
          isFree: m.isFree,
          calls: m.calls,
          successCalls: m.successCalls,
          failedCalls: m.failedCalls,
          promptTokens: m.promptTokens,
          completionTokens: m.completionTokens,
          totalTokens: m.totalTokens,
          costUsd: Number(m.costUsd.toFixed(6)),
          costIdr: Math.round(m.costUsd * USD_TO_IDR_RATE),
          avgLatencyMs: m.calls > 0 ? Math.round(m.latencySum / m.calls) : 0,
        }))
        .sort((a, b) => b.calls - a.calls);

      const byDay = Array.from(byDayMap.values())
        .map((d) => ({
          ...d,
          costUsd: Number(d.costUsd.toFixed(6)),
          costIdr: Math.round(d.costUsd * USD_TO_IDR_RATE),
        }))
        .sort((a, b) => b.date.localeCompare(a.date));

      return jsonResponse(req, {
        ok: true,
        days,
        filterOrgId,
        generatedAt: new Date().toISOString(),
        summary: {
          totalCalls,
          successCalls,
          failedCalls,
          errorRatePct: totalCalls > 0 ? Math.round((failedCalls / totalCalls) * 1000) / 10 : 0,
          totalPromptTokens,
          totalCompletionTokens,
          totalTokens: totalPromptTokens + totalCompletionTokens,
          totalCostUsd: Number(totalCostUsd.toFixed(6)),
          totalCostIdr: Math.round(totalCostUsd * USD_TO_IDR_RATE),
          usdToIdrRate: USD_TO_IDR_RATE,
          freeCalls,
          paidCalls,
          avgLatencyMs,
          p95LatencyMs,
        },
        openrouterAccount,
        byOrg,
        byModel,
        byDay,
        recentLogs,
      });
    }

    if (action === "health_check") {
      if (!isSuperAdmin) {
        return jsonResponse(req, { error: "Cek kesehatan model AI khusus Super Admin." }, 403);
      }
      const secretKey = resolveEncryptionKey();
      const resolvedOr = await resolveOpenRouterKey(admin, {
        userId: user.id,
        orgId: requestedOrgId,
        secretKey,
        secrets,
      });
      if (!resolvedOr.apiKey) {
        return jsonResponse(req, {
          ok: false,
          all_models_failed: true,
          healthy_count: 0,
          total_checked: 0,
          checked_at: new Date().toISOString(),
          results: [],
          error: resolvedOr.decryptError || "Kunci OpenRouter belum tersimpan.",
        });
      }
      secrets.push(resolvedOr.apiKey);

      const platformFreeChain = await loadPlatformFreeChainFromDb(admin);
      const candidateChain = Array.isArray(payload.models) && payload.models.length > 0
        ? payload.models.map((m) => String(m ?? "").trim()).filter((m) => m.endsWith(":free")).slice(0, 8)
        : platformFreeChain;

      const results: Array<{
        model: string;
        ok: boolean;
        valid_json: boolean;
        latency_ms: number;
        status: number;
        error: string | null;
      }> = [];

      for (const model of candidateChain) {
        const t0 = Date.now();
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 18_000);
        try {
          const res = await callOpenAICompatible({
            url: "https://openrouter.ai/api/v1/chat/completions",
            apiKey: resolvedOr.apiKey,
            model,
            messages: [{ role: "user", content: 'Balas HANYA JSON: {"ok":true}' }],
            temperature: 0,
            maxTokens: 2500,
            jsonMode: true,
            extraHeaders: {
              "HTTP-Referer": "https://froyek.com",
              "X-Title": "Froyek",
            },
            signal: ctrl.signal,
          });
          const latencyMs = Math.max(0, Date.now() - t0);
          let validJson = false;
          try {
            const clean = res.text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "").trim();
            const parsed = JSON.parse(clean) as { ok?: unknown };
            validJson = Boolean(parsed && typeof parsed === "object");
          } catch {
            validJson = false;
          }
          await recordAiUsageLog(admin, {
            userId: user.id,
            tenantId: requestedOrgId,
            provider: "openrouter",
            model: res.model || model,
            success: true,
            responseTimeMs: latencyMs,
            promptTokens: res.usage.prompt_tokens,
            completionTokens: res.usage.completion_tokens,
            costUsd: res.usage.cost_usd,
            secrets,
          });
          results.push({ model, ok: true, valid_json: validJson, latency_ms: latencyMs, status: 200, error: null });
        } catch (err) {
          const latencyMs = Math.max(0, Date.now() - t0);
          const status = err instanceof UpstreamProviderError ? err.upstreamStatus : 502;
          const safeErr = sanitizeError(err instanceof Error ? err.message : String(err), secrets);
          await recordAiUsageLog(admin, {
            userId: user.id,
            tenantId: requestedOrgId,
            provider: "openrouter",
            model,
            success: false,
            responseTimeMs: latencyMs,
            promptTokens: 0,
            completionTokens: 0,
            costUsd: 0,
            errorMessage: safeErr,
            secrets,
          });
          results.push({ model, ok: false, valid_json: false, latency_ms: latencyMs, status, error: safeErr });
        } finally {
          clearTimeout(timer);
        }
      }

      const healthyCount = results.filter((r) => r.ok && r.valid_json).length;
      const allFailed = healthyCount === 0;
      if (allFailed && requestedOrgId) {
        try {
          await admin.from("planner_notifications").insert({
            org_id: requestedOrgId,
            user_id: user.id,
            title: "Peringatan Kritis: Semua Model :free OpenRouter Gagal",
            message: `Health check memeriksa ${results.length} model dan tidak ada yang merespons JSON valid. Periksa kuota OpenRouter pusat atau siapkan fallback berbayar murah.`,
            type: "ai_health_critical",
            is_read: false,
          });
        } catch {
          // Non-fatal jika skema notifikasi berbeda
        }
      }

      return jsonResponse(req, {
        ok: !allFailed,
        all_models_failed: allFailed,
        healthy_count: healthyCount,
        total_checked: results.length,
        checked_at: new Date().toISOString(),
        results,
      });
    }

    return jsonResponse(req, { error: "Unknown action" }, 400);
  } catch (err) {
    if (err instanceof UpstreamProviderError) {
      const safeMsg = sanitizeError(err.message, secrets);
      console.error("planner-ai-proxy upstream error:", safeMsg);
      const status = err.upstreamStatus === 429
        ? 429
        : err.upstreamStatus >= 400 && err.upstreamStatus < 500 && err.upstreamStatus !== 401 && err.upstreamStatus !== 403
        ? err.upstreamStatus
        : 502;
      return jsonResponse(req, { error: safeMsg, upstream_status: err.upstreamStatus }, status);
    }

    const rawMsg = err instanceof Error ? err.message : "Internal server error";
    const safeMsg = sanitizeError(rawMsg, secrets);
    console.error("planner-ai-proxy error:", safeMsg);
    const isTimeout = err instanceof DOMException && err.name === "AbortError";
    return jsonResponse(req, { error: isTimeout ? "AI provider request timed out" : safeMsg }, isTimeout ? 504 : 500);
  }
});
