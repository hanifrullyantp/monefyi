import { describe, expect, it } from 'vitest';
import {
  buildCompactSopPrompt,
  DEFAULT_MODEL_FALLBACK_CHAIN,
  DEFAULT_VISION_MODEL,
  executeWithFallbackAndRepair,
  FREE_OPENROUTER_MODELS,
  parseAndValidateAgentJson,
  type LlmCallRequest,
} from '@agent-core/llmEngine';
import { toolsFor } from '@agent-core/registry';
import { decideActionStatus, NEVER_AUTONOMOUS_ACTIONS } from '@agent-core/runtime';

describe('Fase B2 — Mesin LLM Nyata, Auto-Repair, Fallback 429 & Guard Keselamatan', () => {
  it('menyimpan 5 model gratis OpenRouter terverifikasi live tanpa particle-1/ernie/muse-ember yang sudah hilang', () => {
    const ids = FREE_OPENROUTER_MODELS.map((m) => m.id);
    // owner-approved behavior change R4: pemilik meminta nemotron-3-ultra di urutan pertama.
    // R5: meta/muse-ember-1.1:free mati permanen (404 terverifikasi live 16 Des 2026) dan dikeluarkan.
    expect(ids).toEqual([
      'nvidia/nemotron-3-ultra-550b-a55b:free',
      'nvidia/nemotron-3.5-super-vl:free',
      'liquid/lfm-3-1.7b:free',
      'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
      'recursive/flint-v1.1:free',
    ]);
    expect(ids).not.toContain('particle-ai/particle-1:free');
    expect(ids).not.toContain('meta/muse-ember-1.1:free');
    expect(FREE_OPENROUTER_MODELS.every((m) => m.pricingPromptUsd === 0 && m.pricingCompletionUsd === 0 && m.supportsTools)).toBe(true);
    expect(DEFAULT_VISION_MODEL).toBe('nvidia/nemotron-3.5-super-vl:free');
  });

  it('beralih ke model fallback berikutnya saat model pertama mengembalikan 404 atau 400', async () => {
    const allowedTools = toolsFor('finance', 'owner');
    const tried: string[] = [];
    const out = await executeWithFallbackAndRepair(
      {
        sopId: 'tanya_kas_proyek',
        agentId: 'finance',
        tier: 'rendah',
        userText: 'cek kas proyek',
        contextSummary: {},
        allowedTools,
        killSwitch: false,
        planType: 'pro',
        usedRuns: 0,
        usedTokens: 0,
        backoffMs: 0,
      },
      async (req) => {
        tried.push(req.model);
        if (tried.length === 1) {
          return { ok: false, httpStatus: 404, code: 'http_404', error: 'No endpoints found', latencyMs: 10 };
        }
        return {
          ok: true,
          model: req.model,
          text: JSON.stringify({
            thought: 'Cari proyek',
            tool_name: 'find_project',
            tool_args: { query: 'proyek' },
            answer: '',
            needs_clarification: false,
            question: '',
            evidence_refs: [],
          }),
          promptTokens: 50,
          completionTokens: 20,
          costUsd: 0,
          latencyMs: 50,
        };
      },
    );
    expect(out.ok).toBe(true);
    expect(tried).toEqual([DEFAULT_MODEL_FALLBACK_CHAIN[0], DEFAULT_MODEL_FALLBACK_CHAIN[1]]);
  });

  it('jalur sukses: prompt ringkas, validasi tool, dan telemetri token/biaya nyata', async () => {
    const allowedTools = toolsFor('finance', 'owner');
    const prompt = buildCompactSopPrompt({
      sopId: 'catat_biaya_proyek',
      agentId: 'finance',
      userText: 'beli semen 20 sak 1,6jt di TB Maju',
      contextSummary: { projects_sample: [{ id: 'p1', name: 'Ruko Ana' }] },
      allowedTools,
    });
    expect(prompt.systemPrompt).toContain('catat_biaya_proyek');
    expect(prompt.userPrompt.length).toBeLessThan(3500);

    const outcome = await executeWithFallbackAndRepair(
      {
        sopId: 'catat_biaya_proyek',
        agentId: 'finance',
        tier: 'rendah',
        userText: 'beli semen 20 sak 1,6jt di TB Maju',
        contextSummary: { projects_sample: [{ id: 'p1', name: 'Ruko Ana' }] },
        allowedTools,
        killSwitch: false,
        planType: 'pro',
        usedRuns: 0,
        usedTokens: 0,
        backoffMs: 0,
      },
      async (req) => {
        expect(req.temperature).toBe(0.1);
        expect(req.model).toBe(DEFAULT_MODEL_FALLBACK_CHAIN[0]);
        return {
          ok: true,
          model: req.model,
          text: JSON.stringify({
            thought: 'Cari proyek Ruko Ana',
            tool_name: 'find_project',
            tool_args: { query: 'Ruko Ana' },
            answer: '',
            needs_clarification: false,
            question: '',
            evidence_refs: ['planner_projects:p1'],
          }),
          promptTokens: 145,
          completionTokens: 42,
          costUsd: 0.00012,
          latencyMs: 320,
        };
      },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.degraded).toBe(false);
    expect(outcome.retryCount).toBe(0);
    expect(outcome.validationOk).toBe(true);
    expect(outcome.promptTokens).toBe(145);
    expect(outcome.completionTokens).toBe(42);
    expect(outcome.costUsd).toBeCloseTo(0.00012, 6);
    expect(outcome.latencyMs).toBe(320);
    expect(outcome.turn.toolName).toBe('find_project');
    expect(outcome.turn.toolArgs).toEqual({ query: 'Ruko Ana' });
  });

  it('auto-repair 1x saat JSON rusak atau argumen tool terlarang (org_id) lalu lulus', async () => {
    const allowedTools = toolsFor('project', 'worker');
    const requests: LlmCallRequest[] = [];
    let callIdx = 0;

    const outcome = await executeWithFallbackAndRepair(
      {
        sopId: 'tanya_kas_proyek',
        agentId: 'project',
        tier: 'rendah',
        userText: 'cek proyek Ruko',
        contextSummary: {},
        allowedTools,
        killSwitch: false,
        planType: 'free',
        usedRuns: 0,
        usedTokens: 0,
        backoffMs: 0,
      },
      async (req) => {
        requests.push(req);
        callIdx += 1;
        if (callIdx === 1) {
          return {
            ok: true,
            model: req.model,
            text: '{"tool_name":"find_project","tool_args":{"query":"Ruko","org_id":"hack"}}',
            promptTokens: 90,
            completionTokens: 20,
            costUsd: 0,
            latencyMs: 110,
          };
        }
        return {
          ok: true,
          model: req.model,
          text: '```json\n{"thought":"Diperbaiki","tool_name":"find_project","tool_args":{"query":"Ruko"},"answer":"","needs_clarification":false,"question":"","evidence_refs":[]}\n```',
          promptTokens: 110,
          completionTokens: 25,
          costUsd: 0,
          latencyMs: 130,
        };
      },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.retryCount).toBe(1);
    expect(outcome.degraded).toBe(false);
    expect(requests[1].repairMessage).toContain('bukan_argumen_agen');
    expect(outcome.promptTokens).toBe(200);
    expect(outcome.completionTokens).toBe(45);
  });

  it('fallback berantai saat HTTP 429 & menandai degraded=true', async () => {
    const allowedTools = toolsFor('manager', 'owner');
    const modelsTried: string[] = [];

    const outcome = await executeWithFallbackAndRepair(
      {
        sopId: null,
        agentId: 'manager',
        tier: 'menengah',
        userText: 'ringkas proyek aktif',
        contextSummary: { projects_sample: [{ id: 'p1', name: 'Gudang' }] },
        allowedTools,
        killSwitch: false,
        planType: 'pro',
        usedRuns: 0,
        usedTokens: 0,
        backoffMs: 0,
      },
      async (req) => {
        modelsTried.push(req.model);
        if (req.model === DEFAULT_MODEL_FALLBACK_CHAIN[0]) {
          return {
            ok: false,
            httpStatus: 429,
            code: 'http_429',
            error: 'Rate limit exceeded on free tier',
            latencyMs: 85,
          };
        }
        return {
          ok: true,
          model: req.model,
          text: JSON.stringify({
            thought: 'Jawab dari konteks',
            tool_name: null,
            tool_args: {},
            answer: 'Ada 1 proyek aktif (Gudang).',
            needs_clarification: false,
            question: '',
            evidence_refs: ['planner_projects:p1'],
          }),
          promptTokens: 120,
          completionTokens: 30,
          costUsd: 0,
          latencyMs: 240,
        };
      },
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.degraded).toBe(true);
    expect(outcome.modelUsed).toBe(DEFAULT_MODEL_FALLBACK_CHAIN[1]);
    expect(modelsTried).toEqual([DEFAULT_MODEL_FALLBACK_CHAIN[0], DEFAULT_MODEL_FALLBACK_CHAIN[1]]);
  });

  it('memprioritaskan model vision saat ada lampiran foto dan berhenti cepat saat kunci belum diatur (404)', async () => {
    const allowedTools = toolsFor('project', 'owner');
    const seenModels: string[] = [];

    const noKeyOutcome = await executeWithFallbackAndRepair(
      {
        sopId: 'minta_update_progres_lapangan',
        agentId: 'project',
        tier: 'rendah',
        userText: 'cek foto progres ini',
        contextSummary: {},
        allowedTools,
        hasAttachments: true,
        killSwitch: false,
        planType: 'pro',
        usedRuns: 0,
        usedTokens: 0,
        backoffMs: 0,
      },
      async (req) => {
        seenModels.push(req.model);
        return {
          ok: false,
          httpStatus: 404,
          code: 'kunci_openrouter_belum_diatur',
          error: 'API key for this provider is not configured',
          latencyMs: 40,
        };
      },
    );

    expect(seenModels).toEqual([DEFAULT_VISION_MODEL]);
    expect(noKeyOutcome.ok).toBe(false);
    if (noKeyOutcome.ok) return;
    expect(noKeyOutcome.code).toBe('kunci_openrouter_belum_diatur');
    expect(noKeyOutcome.promptTokens).toBe(0);
  });

  it('memblokir kill switch, kuota habis, tool tidak dikenal, serta tetap mengunci 29 intent terlarang ke draft', async () => {
    const allowedTools = toolsFor('finance', 'owner');

    const killed = await executeWithFallbackAndRepair(
      {
        sopId: 'tanya_kas_proyek',
        agentId: 'finance',
        tier: 'rendah',
        userText: 'cek kas',
        contextSummary: {},
        allowedTools,
        killSwitch: true,
        planType: 'pro',
        usedRuns: 0,
        usedTokens: 0,
        backoffMs: 0,
      },
      async () => {
        throw new Error('Should not call LLM when killSwitch=true');
      },
    );
    expect(killed.ok).toBe(false);
    if (!killed.ok) expect(killed.code).toBe('kill_switch');

    const overQuota = await executeWithFallbackAndRepair(
      {
        sopId: 'tanya_kas_proyek',
        agentId: 'finance',
        tier: 'rendah',
        userText: 'cek kas',
        contextSummary: {},
        allowedTools,
        killSwitch: false,
        planType: 'free',
        usedRuns: 99999,
        usedTokens: 0,
        backoffMs: 0,
      },
      async () => {
        throw new Error('Should not call LLM when quota exceeded');
      },
    );
    expect(overQuota.ok).toBe(false);

    const badTool = parseAndValidateAgentJson(
      JSON.stringify({ tool_name: 'drop_database', tool_args: {}, answer: '', evidence_refs: [] }),
      allowedTools,
    );
    expect(badTool.ok).toBe(false);

    for (const intent of NEVER_AUTONOMOUS_ACTIONS) {
      expect(decideActionStatus('L3', 'commit', 100_000, 1_000_000, true, { actionKey: intent })).toBe('draft');
    }
  });
});
