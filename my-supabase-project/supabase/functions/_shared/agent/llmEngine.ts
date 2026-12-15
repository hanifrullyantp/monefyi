import type { AgentId } from './agentSpec.ts';
import { validateToolArgs } from './loop.ts';
import type { ToolDef } from './registry.ts';
import { admitRun, type ModelTier } from './runtime.ts';

export type OpenRouterFreeModelSpec = {
  id: string;
  name: string;
  contextLength: number;
  supportsTools: boolean;
  supportsStructuredOutputs: boolean;
  supportsVision: boolean;
  pricingPromptUsd: number;
  pricingCompletionUsd: number;
};

/**
 * Daftar model gratis yang sudah dicabut/mati atau tidak dapat dipakai langsung di OpenRouter :free.
 * Dikeluarkan otomatis dari konfigurasi org lama agar tidak memicu HTTP 404/Empty.
 */
export const DEPRECATED_FREE_MODELS: readonly string[] = [
  'particle-ai/particle-1:free',
  'baidu/ernie-5.5-flash-preview:free',
] as const;

const DEPRECATED_FREE_SET = new Set<string>(DEPRECATED_FREE_MODELS);

/**
 * Daftar 6 model gratis OpenRouter aktif terverifikasi live via planner-ai-proxy
 * (pengujian langsung 15 Des 2026: semua mendukung chat JSON & tools dengan reasoning=true;
 *  particle-ai/particle-1:free 404 dihapus, google/gemma-4 & z-ai/glm-5.3 429 dipindahkan keluar utama).
 */
export const FREE_OPENROUTER_MODELS: readonly OpenRouterFreeModelSpec[] = [
  {
    id: 'meta/muse-ember-1.1:free',
    name: 'Meta: Muse Ember 1.1 (free)',
    contextLength: 1_048_576,
    supportsTools: true,
    supportsStructuredOutputs: true,
    supportsVision: false,
    pricingPromptUsd: 0,
    pricingCompletionUsd: 0,
  },
  {
    id: 'nvidia/nemotron-3.5-super-vl:free',
    name: 'NVIDIA: Nemotron 3.5 Super VL (free)',
    contextLength: 1_000_000,
    supportsTools: true,
    supportsStructuredOutputs: true,
    supportsVision: true,
    pricingPromptUsd: 0,
    pricingCompletionUsd: 0,
  },
  {
    id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    name: 'NVIDIA: Nemotron 3 Ultra (free)',
    contextLength: 1_000_000,
    supportsTools: true,
    supportsStructuredOutputs: false,
    supportsVision: false,
    pricingPromptUsd: 0,
    pricingCompletionUsd: 0,
  },
  {
    id: 'liquid/lfm-3-1.7b:free',
    name: 'Liquid: LFM-3 1.7B (free)',
    contextLength: 262_144,
    supportsTools: true,
    supportsStructuredOutputs: true,
    supportsVision: false,
    pricingPromptUsd: 0,
    pricingCompletionUsd: 0,
  },
  {
    id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    name: 'NVIDIA: Nemotron 3 Nano Omni 30B (free)',
    contextLength: 256_000,
    supportsTools: true,
    supportsStructuredOutputs: false,
    supportsVision: false,
    pricingPromptUsd: 0,
    pricingCompletionUsd: 0,
  },
  {
    id: 'recursive/flint-v1.1:free',
    name: 'Recursive: Flint v1.1 (free)',
    contextLength: 262_144,
    supportsTools: true,
    supportsStructuredOutputs: true,
    supportsVision: false,
    pricingPromptUsd: 0,
    pricingCompletionUsd: 0,
  },
] as const;

export const DEFAULT_VISION_MODEL = 'nvidia/nemotron-3.5-super-vl:free';

export const DEFAULT_MODEL_FALLBACK_CHAIN: readonly string[] = FREE_OPENROUTER_MODELS.map((m) => m.id);

export const DEFAULT_FAST_FREE_MODELS: readonly string[] = [
  'meta/muse-ember-1.1:free',
  'liquid/lfm-3-1.7b:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3.5-super-vl:free',
] as const;

export function isDeprecatedFreeModel(modelId: string | null | undefined): boolean {
  const clean = String(modelId ?? '').trim();
  return clean ? DEPRECATED_FREE_SET.has(clean) : false;
}

export function isReasoningFreeModel(modelId: string | null | undefined): boolean {
  const clean = String(modelId ?? '').trim().toLowerCase();
  return clean.endsWith(':free') && clean !== 'scaledown/toolcall:free';
}

export function getFreeModelSpec(modelId: string): OpenRouterFreeModelSpec | null {
  return FREE_OPENROUTER_MODELS.find((m) => m.id === modelId) ?? null;
}

const SOP_FEW_SHOT: Record<string, string> = {
  catat_biaya_proyek:
    'Contoh: user="beli semen 20 sak 1,6jt di TB Maju" -> {"thought":"Cari proyek dulu sebelum prepare_entry","tool_name":"find_project","tool_args":{"query":"semen"},"answer":"","needs_clarification":false,"question":"","evidence_refs":[]}',
  tanya_kas_proyek:
    'Contoh: user="cek kas proyek Ruko" -> {"thought":"Cari proyek Ruko untuk cek saldo kas","tool_name":"find_project","tool_args":{"query":"Ruko"},"answer":"","needs_clarification":false,"question":"","evidence_refs":[]}',
  minta_update_progres_lapangan:
    'Contoh: user="progres pasang bata 50%" -> {"thought":"Siapkan draft update progres wajib foto bukti","tool_name":"prepare_progress_update","tool_args":{"work_item_id":"","progress_pct":50},"answer":"","needs_clarification":true,"question":"Sebutkan nama/ID pekerjaan dan lampirkan foto bukti.","evidence_refs":[]}',
  default:
    'Contoh: {"thought":"Cek proyek aktif di ringkasan konteks","tool_name":null,"tool_args":{},"answer":"Berdasarkan data konteks, ada 3 proyek aktif.","needs_clarification":false,"question":"","evidence_refs":["planner_projects:summary"]}',
};

export type CompactPromptInput = {
  sopId: string | null;
  agentId: AgentId;
  userText: string;
  contextSummary: Record<string, unknown>;
  allowedTools: readonly ToolDef[];
  hasAttachments?: boolean;
};

export function buildCompactSopPrompt(input: CompactPromptInput): {
  systemPrompt: string;
  userPrompt: string;
} {
  const cappedTools = input.allowedTools.slice(0, 8);
  const toolsSchema = cappedTools.map((t) => ({
    name: t.name,
    risk: t.risk,
    args: t.args.map((a) => `${a.name}:${a.type}${a.required ? '*' : ''}`),
  }));
  const fewShot = (input.sopId && SOP_FEW_SHOT[input.sopId]) || SOP_FEW_SHOT.default;

  const systemPrompt = [
    `Anda agen Froyek (${input.agentId}, SOP=${input.sopId || 'umum'}) berbahasa Indonesia singkat & jujur.`,
    'ATURAN KETAT: Hanya pakai angka/ID yang ada di konteks atau hasil tool. DILARANG mengarang nominal, menghapus data, atau mengirim pesan ke pihak luar.',
    'Keluarkan HANYA 1 objek JSON valid sesuai skema:',
    '{"thought":string,"tool_name":string|null,"tool_args":object,"answer":string,"needs_clarification":boolean,"question":string,"evidence_refs":string[]}',
    `Tools (maks 1 tool per giliran): ${JSON.stringify(toolsSchema)}`,
    fewShot,
    input.hasAttachments
      ? 'Ada lampiran foto: ekstrak detail faktual dari gambar (progres/nota) dan sertakan evidence_refs.'
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const trimmedContext = JSON.stringify(input.contextSummary).slice(0, 3000);
  const userPrompt = `Permintaan: ${input.userText}\nKonteks ringkas org: ${trimmedContext}`;

  return { systemPrompt, userPrompt };
}

export type ParsedAgentTurn = {
  thought: string;
  toolName: string | null;
  toolArgs: Record<string, unknown>;
  answer: string;
  needsClarification: boolean;
  question: string;
  evidenceRefs: string[];
};

function stripModelWrappers(raw: string): string {
  let s = String(raw ?? '').trim();
  s = s.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    s = fenced[1].trim();
  }
  const firstBrace = s.indexOf('{');
  const lastBrace = s.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    s = s.slice(firstBrace, lastBrace + 1);
  }
  return s;
}

export function parseAndValidateAgentJson(
  rawText: string,
  allowedTools: readonly ToolDef[],
): { ok: true; turn: ParsedAgentTurn } | { ok: false; error: string } {
  const cleaned = stripModelWrappers(rawText);
  if (!cleaned) {
    return { ok: false, error: 'Respons model kosong dan bukan JSON.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    return {
      ok: false,
      error: `JSON tidak valid: ${err instanceof Error ? err.message : 'parse gagal'}. Kembalikan tepat 1 objek JSON tanpa teks tambahan.`,
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Keluaran harus berupa objek JSON.' };
  }

  const obj = parsed as Record<string, unknown>;
  const toolNameRaw = obj.tool_name;
  const toolName =
    toolNameRaw === null || toolNameRaw === undefined || String(toolNameRaw).trim() === ''
      ? null
      : String(toolNameRaw).trim();

  let sanitizedArgs: Record<string, unknown> = {};
  if (toolName) {
    const toolDef = allowedTools.find((t) => t.name === toolName);
    if (!toolDef) {
      return {
        ok: false,
        error: `Tool "${toolName}" tidak diizinkan untuk agen ini. Pilihan sah: ${allowedTools.map((t) => t.name).join(', ') || 'null'}.`,
      };
    }
    const rawArgs = obj.tool_args ?? {};
    const argCheck = validateToolArgs(toolDef, rawArgs);
    if (!argCheck.ok) {
      return {
        ok: false,
        error: `Argumen tool ${toolName} tidak sah (${argCheck.error.code}): ${argCheck.error.message_id}`,
      };
    }
    sanitizedArgs = argCheck.sanitized;
  }

  const rawRefs = Array.isArray(obj.evidence_refs) ? obj.evidence_refs : [];
  const evidenceRefs = rawRefs
    .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
    .map((r) => r.trim());

  const answer = typeof obj.answer === 'string' ? obj.answer.trim() : '';
  const question = typeof obj.question === 'string' ? obj.question.trim() : '';
  const needsClarification = Boolean(obj.needs_clarification);

  if (!toolName && !answer && !question) {
    return {
      ok: false,
      error: 'Harus mengisi tool_name, answer, atau question.',
    };
  }

  return {
    ok: true,
    turn: {
      thought: typeof obj.thought === 'string' ? obj.thought.trim() : '',
      toolName,
      toolArgs: sanitizedArgs,
      answer,
      needsClarification,
      question,
      evidenceRefs,
    },
  };
}

export type LlmCallRequest = {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  repairMessage?: string;
  temperature: number;
  maxTokens: number;
  useStructuredOutputs: boolean;
  hasAttachments: boolean;
};

export type LlmCallResult =
  | {
      ok: true;
      text: string;
      model: string;
      promptTokens: number;
      completionTokens: number;
      costUsd: number;
      latencyMs: number;
    }
  | {
      ok: false;
      httpStatus: number;
      code: string;
      error: string;
      latencyMs: number;
    };

export type LlmCaller = (req: LlmCallRequest) => Promise<LlmCallResult>;

export type FallbackExecutionInput = {
  sopId: string | null;
  agentId: AgentId;
  tier: ModelTier;
  userText: string;
  contextSummary: Record<string, unknown>;
  allowedTools: readonly ToolDef[];
  modelChain?: readonly string[];
  visionModel?: string;
  hasAttachments?: boolean;
  maxRepairRetries?: number;
  temperature?: number;
  maxTokens?: number;
  killSwitch: boolean;
  planType: string;
  usedRuns: number;
  usedTokens: number;
  backoffMs?: number;
};

export type FallbackExecutionOutcome =
  | {
      ok: true;
      turn: ParsedAgentTurn;
      modelUsed: string;
      degraded: boolean;
      attemptedModels: string[];
      retryCount: number;
      validationOk: boolean;
      promptTokens: number;
      completionTokens: number;
      costUsd: number;
      latencyMs: number;
    }
  | {
      ok: false;
      code: string;
      error: string;
      attemptedModels: string[];
      degraded: boolean;
      retryCount: number;
      validationOk: boolean;
      promptTokens: number;
      completionTokens: number;
      costUsd: number;
      latencyMs: number;
    };

function isRetriableUpstreamStatus(status: number): boolean {
  // 400 (mis. json mode tidak didukung) dan 404 (model gratis hilang) → pindah ke model berikutnya.
  return status === 400 || status === 402 || status === 404 || status === 408 || status === 429 || status >= 500;
}

function sleepMs(ms: number): Promise<void> {
  if (!Number.isFinite(ms) || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Menjalankan panggilan LLM dengan:
 * - temperatur rendah untuk tool-call (default 0.1),
 * - rantai fallback model saat 429/402/5xx dengan penanda degraded=true,
 * - maksimal 1 auto-repair JSON/argumen per model saat output tidak valid.
 */
export async function executeWithFallbackAndRepair(
  input: FallbackExecutionInput,
  caller: LlmCaller,
): Promise<FallbackExecutionOutcome> {
  const admit = admitRun({
    killSwitch: input.killSwitch,
    planType: input.planType,
    usedRuns: input.usedRuns,
    usedTokens: input.usedTokens,
    iteration: 1,
    tokens: 0,
    costIdr: 0,
  });
  if (!admit.ok) {
    return {
      ok: false,
      code: admit.error.code,
      error: admit.error.message_id,
      attemptedModels: [],
      degraded: false,
      retryCount: 0,
      validationOk: false,
      promptTokens: 0,
      completionTokens: 0,
      costUsd: 0,
      latencyMs: 0,
    };
  }

  const baseChain =
    input.modelChain && input.modelChain.length > 0
      ? [...input.modelChain]
      : [...DEFAULT_MODEL_FALLBACK_CHAIN];
  const visionId = input.visionModel || DEFAULT_VISION_MODEL;
  const orderedChain = input.hasAttachments
    ? [visionId, ...baseChain.filter((m) => m !== visionId)]
    : baseChain;

  const { systemPrompt, userPrompt } = buildCompactSopPrompt({
    sopId: input.sopId,
    agentId: input.agentId,
    userText: input.userText,
    contextSummary: input.contextSummary,
    allowedTools: input.allowedTools,
    hasAttachments: input.hasAttachments,
  });

  const maxRepairRetries = Math.min(2, Math.max(0, input.maxRepairRetries ?? 1));
  const temperature = typeof input.temperature === 'number' ? input.temperature : 0.1;
  const maxTokens = typeof input.maxTokens === 'number' ? input.maxTokens : 900;
  const backoffMs = typeof input.backoffMs === 'number' ? input.backoffMs : 150;

  const attemptedModels: string[] = [];
  let promptTokens = 0;
  let completionTokens = 0;
  let costUsd = 0;
  let latencyMs = 0;
  let retryCount = 0;
  let lastErrorCode = 'semua_model_gagal';
  let lastErrorMsg = 'Semua model dalam rantai fallback gagal merespons.';

  for (let idx = 0; idx < orderedChain.length; idx += 1) {
    const modelId = orderedChain[idx];
    const degraded = idx > 0;
    attemptedModels.push(modelId);
    const spec = getFreeModelSpec(modelId);
    const useStructuredOutputs = spec ? spec.supportsStructuredOutputs : false;

    let repairMessage: string | undefined;
    for (let attempt = 0; attempt <= maxRepairRetries; attempt += 1) {
      const res = await caller({
        model: modelId,
        systemPrompt,
        userPrompt,
        repairMessage,
        temperature,
        maxTokens,
        useStructuredOutputs,
        hasAttachments: Boolean(input.hasAttachments),
      });
      latencyMs += Math.max(0, Math.round(res.latencyMs || 0));

      if (!res.ok) {
        lastErrorCode = res.code || `http_${res.httpStatus}`;
        lastErrorMsg = res.error;
        if (res.httpStatus === 404 && res.code === 'kunci_openrouter_belum_diatur') {
          return {
            ok: false,
            code: 'kunci_openrouter_belum_diatur',
            error: 'Kunci OpenRouter pemilik belum diatur di Pengaturan Kantor AI.',
            attemptedModels,
            degraded: false,
            retryCount,
            validationOk: false,
            promptTokens,
            completionTokens,
            costUsd,
            latencyMs,
          };
        }
        if (isRetriableUpstreamStatus(res.httpStatus)) {
          retryCount += 1;
          await sleepMs(backoffMs * (idx + 1));
          break; // pindah ke model fallback berikutnya
        }
        return {
          ok: false,
          code: lastErrorCode,
          error: lastErrorMsg,
          attemptedModels,
          degraded,
          retryCount,
          validationOk: false,
          promptTokens,
          completionTokens,
          costUsd,
          latencyMs,
        };
      }

      promptTokens += Math.max(0, Math.round(res.promptTokens || 0));
      completionTokens += Math.max(0, Math.round(res.completionTokens || 0));
      costUsd += Math.max(0, Number(res.costUsd || 0));

      const validated = parseAndValidateAgentJson(res.text, input.allowedTools);
      if (validated.ok) {
        return {
          ok: true,
          turn: validated.turn,
          modelUsed: res.model || modelId,
          degraded,
          attemptedModels,
          retryCount,
          validationOk: true,
          promptTokens,
          completionTokens,
          costUsd,
          latencyMs,
        };
      }

      lastErrorCode = 'json_tidak_valid';
      lastErrorMsg = validated.error;
      if (attempt < maxRepairRetries) {
        retryCount += 1;
        repairMessage = `Keluaran sebelumnya ditolak validator: ${validated.error}\nPerbaiki menjadi 1 JSON valid saja.`;
        continue;
      }
      // Gagal setelah auto-repair di model ini -> coba model berikutnya
      break;
    }
  }

  return {
    ok: false,
    code: lastErrorCode,
    error: lastErrorMsg,
    attemptedModels,
    degraded: attemptedModels.length > 1,
    retryCount,
    validationOk: false,
    promptTokens,
    completionTokens,
    costUsd,
    latencyMs,
  };
}
