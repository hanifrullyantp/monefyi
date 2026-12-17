import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MODEL_FALLBACK_CHAIN,
  DEPRECATED_FREE_MODELS,
  FREE_OPENROUTER_MODELS,
  isDeprecatedFreeModel,
  isReasoningFreeModel,
} from '@agent-core/llmEngine';
import { extractInvokeErrorMessage, sanitizeEdgeInvokeError } from './supabaseErrors';
import { getActiveModel, getProviderMeta, loadAIConfig } from '../services/aiProviderService';
import {
  guardUnbackedDbWriteClaim,
  parseStrictCopilotJson,
} from '../services/conversationalCopilotService';
import { normalizeOrgModelConfig } from '../services/kantorAiService';

describe('Gelombang 0 — Model Hidup, Strict JSON, Anti-Halusinasi & Sanitasi Error', () => {
  it('memakai satu sumber konfigurasi model :free aktif tanpa particle-ai/particle-1:free', () => {
    // owner-approved behavior change R4: pemilik meminta nemotron-3-ultra di urutan pertama (muse-ember sering error).
    expect(DEFAULT_MODEL_FALLBACK_CHAIN[0]).toBe('nvidia/nemotron-3-ultra-550b-a55b:free');
    for (const dead of DEPRECATED_FREE_MODELS) {
      expect(DEFAULT_MODEL_FALLBACK_CHAIN).not.toContain(dead);
      expect(isDeprecatedFreeModel(dead)).toBe(true);
    }
    expect(FREE_OPENROUTER_MODELS.length).toBe(5);
    expect(isReasoningFreeModel('nvidia/nemotron-3-ultra-550b-a55b:free')).toBe(true);
    expect(isReasoningFreeModel('scaledown/toolcall:free')).toBe(false);
  });

  it('model default BYOK OpenRouter memakai model gratis, bukan model berbayar (FND-002)', () => {
    const def = getActiveModel(loadAIConfig(), 'openrouter');
    expect(def.endsWith(':free')).toBe(true);
    expect(def).toBe('nvidia/nemotron-3-ultra-550b-a55b:free');
    expect(getProviderMeta('openrouter').models[0].id).toBe('nvidia/nemotron-3-ultra-550b-a55b:free');
  });

  it('menolak JSON terpotong/rusak agar JSON mentah seperti WRT-TOD-01 tidak bocor ke user (FND-011)', () => {
    const truncated =
      '{ "reply": "Tugas \'UJI-Periksa Atap Bocor\' dengan prioritas tinggi telah ditambahkan ke proyek UJI-Rumah Karet';
    expect(parseStrictCopilotJson(truncated)).toBeNull();
    expect(parseStrictCopilotJson('plain text without json')).toBeNull();

    const valid = parseStrictCopilotJson('```json\n{"reply":"Pratinjau tugas siap disetujui.","patchOps":[]}\n```');
    expect(valid?.reply).toBe('Pratinjau tugas siap disetujui.');
  });

  it('memblokir klaim "telah ditambahkan/dicatat" apabila tidak ada kartu aksi atau mutasi DB (FND-011)', () => {
    const hallucinated = guardUnbackedDbWriteClaim(
      "Tugas 'UJI-Periksa Atap Bocor' telah ditambahkan ke proyek UJI-Rumah Karet.",
      false,
    );
    expect(hallucinated.blocked).toBe(true);
    expect(hallucinated.text).toContain('Belum ada perubahan data yang disimpan ke database');

    const backed = guardUnbackedDbWriteClaim(
      'Draf tugas telah ditambahkan ke pratinjau di bawah.',
      true,
    );
    expect(backed.blocked).toBe(false);
  });

  it('mensanitasi pesan teknis "Edge Function returned a non-2xx status code" (FND-003, FND-010)', async () => {
    expect(
      sanitizeEdgeInvokeError(
        'Edge Function returned a non-2xx status code',
        'Model percakapan sedang sibuk',
      ),
    ).toBe('Model percakapan sedang sibuk');

    const extracted = await extractInvokeErrorMessage(
      {
        message: 'Edge Function returned a non-2xx status code',
        context: {
          json: async () => ({ error: 'User already belongs to an organization' }),
        },
      },
      'Fallback pesan',
    );
    expect(extracted).toContain('sudah terhubung ke sebuah organisasi');
    expect(extracted).not.toContain('non-2xx');
  });

  it('meng-upgrade konfigurasi org lama yang masih menyimpan particle-ai/particle-1:free', () => {
    const cfg = normalizeOrgModelConfig({
      primaryModel: 'particle-ai/particle-1:free',
      fallbackModels: ['particle-ai/particle-1:free', 'nvidia/nemotron-3.5-super-vl:free'],
    });
    expect(cfg.primaryModel).toBe('nvidia/nemotron-3-ultra-550b-a55b:free');
    expect(cfg.fallbackModels).not.toContain('particle-ai/particle-1:free');
  });
});
