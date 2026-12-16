import {
  DEFAULT_MODEL_FALLBACK_CHAIN,
  DEFAULT_VISION_MODEL,
  FREE_OPENROUTER_MODELS,
  isDeprecatedFreeModel,
  type OpenRouterFreeModelSpec,
} from '@agent-core/llmEngine';
import type { AgentId } from '@agent-core/agentSpec';
import { supabase } from '../lib/supabase';
import { extractInvokeErrorMessage } from '../lib/supabaseErrors';

export type ChatAttachment = {
  name: string;
  url: string;
  mimeType?: string;
};

export type ChatEvidenceRef = {
  table: string;
  id: string;
};

export type ChatToolTraceItem = {
  stepId?: string;
  tool?: string;
  outcome?: string;
  actionStatus?: string;
  tokens?: number;
};

export type ChatMessageItem = {
  id: string;
  runId: string | null;
  role: 'user' | 'assistant' | 'system';
  agentId: AgentId | string;
  content: string;
  attachments: ChatAttachment[];
  toolTrace: ChatToolTraceItem[];
  evidenceRefs: ChatEvidenceRef[];
  modelUsed: string | null;
  degraded: boolean;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  latencyMs: number | null;
  llmStatus?: string;
  status?: string;
  sessionId?: string | null;
  mode?: 'dry_run' | 'execute';
  createdAt: string;
};

export type OpenRouterKeySource =
  | 'platform_super_admin'
  | 'platform_env'
  | 'user'
  | 'org_owner'
  | 'none';

export type OpenRouterStatus = {
  configured: boolean;
  hint: string | null;
  keySource?: OpenRouterKeySource;
  platformOpenRouterConfigured?: boolean;
  isSuperAdmin?: boolean;
  error?: string;
};

export type OpenRouterConnectionTestResult = {
  ok: boolean;
  stage:
    | 'connected'
    | 'no_key'
    | 'decrypt_failed'
    | 'invalid_format'
    | 'auth_failed'
    | 'model_error'
    | 'network_error';
  keyValid: boolean;
  chatOk: boolean;
  provider: string;
  model: string;
  hint: string | null;
  latencyMs: number;
  keyLabel?: string;
  isFreeTier?: boolean;
  replyPreview?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    costUsd: number;
  };
  upstreamStatus?: number;
  error?: string;
};

export function normalizeClientApiKey(raw: string): string {
  let out = String(raw ?? '').trim();
  if (
    (out.startsWith('"') && out.endsWith('"')) ||
    (out.startsWith("'") && out.endsWith("'"))
  ) {
    out = out.slice(1, -1).trim();
  }
  if (/^bearer\s+/i.test(out)) {
    out = out.replace(/^bearer\s+/i, '').trim();
  }
  if (
    (out.startsWith('"') && out.endsWith('"')) ||
    (out.startsWith("'") && out.endsWith("'"))
  ) {
    out = out.slice(1, -1).trim();
  }
  return out;
}

export function isSuspiciousOpenRouterHint(hint: string | null | undefined): boolean {
  const clean = String(hint ?? '').trim();
  if (!clean) return false;
  if (/^pusat\s*\(/i.test(clean)) return false;
  return !clean.toLowerCase().startsWith('sk-');
}

export type OrgModelConfig = {
  primaryModel: string;
  fallbackModels: string[];
  visionModel: string;
  maxRetries: number;
  temperature: number;
  updatedAt?: string;
};

export type AgentRunResponse = {
  ok: boolean;
  runId: string | null;
  mode: 'dry_run' | 'execute';
  sopId: string | null;
  agentId: AgentId | string;
  tier: string;
  modelUsed: string | null;
  degraded: boolean;
  attemptedModels: string[];
  llmStatus: string;
  sessionId?: string | null;
  telemetry: {
    promptTokens: number;
    completionTokens: number;
    costUsd: number;
    latencyMs: number;
    retryCount: number;
    validationOk: boolean;
  };
  status: string;
  explanation: string;
  evidenceRefs: ChatEvidenceRef[];
  toolTrace: ChatToolTraceItem[];
  errorCode?: string;
};

export const AVAILABLE_FREE_MODELS: readonly OpenRouterFreeModelSpec[] = FREE_OPENROUTER_MODELS;

export const DEFAULT_ORG_MODEL_CONFIG: OrgModelConfig = {
  primaryModel: DEFAULT_MODEL_FALLBACK_CHAIN[0],
  fallbackModels: [...DEFAULT_MODEL_FALLBACK_CHAIN],
  visionModel: DEFAULT_VISION_MODEL,
  maxRetries: 1,
  temperature: 0.1,
};

const KNOWN_MODEL_IDS = new Set(FREE_OPENROUTER_MODELS.map((m) => m.id));

export function normalizeOrgModelConfig(raw?: Partial<OrgModelConfig> | null): OrgModelConfig {
  const rawPrimary = typeof raw?.primaryModel === 'string' ? raw.primaryModel.trim() : '';
  const primaryCandidate =
    rawPrimary.length > 0 && !isDeprecatedFreeModel(rawPrimary)
      ? rawPrimary
      : DEFAULT_ORG_MODEL_CONFIG.primaryModel;

  const fallbackRaw = Array.isArray(raw?.fallbackModels)
    ? raw.fallbackModels.map((m) => String(m || '').trim()).filter((m) => Boolean(m) && !isDeprecatedFreeModel(m))
    : [];
  const dedupedFallback = Array.from(
    new Set([
      primaryCandidate,
      ...fallbackRaw.filter((m) => KNOWN_MODEL_IDS.has(m) || m.includes('/')),
      ...DEFAULT_MODEL_FALLBACK_CHAIN,
    ]),
  ).slice(0, 6);

  const rawVision = typeof raw?.visionModel === 'string' ? raw.visionModel.trim() : '';
  const visionCandidate =
    rawVision.length > 0 && !isDeprecatedFreeModel(rawVision)
      ? rawVision
      : DEFAULT_VISION_MODEL;

  const rawRetries = Number(raw?.maxRetries ?? DEFAULT_ORG_MODEL_CONFIG.maxRetries);
  const maxRetries = Number.isFinite(rawRetries)
    ? Math.max(0, Math.min(2, Math.trunc(rawRetries)))
    : DEFAULT_ORG_MODEL_CONFIG.maxRetries;

  const rawTemp = Number(raw?.temperature ?? DEFAULT_ORG_MODEL_CONFIG.temperature);
  const temperature = Number.isFinite(rawTemp)
    ? Math.max(0, Math.min(1, Math.round(rawTemp * 100) / 100))
    : DEFAULT_ORG_MODEL_CONFIG.temperature;

  return {
    primaryModel: primaryCandidate,
    fallbackModels: dedupedFallback.length > 0 ? dedupedFallback : [...DEFAULT_MODEL_FALLBACK_CHAIN],
    visionModel: visionCandidate,
    maxRetries,
    temperature,
    updatedAt: raw?.updatedAt,
  };
}

export function normalizeEvidenceRefs(raw: unknown): ChatEvidenceRef[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatEvidenceRef[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      const [table, ...rest] = item.trim().split(':');
      out.push({ table: table || 'context', id: rest.join(':') || item.trim() });
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const table = typeof obj.table === 'string' ? obj.table.trim() : 'context';
      const id = typeof obj.id === 'string' ? obj.id.trim() : '';
      if (table || id) out.push({ table: table || 'context', id: id || '-' });
    }
  }
  return out;
}

export async function getOpenRouterKeyStatus(
  invokeFn?: (
    functionName: string,
    options: { body: Record<string, unknown> },
  ) => Promise<{ data: unknown; error: { message?: string } | null }>,
): Promise<OpenRouterStatus> {
  try {
    const invoker =
      invokeFn ??
      ((fnName: string, opts: { body: Record<string, unknown> }) =>
        supabase.functions.invoke(fnName, opts));
    const { data, error } = await invoker('planner-ai-proxy', {
      body: { action: 'status' },
    });
    if (error) {
      return {
        configured: false,
        hint: null,
        error: error.message || 'Gagal memeriksa status kunci OpenRouter.',
      };
    }
    const payload = (data ?? {}) as {
      providers?: string[] | Record<string, boolean>;
      configuredProviders?: string[];
      hints?: Record<string, string | null>;
      keyHints?: Record<string, string | null>;
      keySource?: Record<string, string | undefined>;
      platformOpenRouterConfigured?: boolean;
      isSuperAdmin?: boolean;
    };
    const configured = Array.isArray(payload.providers)
      ? payload.providers.includes('openrouter')
      : Array.isArray(payload.configuredProviders)
        ? payload.configuredProviders.includes('openrouter')
        : Boolean((payload.providers as Record<string, boolean> | undefined)?.openrouter);
    const hint = payload.hints?.openrouter ?? payload.keyHints?.openrouter ?? null;
    const rawSource = payload.keySource?.openrouter;
    const keySource: OpenRouterKeySource | undefined =
      rawSource === 'platform_super_admin' ||
      rawSource === 'platform_env' ||
      rawSource === 'user' ||
      rawSource === 'org_owner' ||
      rawSource === 'none'
        ? rawSource
        : undefined;
    return {
      configured,
      hint,
      ...(keySource ? { keySource } : {}),
      ...(typeof payload.platformOpenRouterConfigured === 'boolean'
        ? { platformOpenRouterConfigured: payload.platformOpenRouterConfigured }
        : {}),
      ...(typeof payload.isSuperAdmin === 'boolean' ? { isSuperAdmin: payload.isSuperAdmin } : {}),
    };
  } catch (err) {
    return {
      configured: false,
      hint: null,
      error: err instanceof Error ? err.message : 'Gagal menghubungi planner-ai-proxy.',
    };
  }
}

export async function saveOpenRouterApiKey(
  apiKey: string,
  invokeFn?: (
    functionName: string,
    options: { body: Record<string, unknown> },
  ) => Promise<{ data: unknown; error: { message?: string; context?: unknown } | null }>,
): Promise<{ ok: boolean; hint: string | null; error?: string }> {
  const trimmed = normalizeClientApiKey(apiKey);
  if (!trimmed.startsWith('sk-or-') || trimmed.length < 24) {
    return {
      ok: false,
      hint: null,
      error:
        'Format kunci OpenRouter tidak valid. Pastikan diawali sk-or-v1-... (±73 karakter) dan bukan hasil autofill browser.',
    };
  }

  try {
    const invoker =
      invokeFn ??
      ((fnName: string, opts: { body: Record<string, unknown> }) =>
        supabase.functions.invoke(fnName, opts));
    const { data, error } = await invoker('planner-ai-proxy', {
      body: {
        action: 'set_key',
        provider: 'openrouter',
        apiKey: trimmed,
      },
    });
    if (error) {
      return {
        ok: false,
        hint: null,
        error: await extractInvokeErrorMessage(error, 'Gagal menyimpan kunci OpenRouter.'),
      };
    }
    const payload = (data ?? {}) as { ok?: boolean; hint?: string; error?: string };
    if (!payload.ok) {
      return {
        ok: false,
        hint: null,
        error: payload.error || 'Penyimpanan kunci ditolak server.',
      };
    }
    return { ok: true, hint: payload.hint ?? null };
  } catch (err) {
    return {
      ok: false,
      hint: null,
      error: err instanceof Error ? err.message : 'Gagal menyimpan kunci OpenRouter.',
    };
  }
}

export async function testOpenRouterConnection(params?: {
  model?: string;
  apiKey?: string;
  invokeFn?: (
    functionName: string,
    options: { body: Record<string, unknown> },
  ) => Promise<{ data: unknown; error: { message?: string; context?: unknown } | null }>;
}): Promise<OpenRouterConnectionTestResult> {
  const model = (params?.model || DEFAULT_ORG_MODEL_CONFIG.primaryModel).trim();
  const cleanedKey = params?.apiKey ? normalizeClientApiKey(params.apiKey) : '';

  try {
    const invoker =
      params?.invokeFn ??
      ((fnName: string, opts: { body: Record<string, unknown> }) =>
        supabase.functions.invoke(fnName, opts));

    const { data, error } = await invoker('planner-ai-proxy', {
      body: {
        action: 'test_connection',
        provider: 'openrouter',
        model,
        ...(cleanedKey ? { apiKey: cleanedKey } : {}),
      },
    });

    if (error && !data) {
      return {
        ok: false,
        stage: 'network_error',
        keyValid: false,
        chatOk: false,
        provider: 'openrouter',
        model,
        hint: null,
        latencyMs: 0,
        error: await extractInvokeErrorMessage(error, 'Gagal menghubungi planner-ai-proxy.'),
      };
    }

    const p = (data ?? {}) as Record<string, unknown>;
    const usageRaw = (p.usage ?? null) as Record<string, unknown> | null;
    return {
      ok: Boolean(p.ok),
      stage: (typeof p.stage === 'string'
        ? p.stage
        : p.ok
          ? 'connected'
          : 'network_error') as OpenRouterConnectionTestResult['stage'],
      keyValid: Boolean(p.keyValid),
      chatOk: Boolean(p.chatOk),
      provider: String(p.provider || 'openrouter'),
      model: String(p.model || model),
      hint: typeof p.hint === 'string' ? p.hint : null,
      latencyMs: Math.max(0, Number(p.latency_ms ?? 0) || 0),
      keyLabel: typeof p.keyLabel === 'string' ? p.keyLabel : undefined,
      isFreeTier: typeof p.isFreeTier === 'boolean' ? p.isFreeTier : undefined,
      replyPreview: typeof p.replyPreview === 'string' ? p.replyPreview : undefined,
      usage: usageRaw
        ? {
            promptTokens: Math.max(0, Number(usageRaw.prompt_tokens ?? 0) || 0),
            completionTokens: Math.max(0, Number(usageRaw.completion_tokens ?? 0) || 0),
            costUsd: Math.max(0, Number(usageRaw.cost_usd ?? 0) || 0),
          }
        : undefined,
      upstreamStatus: p.upstream_status != null ? Number(p.upstream_status) : undefined,
      error: typeof p.error === 'string' ? p.error : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      stage: 'network_error',
      keyValid: false,
      chatOk: false,
      provider: 'openrouter',
      model,
      hint: null,
      latencyMs: 0,
      error: err instanceof Error ? err.message : 'Gagal menjalankan tes koneksi OpenRouter.',
    };
  }
}

export type OpenRouterQuotaInfo = {
  ok: boolean;
  configured: boolean;
  isFreeTier?: boolean;
  limit?: number | null;
  limitRemaining?: number | null;
  usageDaily?: number | null;
  rateLimit?: { requests?: number; interval?: string } | null;
  hint?: string | null;
  error?: string;
};

export async function getOpenRouterQuota(
  invokeFn?: (
    functionName: string,
    options: { body: Record<string, unknown> },
  ) => Promise<{ data: unknown; error: { message?: string } | null }>,
): Promise<OpenRouterQuotaInfo> {
  try {
    const invoker =
      invokeFn ??
      ((fnName: string, opts: { body: Record<string, unknown> }) =>
        supabase.functions.invoke(fnName, opts));
    const { data, error } = await invoker('planner-ai-proxy', {
      body: { action: 'quota', provider: 'openrouter' },
    });
    if (error && !data) {
      return {
        ok: false,
        configured: false,
        error: await extractInvokeErrorMessage(error, 'Gagal mengambil kuota OpenRouter.'),
      };
    }
    const p = (data ?? {}) as Record<string, unknown>;
    const rawIsFree =
      typeof p.isFreeTier === 'boolean'
        ? p.isFreeTier
        : typeof p.is_free_tier === 'boolean'
          ? p.is_free_tier
          : undefined;
    const rawLimit = p.limit != null ? Number(p.limit) : null;
    const rawRemaining =
      p.limitRemaining != null
        ? Number(p.limitRemaining)
        : p.remaining != null
          ? Number(p.remaining)
          : null;
    const rawUsageDaily =
      p.usageDaily != null
        ? Number(p.usageDaily)
        : p.usage_daily != null
          ? Number(p.usage_daily)
          : p.free_model_daily_requests != null
            ? Number(p.free_model_daily_requests)
            : null;
    const rawRateLimit =
      (p.rateLimit as { requests?: number; interval?: string } | null) ??
      (p.rate_limit_requests != null || p.rate_limit_interval != null
        ? {
            requests: p.rate_limit_requests != null ? Number(p.rate_limit_requests) : 20,
            interval: typeof p.rate_limit_interval === 'string' ? p.rate_limit_interval : '1m',
          }
        : null);
    return {
      ok: Boolean(p.ok),
      configured: Boolean(p.configured ?? p.ok),
      isFreeTier: rawIsFree,
      limit: Number.isFinite(rawLimit) ? rawLimit : null,
      limitRemaining: rawRemaining !== null && Number.isFinite(rawRemaining) ? rawRemaining : null,
      usageDaily: rawUsageDaily !== null && Number.isFinite(rawUsageDaily) ? rawUsageDaily : null,
      rateLimit: rawRateLimit,
      hint: typeof p.hint === 'string' ? p.hint : null,
      error: typeof p.error === 'string' ? p.error : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      configured: false,
      error: err instanceof Error ? err.message : 'Gagal menghubungi planner-ai-proxy.',
    };
  }
}

export async function deleteOpenRouterApiKey(): Promise<{ ok: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('planner-ai-proxy', {
      body: {
        action: 'delete_key',
        provider: 'openrouter',
      },
    });
    if (error) {
      return { ok: false, error: error.message || 'Gagal menghapus kunci OpenRouter.' };
    }
    const payload = (data ?? {}) as { ok?: boolean; error?: string };
    return { ok: Boolean(payload.ok), error: payload.error };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menghapus kunci OpenRouter.',
    };
  }
}

export async function loadOrgModelConfig(orgId: string): Promise<OrgModelConfig> {
  if (!orgId || orgId === 'demo') {
    return { ...DEFAULT_ORG_MODEL_CONFIG };
  }
  const { data, error } = await supabase
    .from('planner_agent_model_configs')
    .select('primary_model, fallback_models, vision_model, max_retries, temperature, updated_at')
    .eq('org_id', orgId)
    .maybeSingle();

  if (error || !data) {
    return { ...DEFAULT_ORG_MODEL_CONFIG };
  }
  const row = data as {
    primary_model?: string;
    fallback_models?: unknown;
    vision_model?: string;
    max_retries?: number;
    temperature?: number;
    updated_at?: string;
  };
  return normalizeOrgModelConfig({
    primaryModel: row.primary_model,
    fallbackModels: Array.isArray(row.fallback_models) ? row.fallback_models.map(String) : undefined,
    visionModel: row.vision_model,
    maxRetries: row.max_retries,
    temperature: Number(row.temperature ?? 0.1),
    updatedAt: row.updated_at,
  });
}

export async function saveOrgModelConfig(
  orgId: string,
  userId: string,
  input: OrgModelConfig,
): Promise<{ ok: boolean; config: OrgModelConfig; error?: string }> {
  const normalized = normalizeOrgModelConfig(input);
  if (!orgId || orgId === 'demo') {
    return { ok: false, config: normalized, error: 'Konfigurasi model hanya berlaku pada organisasi nyata.' };
  }
  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from('planner_agent_model_configs')
    .upsert(
      {
        org_id: orgId,
        primary_model: normalized.primaryModel,
        fallback_models: normalized.fallbackModels,
        vision_model: normalized.visionModel,
        max_retries: normalized.maxRetries,
        temperature: normalized.temperature,
        updated_by: userId,
        updated_at: nowIso,
      },
      { onConflict: 'org_id' },
    );
  if (error) {
    return { ok: false, config: normalized, error: error.message || 'Gagal menyimpan konfigurasi model.' };
  }
  return { ok: true, config: { ...normalized, updatedAt: nowIso } };
}

const PLATFORM_FREE_CHAIN_CACHE_TTL_MS = 60_000;
let platformFreeChainCache: {
  at: number;
  models: string[];
  source: 'db' | 'default';
  missingTable: boolean;
  updatedAt?: string;
} | null = null;

export function clearPlatformFreeModelChainCache(): void {
  platformFreeChainCache = null;
}

export function sanitizeFreeModelList(models: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of models) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed || !trimmed.endsWith(':free') || /[\s?#]/.test(trimmed)) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export async function loadPlatformFreeModelConfigMeta(opts?: {
  forceRefresh?: boolean;
}): Promise<{
  models: string[];
  source: 'db' | 'default';
  missingTable: boolean;
  updatedAt?: string;
}> {
  if (
    !opts?.forceRefresh &&
    platformFreeChainCache &&
    Date.now() - platformFreeChainCache.at < PLATFORM_FREE_CHAIN_CACHE_TTL_MS
  ) {
    return {
      models: [...platformFreeChainCache.models],
      source: platformFreeChainCache.source,
      missingTable: platformFreeChainCache.missingTable,
      updatedAt: platformFreeChainCache.updatedAt,
    };
  }

  const fallback = sanitizeFreeModelList(DEFAULT_MODEL_FALLBACK_CHAIN);
  try {
    const { data, error } = await supabase
      .from('planner_platform_ai_config')
      .select('free_model_chain, updated_at')
      .eq('id', 'global')
      .maybeSingle();

    if (error) {
      const code = String((error as { code?: string }).code ?? '');
      const msg = String(error.message ?? '').toLowerCase();
      const missingTable =
        code === '42P01' ||
        code === 'PGRST205' ||
        msg.includes('planner_platform_ai_config') ||
        msg.includes('does not exist') ||
        msg.includes('schema cache');
      const result = {
        models: fallback,
        source: 'default' as const,
        missingTable,
      };
      platformFreeChainCache = { at: Date.now(), ...result };
      return { ...result, models: [...result.models] };
    }

    const row = data as { free_model_chain?: unknown; updated_at?: string } | null;
    const rawList = Array.isArray(row?.free_model_chain)
      ? row.free_model_chain.map((m) => String(m ?? ''))
      : [];
    const cleaned = sanitizeFreeModelList(rawList);
    if (cleaned.length > 0) {
      const result = {
        models: cleaned,
        source: 'db' as const,
        missingTable: false,
        updatedAt: row?.updated_at,
      };
      platformFreeChainCache = { at: Date.now(), ...result };
      return { ...result, models: [...result.models] };
    }

    const result = {
      models: fallback,
      source: 'default' as const,
      missingTable: false,
      updatedAt: row?.updated_at,
    };
    platformFreeChainCache = { at: Date.now(), ...result };
    return { ...result, models: [...result.models] };
  } catch {
    return { models: fallback, source: 'default', missingTable: false };
  }
}

export async function loadPlatformFreeModelChain(opts?: {
  forceRefresh?: boolean;
}): Promise<string[]> {
  const meta = await loadPlatformFreeModelConfigMeta(opts);
  return meta.models;
}

export async function savePlatformFreeModelChain(
  models: readonly string[],
  userId?: string | null,
): Promise<{ ok: boolean; models: string[]; error?: string }> {
  const trimmedInputs = models.map((m) => String(m ?? '').trim()).filter(Boolean);
  const invalid = trimmedInputs.filter((m) => !m.endsWith(':free') || /[\s?#]/.test(m));
  if (invalid.length > 0) {
    return {
      ok: false,
      models: sanitizeFreeModelList(trimmedInputs),
      error: `Hanya model berakhiran ":free" yang diizinkan (tidak valid: ${invalid[0]}).`,
    };
  }
  const clean = sanitizeFreeModelList(trimmedInputs);
  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from('planner_platform_ai_config')
    .upsert(
      {
        id: 'global',
        free_model_chain: clean,
        updated_by: userId ?? null,
        updated_at: nowIso,
      },
      { onConflict: 'id' },
    );
  if (error) {
    return {
      ok: false,
      models: clean,
      error: error.message || 'Gagal menyimpan rantai model gratis platform.',
    };
  }
  clearPlatformFreeModelChainCache();
  return {
    ok: true,
    models: clean.length > 0 ? clean : sanitizeFreeModelList(DEFAULT_MODEL_FALLBACK_CHAIN),
  };
}

const ROLE_ORDER: Record<ChatMessageItem['role'], number> = {
  user: 0,
  assistant: 1,
  system: 2,
};

export function sortChatMessagesChronologically(items: ChatMessageItem[]): ChatMessageItem[] {
  return [...items].sort((a, b) => {
    const ta = Date.parse(a.createdAt || '');
    const tb = Date.parse(b.createdAt || '');
    const aMs = Number.isFinite(ta) ? ta : 0;
    const bMs = Number.isFinite(tb) ? tb : 0;
    if (aMs !== bMs) return aMs - bMs;
    const ra = ROLE_ORDER[a.role] ?? 1;
    const rb = ROLE_ORDER[b.role] ?? 1;
    if (ra !== rb) return ra - rb;
    return String(a.id).localeCompare(String(b.id));
  });
}

export async function loadChatHistory(
  orgId: string,
  limit = 50,
  sessionId?: string | null,
): Promise<ChatMessageItem[]> {
  if (!orgId || orgId === 'demo') return [];
  let query = supabase
    .from('planner_agent_chat_messages')
    .select(
      'id, session_id, run_id, role, agent_id, content, attachments, tool_trace, evidence_refs, model_used, degraded, prompt_tokens, completion_tokens, cost_usd, latency_ms, mode, created_at',
    )
    .eq('org_id', orgId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (sessionId) {
    query = query.eq('session_id', sessionId);
  }

  const { data, error } = await query;

  if (error || !Array.isArray(data)) return [];
  const mapped = data.map((row) => {
    const r = row as Record<string, unknown>;
    return {
      id: String(r.id || ''),
      runId: r.run_id ? String(r.run_id) : null,
      role: (r.role === 'user' || r.role === 'system' ? r.role : 'assistant') as ChatMessageItem['role'],
      agentId: String(r.agent_id || 'manager'),
      content: String(r.content || ''),
      attachments: Array.isArray(r.attachments) ? (r.attachments as ChatAttachment[]) : [],
      toolTrace: Array.isArray(r.tool_trace) ? (r.tool_trace as ChatToolTraceItem[]) : [],
      evidenceRefs: normalizeEvidenceRefs(r.evidence_refs),
      modelUsed: r.model_used ? String(r.model_used) : null,
      degraded: Boolean(r.degraded),
      promptTokens: Number(r.prompt_tokens ?? 0) || 0,
      completionTokens: Number(r.completion_tokens ?? 0) || 0,
      costUsd: Number(r.cost_usd ?? 0) || 0,
      latencyMs: r.latency_ms != null ? Number(r.latency_ms) : null,
      createdAt: String(r.created_at || ''),
      sessionId: r.session_id ? String(r.session_id) : null,
      mode: r.mode === 'execute' ? ('execute' as const) : ('dry_run' as const),
    };
  });
  return sortChatMessagesChronologically(mapped);
}

export async function sendAgentChatMessage(params: {
  text: string;
  mode?: 'dry_run' | 'execute';
  attachments?: ChatAttachment[];
  modelOverride?: string;
  sessionId?: string | null;
  scopeType?: 'global' | 'proyek' | 'domain' | 'rencana' | 'langkah' | 'temuan';
  scopeId?: string | null;
  scopeLabel?: string | null;
  rollingSummary?: string | null;
  invokeFn?: (
    functionName: string,
    options: { body: Record<string, unknown> },
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
}): Promise<AgentRunResponse> {
  const trimmed = String(params.text ?? '').trim();
  const mode: 'dry_run' | 'execute' = params.mode === 'dry_run' ? 'dry_run' : 'execute';
  if (!trimmed) {
    return {
      ok: false,
      runId: null,
      mode,
      sopId: null,
      agentId: 'manager',
      tier: 'rendah',
      modelUsed: null,
      degraded: false,
      attemptedModels: [],
      llmStatus: 'input_kosong',
      telemetry: {
        promptTokens: 0,
        completionTokens: 0,
        costUsd: 0,
        latencyMs: 0,
        retryCount: 0,
        validationOk: false,
      },
      status: 'draft',
      explanation: 'Isi pesan atau perintah untuk Manager terlebih dahulu.',
      evidenceRefs: [],
      toolTrace: [],
      errorCode: 'input_kosong',
    };
  }

  try {
    const invoker =
      params.invokeFn ??
      ((fnName: string, opts: { body: Record<string, unknown> }) =>
        supabase.functions.invoke(fnName, opts));
    const { data, error } = await invoker('planner-agent-run', {
      body: {
        text: trimmed,
        mode,
        attachments: params.attachments ?? [],
        ...(params.modelOverride ? { model_override: params.modelOverride } : {}),
        ...(params.sessionId ? { session_id: params.sessionId } : {}),
        ...(params.scopeType ? { scope_type: params.scopeType } : {}),
        ...(params.scopeId ? { scope_id: params.scopeId } : {}),
        ...(params.scopeLabel ? { scope_label: params.scopeLabel } : {}),
        ...(params.rollingSummary ? { rolling_summary: params.rollingSummary } : {}),
      },
    });

    if (error && !data) {
      const errMsg = await extractInvokeErrorMessage(error, 'Gagal menghubungi planner-agent-run.');
      return {
        ok: false,
        runId: null,
        mode,
        sopId: null,
        agentId: 'manager',
        tier: 'rendah',
        modelUsed: null,
        degraded: false,
        attemptedModels: [],
        llmStatus: 'invoke_error',
        telemetry: {
          promptTokens: 0,
          completionTokens: 0,
          costUsd: 0,
          latencyMs: 0,
          retryCount: 0,
          validationOk: false,
        },
        status: 'draft',
        explanation: errMsg,
        evidenceRefs: [],
        toolTrace: [],
        errorCode: 'invoke_error',
      };
    }

    const p = (data ?? {}) as Record<string, unknown>;
    const tel = (p.telemetry ?? {}) as Record<string, unknown>;
    const code = typeof p.code === 'string' ? p.code : undefined;
    const llmStatus = String(p.llm_status || code || 'unknown');
    const explanation =
      typeof p.penjelasan === 'string'
        ? p.penjelasan
        : typeof p.fix_hint === 'string'
          ? p.fix_hint
          : 'Permintaan diproses oleh server agen.';

    return {
      ok: !code,
      runId: p.run_id ? String(p.run_id) : null,
      mode: p.mode === 'dry_run' ? 'dry_run' : 'execute',
      sopId: p.sop_id ? String(p.sop_id) : null,
      agentId: String(p.agent_id || 'manager'),
      tier: String(p.tier || 'rendah'),
      modelUsed: p.model_used ? String(p.model_used) : null,
      degraded: Boolean(p.degraded),
      attemptedModels: Array.isArray(p.attempted_models) ? p.attempted_models.map(String) : [],
      llmStatus,
      sessionId: p.session_id ? String(p.session_id) : params.sessionId ?? null,
      telemetry: {
        promptTokens: Number(tel.prompt_tokens ?? 0) || 0,
        completionTokens: Number(tel.completion_tokens ?? 0) || 0,
        costUsd: Number(tel.cost_usd ?? 0) || 0,
        latencyMs: Number(tel.latency_ms ?? 0) || 0,
        retryCount: Number(tel.retry_count ?? 0) || 0,
        validationOk: Boolean(tel.validation_ok),
      },
      status: String(p.status || 'draft'),
      explanation,
      evidenceRefs: normalizeEvidenceRefs(p.evidence_refs),
      toolTrace: Array.isArray(p.tool_trace) ? (p.tool_trace as ChatToolTraceItem[]) : [],
      errorCode: code,
    };
  } catch (err) {
    return {
      ok: false,
      runId: null,
      mode,
      sopId: null,
      agentId: 'manager',
      tier: 'rendah',
      modelUsed: null,
      degraded: false,
      attemptedModels: [],
      llmStatus: 'network_error',
      telemetry: {
        promptTokens: 0,
        completionTokens: 0,
        costUsd: 0,
        latencyMs: 0,
        retryCount: 0,
        validationOk: false,
      },
      status: 'draft',
      explanation: err instanceof Error ? err.message : 'Koneksi ke planner-agent-run terputus.',
      evidenceRefs: [],
      toolTrace: [],
      errorCode: 'network_error',
    };
  }
}
