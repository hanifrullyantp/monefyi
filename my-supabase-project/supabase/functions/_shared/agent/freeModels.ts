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
 * - particle-ai/particle-1:free & baidu/ernie-5.5-flash-preview:free: model dicabut (HTTP 404).
 * - meta/muse-ember-1.1:free: model mati permanen di OpenRouter (HTTP 404 terverifikasi live 16 Des 2026),
 *   dihapus dari rantai utama agar tidak memicu 404/Empty dan fallback kosong.
 */
export const DEPRECATED_FREE_MODELS: readonly string[] = [
  'particle-ai/particle-1:free',
  'baidu/ernie-5.5-flash-preview:free',
  'meta/muse-ember-1.1:free',
] as const;

const DEPRECATED_FREE_SET = new Set<string>(DEPRECATED_FREE_MODELS);

/**
 * Daftar 5 model gratis OpenRouter aktif terverifikasi live via planner-ai-proxy
 * (pengujian langsung 15 Des 2026: semua mendukung chat JSON & tools dengan reasoning=true;
 *  particle-ai/particle-1:free & meta/muse-ember-1.1:free 404 dihapus,
 *  google/gemma-4 & z-ai/glm-5.3 429 dipindahkan keluar utama).
 */
export const FREE_OPENROUTER_MODELS: readonly OpenRouterFreeModelSpec[] = [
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
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'liquid/lfm-3-1.7b:free',
] as const;

export function getFreeModelSpec(modelId: string): OpenRouterFreeModelSpec | null {
  return FREE_OPENROUTER_MODELS.find((m) => m.id === modelId) ?? null;
}

export function isDeprecatedFreeModel(modelId: string | null | undefined): boolean {
  const clean = String(modelId ?? '').trim();
  return clean ? DEPRECATED_FREE_SET.has(clean) : false;
}

export function isReasoningFreeModel(modelId: string | null | undefined): boolean {
  const clean = String(modelId ?? '').trim().toLowerCase();
  return clean.endsWith(':free') && clean !== 'scaledown/toolcall:free';
}
