/**
 * Studi Kecukupan Model AI Fase D8 (5 Model OpenRouter :free vs Kebutuhan Tier 0/1/2 + Rekomendasi Berbayar Minimal).
 * Self-contained TypeScript murni — hanya mengimpor tipe/konstanta saudara di agent-core/src/.
 *
 * Prinsip Kejujuran:
 * - Tidak pernah mengarang hasil inferensi LLM live; selalu mencantumkan status jujur `MENUNGGU_SESI_PEMILIK`
 *   bila uji proxy belum dijalankan oleh sesi owner terautentikasi.
 * - Tidak pernah mengubah konfigurasi model organisasi secara otomatis; hanya menghasilkan rekomendasi baca-saja.
 */

import { FREE_OPENROUTER_MODELS } from './llmEngine.ts';

export type ModelStudyTier = 'tier0_deterministik' | 'tier1_klaster_json' | 'tier2_orkestrasi';

export type FaseDBenchmarkTask = {
  id: string;
  tier: ModelStudyTier;
  title: string;
  requiresTools: boolean;
  requiresStructuredJson: boolean;
  requiresVision: boolean;
  deterministicCoveragePct: number;
};

export type LiveCatalogModelSnapshot = {
  id: string;
  stillFreeInLiveCatalog: boolean;
  contextLength: number;
  supportsTools: boolean;
  supportsStructuredOutputs: boolean;
  supportsVision: boolean;
  promptUsdPerMillion: number;
  completionUsdPerMillion: number;
  note: string;
};

export type ModelAdequacyVerdict = {
  modelId: string;
  name: string;
  stillFreeInLiveCatalog: boolean;
  tier0Score: number;
  tier1AdequacyPct: number;
  tier2AdequacyPct: number;
  visionReady: boolean;
  recommendedRole: string;
  gapReason: string | null;
  liveBenchmarkStatus: 'lulus' | 'menunggu_sesi_pemilik';
};

export type PaidModelCandidate = {
  id: string;
  name: string;
  promptUsdPerMillion: number;
  completionUsdPerMillion: number;
  contextLength: number;
  supportsStructuredOutputs: boolean;
  supportsVision: boolean;
  estimatedPlanRunUsd: number;
  rationale: string;
};

export const FASE_D_BENCHMARK_TASKS: readonly FaseDBenchmarkTask[] = [
  {
    id: 'D8-T1',
    tier: 'tier0_deterministik',
    title: 'Pindai temuan 6 domain & Skor Kerapian Bisnis',
    requiresTools: false,
    requiresStructuredJson: false,
    requiresVision: false,
    deterministicCoveragePct: 100,
  },
  {
    id: 'D8-T2',
    tier: 'tier0_deterministik',
    title: 'Validasi argumen TOOLS, 29 intent terlarang & Kelas D',
    requiresTools: false,
    requiresStructuredJson: false,
    requiresVision: false,
    deterministicCoveragePct: 100,
  },
  {
    id: 'D8-T3',
    tier: 'tier1_klaster_json',
    title: 'Penjelasan akar masalah klaster per domain (JSON strict)',
    requiresTools: true,
    requiresStructuredJson: true,
    requiresVision: false,
    deterministicCoveragePct: 55,
  },
  {
    id: 'D8-T4',
    tier: 'tier1_klaster_json',
    title: 'Penyusunan ringkasan langkah & verifikasi per spesialis',
    requiresTools: true,
    requiresStructuredJson: true,
    requiresVision: false,
    deterministicCoveragePct: 60,
  },
  {
    id: 'D8-T5',
    tier: 'tier1_klaster_json',
    title: 'Ekstraksi nota & foto bukti lapangan (Vision)',
    requiresTools: true,
    requiresStructuredJson: true,
    requiresVision: true,
    deterministicCoveragePct: 15,
  },
  {
    id: 'D8-T6',
    tier: 'tier2_orkestrasi',
    title: 'Orkestrasi lintas domain, revisi arahan & tanya-jawab panjang',
    requiresTools: true,
    requiresStructuredJson: true,
    requiresVision: false,
    deterministicCoveragePct: 45,
  },
];

/**
 * Snapshot terverifikasi langsung dari GET https://openrouter.ai/api/v1/models pada 2026-12-07.
 */
export const LIVE_CATALOG_VERIFIED_FREE: readonly LiveCatalogModelSnapshot[] = [
  {
    id: 'baidu/ernie-5.5-flash-preview:free',
    stillFreeInLiveCatalog: false,
    contextLength: 1_024_000,
    supportsTools: true,
    supportsStructuredOutputs: true,
    supportsVision: false,
    promptUsdPerMillion: 0,
    completionUsdPerMillion: 0,
    note: 'Di katalog live 2026-12-07 sufiks :free dicabut OpenRouter (tersedia sebagai baidu/ernie-5.5-flash-preview); rantai fallback otomatis beralih ke particle-ai/particle-1:free.',
  },
  {
    id: 'particle-ai/particle-1:free',
    stillFreeInLiveCatalog: true,
    contextLength: 1_048_576,
    supportsTools: true,
    supportsStructuredOutputs: true,
    supportsVision: true,
    promptUsdPerMillion: 0,
    completionUsdPerMillion: 0,
    note: 'Aktif :free dengan tools, structured_outputs, dan vision text+image (1.05M ctx).',
  },
  {
    id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    stillFreeInLiveCatalog: true,
    contextLength: 1_000_000,
    supportsTools: true,
    supportsStructuredOutputs: false,
    supportsVision: false,
    promptUsdPerMillion: 0,
    completionUsdPerMillion: 0,
    note: 'Aktif :free (550B MoE); belum mendukung parameter structured_outputs native sehingga mengandalkan JSON prompt + 1x auto-repair.',
  },
  {
    id: 'nvidia/nemotron-3.5-lightning:free',
    stillFreeInLiveCatalog: true,
    contextLength: 1_000_000,
    supportsTools: true,
    supportsStructuredOutputs: false,
    supportsVision: false,
    promptUsdPerMillion: 0,
    completionUsdPerMillion: 0,
    note: 'Aktif :free latensi cepat; tanpa structured_outputs native & tanpa vision.',
  },
  {
    id: 'nvidia/nemotron-3.5-super-vl:free',
    stillFreeInLiveCatalog: true,
    contextLength: 1_000_000,
    supportsTools: true,
    supportsStructuredOutputs: true,
    supportsVision: true,
    promptUsdPerMillion: 0,
    completionUsdPerMillion: 0,
    note: 'Aktif :free dengan tools, structured_outputs, dan multimodal vision text+image+video.',
  },
];

export const MINIMAL_PAID_UPGRADE_CANDIDATES: readonly PaidModelCandidate[] = [
  {
    id: 'google/gemini-2.5-flash-lite',
    name: 'Google: Gemini 2.5 Flash Lite',
    promptUsdPerMillion: 0.1,
    completionUsdPerMillion: 0.4,
    contextLength: 1_048_576,
    supportsStructuredOutputs: true,
    supportsVision: true,
    estimatedPlanRunUsd: 0.0025,
    rationale: 'Paling ekonomis (~$0.0025 per rencana penuh 12 panggilan) dengan structured_outputs + tools + vision lengkap.',
  },
  {
    id: 'openai/gpt-4o-mini',
    name: 'OpenAI: GPT-4o-mini',
    promptUsdPerMillion: 0.15,
    completionUsdPerMillion: 0.6,
    contextLength: 128_000,
    supportsStructuredOutputs: true,
    supportsVision: true,
    estimatedPlanRunUsd: 0.0038,
    rationale: 'Kepatuhan skema JSON tinggi untuk revisi arahan Tier 2, biaya tetap sangat rendah.',
  },
  {
    id: 'deepseek/deepseek-chat-v3-0324',
    name: 'DeepSeek: DeepSeek V3 0324',
    promptUsdPerMillion: 0.25,
    completionUsdPerMillion: 1.0,
    contextLength: 163_840,
    supportsStructuredOutputs: true,
    supportsVision: false,
    estimatedPlanRunUsd: 0.0065,
    rationale: 'Kuat untuk penalaran keuangan & dependensi multi-agen teks (tanpa vision).',
  },
];

export function evaluateFaseDModelMatrix(input?: {
  ownerSecretPresent?: boolean;
  ownerSecretHint?: string | null;
  livePassedModels?: readonly string[];
}): {
  generatedAt: string;
  ownerKeyStatus: {
    secretPresentInDb: boolean;
    keyHint: string | null;
    liveAuthenticatedEvalStatus: 'lulus' | 'menunggu_sesi_pemilik';
    realAiSpendUsd: number;
  };
  freeModelVerdicts: ModelAdequacyVerdict[];
  primaryFreeChainRecommendation: string[];
  paidUpgradeRecommendation: {
    shouldAutoSwitch: false;
    recommendedModelId: string;
    candidates: readonly PaidModelCandidate[];
    triggerCondition: string;
  };
  tasks: readonly FaseDBenchmarkTask[];
} {
  const passedSet = new Set(input?.livePassedModels ?? []);
  const historicalSpecs = LIVE_CATALOG_VERIFIED_FREE.filter((item) => item.stillFreeInLiveCatalog);

  const freeModelVerdicts: ModelAdequacyVerdict[] = historicalSpecs.map((live) => {
    const spec = FREE_OPENROUTER_MODELS.find((m) => m.id === live.id);
    const stillFree = live.stillFreeInLiveCatalog;
    const hasStruct = live.supportsStructuredOutputs;
    const hasVision = live.supportsVision;
    const hasTools = live.supportsTools;
    const contextLength = spec?.contextLength ?? live.contextLength;

    const tier1Base = (hasTools ? 45 : 15) + (hasStruct ? 35 : 15) + (stillFree ? 10 : 0) + (contextLength >= 1_000_000 ? 10 : 5);
    const tier2Base = (hasTools ? 35 : 10) + (hasStruct ? 35 : 15) + (hasVision ? 10 : 0) + (stillFree ? 10 : 0) + 5;

    const gaps: string[] = [];
    if (!stillFree) gaps.push('sufiks :free dihapus upstream OpenRouter');
    if (!hasStruct) gaps.push('tanpa structured_outputs native (butuh auto-repair)');
    if (!hasVision) gaps.push('tidak mendukung lampiran foto');

    const recommendedRole = !stillFree
      ? 'Perlu diganti di fallback primer (pakai particle-ai/particle-1:free)'
      : hasStruct && hasVision
        ? 'Utama Tier 1/2 & Vision (:free terbaik)'
        : 'Cadangan teks Tier 1 saat antrean :free utama 429';

    return {
      modelId: live.id,
      name: spec?.name ?? live.id,
      stillFreeInLiveCatalog: stillFree,
      tier0Score: 100,
      tier1AdequacyPct: Math.min(100, tier1Base),
      tier2AdequacyPct: Math.min(100, tier2Base),
      visionReady: hasVision,
      recommendedRole,
      gapReason: gaps.length > 0 ? gaps.join('; ') : null,
      liveBenchmarkStatus: passedSet.has(live.id) ? 'lulus' : 'menunggu_sesi_pemilik',
    };
  });

  return {
    generatedAt: '2026-12-07T00:00:00Z',
    ownerKeyStatus: {
      secretPresentInDb: Boolean(input?.ownerSecretPresent),
      keyHint: input?.ownerSecretHint ?? null,
      liveAuthenticatedEvalStatus: passedSet.size >= 5 ? 'lulus' : 'menunggu_sesi_pemilik',
      realAiSpendUsd: 0,
    },
    freeModelVerdicts,
    primaryFreeChainRecommendation: [
      'particle-ai/particle-1:free',
      'nvidia/nemotron-3.5-super-vl:free',
      'nvidia/nemotron-3-ultra-550b-a55b:free',
      'nvidia/nemotron-3.5-lightning:free',
    ],
    paidUpgradeRecommendation: {
      shouldAutoSwitch: false,
      recommendedModelId: 'google/gemini-2.5-flash-lite',
      candidates: MINIMAL_PAID_UPGRADE_CANDIDATES,
      triggerCondition:
        'Pertimbangkan upgrade manual oleh pemilik bila kuota harian :free 429 sering terjadi atau organisasi membutuhkan tingkat kepatuhan JSON Tier 2 >= 95% tanpa fallback.',
    },
    tasks: FASE_D_BENCHMARK_TASKS,
  };
}
