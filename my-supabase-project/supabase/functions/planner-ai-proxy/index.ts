import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { openSecret, redactSecrets, sealSecret } from "../_shared/channel/channelGate.ts";
import { handleCorsPreflightRequest, jsonResponse } from "../_shared/cors.ts";

const VALID_PROVIDERS = ["openrouter", "gemini", "groq", "anthropic", "openai"] as const;
type AIProviderId = (typeof VALID_PROVIDERS)[number];

const DEFAULT_MODELS: Record<AIProviderId, string> = {
  openrouter: "google/gemini-2.5-flash",
  gemini: "gemini-2.5-flash",
  groq: "llama-3.3-70b-versatile",
  anthropic: "claude-3-5-haiku-latest",
  openai: "gpt-4o-mini",
};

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
  const sendReq = (useJsonFormat: boolean) =>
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
        max_tokens: opts.maxTokens,
        ...(useJsonFormat ? { response_format: { type: "json_object" } } : {}),
      }),
    });

  let res = await sendReq(opts.jsonMode);
  if (!res.ok && opts.jsonMode && (res.status === 400 || res.status === 422)) {
    res = await sendReq(false);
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
  const costUsd = Math.max(0, Number(data?.usage?.cost ?? 0) || 0);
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
      return jsonResponse(req, {
        ok: true,
        providers,
        hints,
        configuredProviders: providers,
        keyHints: hints,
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
      let model = rawModel || DEFAULT_MODELS[provider];

      const rawTemp = typeof payload.temperature === "number" && Number.isFinite(payload.temperature)
        ? payload.temperature
        : 0.35;
      const temperature = Math.min(2, Math.max(0, rawTemp));

      const rawMaxTokens = typeof payload.maxTokens === "number" && Number.isFinite(payload.maxTokens)
        ? Math.floor(payload.maxTokens)
        : 4096;
      const maxTokens = Math.min(16384, Math.max(1, rawMaxTokens));
      const jsonMode = Boolean(payload.json);

      // Keputusan A7 (Fase H): cari kunci milik user dulu; bila kosong dan org_id dikirim,
      // verifikasi pemanggil adalah anggota aktif org lalu pakai kunci milik owner aktif org tsb (di server saja).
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

      let usingOwnerFallback = false;
      const requestedOrgId = typeof payload.org_id === "string" && payload.org_id.trim() ? payload.org_id.trim() : null;
      if (!secretRow?.ciphertext && requestedOrgId) {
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
          const ownerIds = (owners ?? []).map((o) => String(o.user_id)).filter(Boolean);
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
              usingOwnerFallback = true;
            }
          }
        }
      }

      if (!secretRow?.ciphertext) {
        return jsonResponse(req, { error: "API key for this provider is not configured" }, 404);
      }

      if (usingOwnerFallback && !model.endsWith(":free")) {
        if (!rawModel) {
          model = "nvidia/nemotron-3.5-lightning:free";
        } else {
          return jsonResponse(req, { error: "Hanya model gratis yang boleh dipakai dengan kunci organisasi" }, 403);
        }
      }

      let apiKey: string;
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
      if (provider === "openrouter") {
        const formatErr = validateOpenRouterKeyFormat(apiKey);
        if (formatErr) {
          return jsonResponse(req, { error: formatErr }, 400);
        }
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
        return jsonResponse(req, { ok: true, text, provider, model: usedModel, usage, latency_ms: latencyMs });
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
      if (!secretKey) {
        return jsonResponse(req, { error: "Server encryption key is not configured" }, 503);
      }
      secrets.push(secretKey);

      const { data: secretRow, error: selErr } = await admin
        .from("planner_user_ai_secrets")
        .select("ciphertext, key_hint")
        .eq("user_id", user.id)
        .eq("provider", "openrouter")
        .maybeSingle();

      if (selErr) {
        console.error("planner-ai-proxy quota lookup error:", sanitizeError(selErr.message, secrets));
        return jsonResponse(req, { error: "Failed to load AI key" }, 500);
      }
      if (!secretRow?.ciphertext) {
        return jsonResponse(req, {
          ok: true,
          configured: false,
          provider: "openrouter",
          daily_free_limit: 1000,
          per_minute_limit: 20,
          free_model_daily_requests: null,
          remaining: null,
          usage_daily: null,
          fetched_at: new Date().toISOString(),
        });
      }

      let apiKey: string;
      try {
        apiKey = normalizeApiKey(await openSecret(String(secretRow.ciphertext), secretKey));
      } catch (decryptErr) {
        const msg = decryptErr instanceof Error ? decryptErr.message : String(decryptErr);
        console.error("planner-ai-proxy quota decrypt error:", sanitizeError(msg, secrets));
        return jsonResponse(req, { error: "Failed to decrypt stored AI key" }, 500);
      }
      if (!apiKey) {
        return jsonResponse(req, { ok: false, configured: false, error: "Stored AI key is empty" }, 400);
      }
      secrets.push(apiKey);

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
            provider: "openrouter",
            hint: maskKeyHint(apiKey),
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
          provider: "openrouter",
          hint: maskKeyHint(apiKey),
          label: typeof d.label === "string" ? d.label : null,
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
      const model = rawModel || "nvidia/nemotron-3-ultra-550b-a55b:free";

      const inlineRaw = typeof payload.apiKey === "string"
        ? payload.apiKey
        : typeof payload.api_key === "string"
        ? payload.api_key
        : "";
      let apiKey = normalizeApiKey(inlineRaw);
      let hint = apiKey ? maskKeyHint(apiKey) : null;

      if (!apiKey) {
        const secretKey = resolveEncryptionKey();
        if (!secretKey) {
          return jsonResponse(req, { error: "Server encryption key is not configured" }, 503);
        }
        secrets.push(secretKey);

        const { data: secretRow, error: selErr } = await admin
          .from("planner_user_ai_secrets")
          .select("ciphertext, key_hint")
          .eq("user_id", user.id)
          .eq("provider", provider)
          .maybeSingle();

        if (selErr) {
          console.error("planner-ai-proxy test_connection lookup error:", sanitizeError(selErr.message, secrets));
          return jsonResponse(req, { error: "Failed to load AI key" }, 500);
        }
        if (!secretRow?.ciphertext) {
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
        hint = typeof secretRow.key_hint === "string" ? secretRow.key_hint : null;
        try {
          apiKey = normalizeApiKey(await openSecret(String(secretRow.ciphertext), secretKey));
          hint = maskKeyHint(apiKey);
        } catch (decryptErr) {
          const msg = decryptErr instanceof Error ? decryptErr.message : String(decryptErr);
          console.error("planner-ai-proxy test_connection decrypt error:", sanitizeError(msg, secrets));
          return jsonResponse(req, {
            ok: false,
            stage: "decrypt_failed",
            keyValid: false,
            chatOk: false,
            provider,
            model,
            hint,
            latency_ms: 0,
            error: "Gagal mendekripsi kunci tersimpan di server. Hapus lalu simpan ulang kunci Anda.",
          });
        }
      }

      if (apiKey) secrets.push(apiKey);

      const formatErr = validateOpenRouterKeyFormat(apiKey);
      if (formatErr) {
        return jsonResponse(req, {
          ok: false,
          stage: "invalid_format",
          keyValid: false,
          chatOk: false,
          provider,
          model,
          hint: hint ?? maskKeyHint(apiKey),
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
            hint: maskKeyHint(apiKey),
            latency_ms: Math.max(0, Date.now() - startedAt),
            error: `Kunci ditolak OpenRouter (HTTP ${keyRes.status}: ${errMsg}). Pastikan kunci masih aktif di openrouter.ai/keys.`,
          });
        }
        const keyJson = (await keyRes.json().catch(() => ({}))) as {
          data?: { label?: unknown; is_free_tier?: unknown };
        };
        if (typeof keyJson?.data?.label === "string" && keyJson.data.label.trim()) {
          keyLabel = keyJson.data.label.trim();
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
          hint: maskKeyHint(apiKey),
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
          maxTokens: 16,
          jsonMode: false,
          extraHeaders: {
            "HTTP-Referer": "https://froyek.com",
            "X-Title": "Froyek",
          },
          signal: chatCtrl.signal,
        });
        return jsonResponse(req, {
          ok: true,
          stage: "connected",
          keyValid: true,
          chatOk: true,
          provider,
          model: openRes.model || model,
          hint: maskKeyHint(apiKey),
          keyLabel,
          isFreeTier,
          replyPreview: openRes.text.slice(0, 60),
          usage: openRes.usage,
          latency_ms: Math.max(0, Date.now() - startedAt),
        });
      } catch (chatErr) {
        const upstreamStatus = chatErr instanceof UpstreamProviderError ? chatErr.upstreamStatus : 502;
        const safeErr = sanitizeError(
          chatErr instanceof Error ? chatErr.message : String(chatErr),
          secrets,
        );
        return jsonResponse(req, {
          ok: false,
          stage: "model_error",
          keyValid: true,
          chatOk: false,
          provider,
          model,
          upstream_status: upstreamStatus,
          hint: maskKeyHint(apiKey),
          keyLabel,
          isFreeTier,
          latency_ms: Math.max(0, Date.now() - startedAt),
          error: `Kunci OpenRouter VALID, tetapi model ${model} belum merespons (${safeErr}). Coba pilih model gratis lain atau ulangi sebentar lagi.`,
        });
      } finally {
        clearTimeout(chatTimer);
      }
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
