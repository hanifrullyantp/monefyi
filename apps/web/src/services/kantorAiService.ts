import {
  DEFAULT_MODEL_FALLBACK_CHAIN,
  DEFAULT_VISION_MODEL,
  FREE_OPENROUTER_MODELS,
  type OpenRouterFreeModelSpec,
} from '@agent-core/llmEngine';
import type { AgentId } from '@agent-core/agentSpec';
import { supabase } from '../lib/supabase';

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
  createdAt: string;
};

export type OpenRouterStatus = {
  configured: boolean;
  hint: string | null;
  error?: string;
};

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
  const primaryCandidate =
    typeof raw?.primaryModel === 'string' && raw.primaryModel.trim().length > 0
      ? raw.primaryModel.trim()
      : DEFAULT_ORG_MODEL_CONFIG.primaryModel;

  const fallbackRaw = Array.isArray(raw?.fallbackModels)
    ? raw.fallbackModels.map((m) => String(m || '').trim()).filter(Boolean)
    : [];
  const dedupedFallback = Array.from(
    new Set([
      primaryCandidate,
      ...fallbackRaw.filter((m) => KNOWN_MODEL_IDS.has(m) || m.includes('/')),
      ...DEFAULT_MODEL_FALLBACK_CHAIN,
    ]),
  ).slice(0, 6);

  const visionCandidate =
    typeof raw?.visionModel === 'string' && raw.visionModel.trim().length > 0
      ? raw.visionModel.trim()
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
    };
    const configured = Array.isArray(payload.providers)
      ? payload.providers.includes('openrouter')
      : Array.isArray(payload.configuredProviders)
        ? payload.configuredProviders.includes('openrouter')
        : Boolean((payload.providers as Record<string, boolean> | undefined)?.openrouter);
    const hint = payload.hints?.openrouter ?? payload.keyHints?.openrouter ?? null;
    return {
      configured,
      hint,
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
): Promise<{ ok: boolean; hint: string | null; error?: string }> {
  const trimmed = String(apiKey ?? '').trim();
  if (trimmed.length < 10) {
    return {
      ok: false,
      hint: null,
      error: 'Kunci API OpenRouter tidak valid atau terlalu pendek.',
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke('planner-ai-proxy', {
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
        error: error.message || 'Gagal menyimpan kunci OpenRouter.',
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

export async function loadChatHistory(orgId: string, limit = 50): Promise<ChatMessageItem[]> {
  if (!orgId || orgId === 'demo') return [];
  const { data, error } = await supabase
    .from('planner_agent_chat_messages')
    .select(
      'id, run_id, role, agent_id, content, attachments, tool_trace, evidence_refs, model_used, degraded, prompt_tokens, completion_tokens, cost_usd, latency_ms, created_at',
    )
    .eq('org_id', orgId)
    .order('created_at', { ascending: true })
    .limit(limit);

  if (error || !Array.isArray(data)) return [];
  return data.map((row) => {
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
    };
  });
}

export async function sendAgentChatMessage(params: {
  text: string;
  mode?: 'dry_run' | 'execute';
  attachments?: ChatAttachment[];
  modelOverride?: string;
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
      },
    });

    if (error && !data) {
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
        explanation: error.message || 'Gagal menghubungi planner-agent-run.',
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
