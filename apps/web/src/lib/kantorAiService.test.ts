import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import KantorAiChatPanel from '../components/agent/KantorAiChatPanel';
import OpenRouterSettingsPanel from '../components/agent/OpenRouterSettingsPanel';
import { resolveOfficeTab } from '../pages/AgentOfficePage';
import {
  DEFAULT_ORG_MODEL_CONFIG,
  getOpenRouterKeyStatus,
  isSuspiciousOpenRouterHint,
  normalizeEvidenceRefs,
  normalizeOrgModelConfig,
  getOpenRouterQuota,
  saveOpenRouterApiKey,
  sendAgentChatMessage,
  sortChatMessagesChronologically,
  testOpenRouterConnection,
} from '../services/kantorAiService';
import { supabase } from './supabase';

describe('kantorAiService & Kantor AI UI (B3)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('parses planner-ai-proxy providers string array cleanly in getOpenRouterKeyStatus', async () => {
    const active = await getOpenRouterKeyStatus(async () => ({
      data: {
        ok: true,
        providers: ['openrouter'],
        configuredProviders: ['openrouter'],
        hints: { openrouter: 'sk-or-...9a1b' },
      },
      error: null,
    }));
    expect(active.configured).toBe(true);
    expect(active.hint).toBe('sk-or-...9a1b');

    const empty = await getOpenRouterKeyStatus(async () => ({
      data: { ok: true, providers: [], hints: {} },
      error: null,
    }));
    expect(empty.configured).toBe(false);
    expect(empty.hint).toBeNull();
  });

  it('normalizes model config bounds, upgrades deprecated models, and preserves fallback priority', () => {
    const cfg = normalizeOrgModelConfig({
      primaryModel: 'particle-ai/particle-1:free',
      fallbackModels: ['particle-ai/particle-1:free', 'nvidia/nemotron-3-ultra-550b-a55b:free'],
      maxRetries: 9,
      temperature: -1,
    });
    expect(cfg.primaryModel).toBe(DEFAULT_ORG_MODEL_CONFIG.primaryModel);
    expect(cfg.fallbackModels).not.toContain('particle-ai/particle-1:free');
    expect(cfg.fallbackModels[0]).toBe(DEFAULT_ORG_MODEL_CONFIG.primaryModel);
    expect(cfg.fallbackModels.length).toBeGreaterThanOrEqual(4);
    expect(cfg.maxRetries).toBe(2);
    expect(cfg.temperature).toBe(0);
  });

  it('normalizes string and object evidence_refs safely', () => {
    const refs = normalizeEvidenceRefs([
      'planner_projects:p-1',
      { table: 'planner_receivables', id: 'r-2' },
    ]);
    expect(refs).toEqual([
      { table: 'planner_projects', id: 'p-1' },
      { table: 'planner_receivables', id: 'r-2' },
    ]);
  });

  it('rejects malformed OpenRouter keys client-side without invoking proxy', async () => {
    const spy = vi.spyOn(supabase.functions, 'invoke');
    const res = await saveOpenRouterApiKey('short');
    expect(res.ok).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it('returns honest MENUNGGU_KUNCI_OPENROUTER telemetry when owner key is missing', async () => {
    const out = await sendAgentChatMessage({
      text: 'proyek mana yang telat',
      mode: 'execute',
      invokeFn: async () => ({
        data: {
          run_id: 'run-1',
          mode: 'execute',
          sop_id: 'tinjau_proyek_berisiko',
          agent_id: 'manager',
          tier: 'rendah',
          model_used: 'baidu/ernie-5.5-flash-preview:free',
          degraded: false,
          attempted_models: ['baidu/ernie-5.5-flash-preview:free'],
          llm_status: 'kunci_openrouter_belum_diatur',
          telemetry: {
            prompt_tokens: 0,
            completion_tokens: 0,
            cost_usd: 0,
            latency_ms: 42,
            retry_count: 0,
            validation_ok: false,
          },
          status: 'draft',
          penjelasan: 'Kunci OpenRouter belum diatur di Pengaturan Kantor AI.',
          evidence_refs: [{ table: 'planner_projects', id: 'p-intero-1' }],
          tool_trace: [],
        },
        error: null,
      }),
    });
    expect(out.ok).toBe(true);
    expect(out.llmStatus).toBe('kunci_openrouter_belum_diatur');
    expect(out.telemetry.latencyMs).toBe(42);
    expect(out.evidenceRefs[0]).toEqual({ table: 'planner_projects', id: 'p-intero-1' });
  });

  it('renders KantorAiChatPanel cleanly via SSR with degraded/evidence badges and quick commands', () => {
    const html = renderToStaticMarkup(
      createElement(KantorAiChatPanel, {
        messages: [
          {
            id: 'm1',
            runId: 'run-1',
            role: 'assistant',
            agentId: 'finance',
            content: 'Draft penagihan piutang siap ditinjau.',
            attachments: [],
            toolTrace: [{ stepId: 'cari', tool: 'find_party', outcome: 'success', actionStatus: 'draft' }],
            evidenceRefs: [{ table: 'planner_receivables', id: 'rec-1' }],
            modelUsed: 'particle-ai/particle-1:free',
            degraded: true,
            promptTokens: 120,
            completionTokens: 45,
            costUsd: 0,
            latencyMs: 310,
            createdAt: '2026-12-06T12:00:00Z',
          },
        ],
        ownerQueue: [],
        reversibleUndoList: [],
        isWorker: false,
        demoActive: false,
        openRouterConfigured: false,
        sending: false,
        busyInboxId: null,
        busyUndoId: null,
        canUndo: true,
        onSendMessage: () => {},
        onDecideInbox: () => {},
        onUndoAction: () => {},
        onOpenSettingsTab: () => {},
        onOpenLegacyModal: () => {},
      }),
    );
    expect(html).toContain('Asisten AI Usaha');
    expect(html).toContain('Asisten AI pintar belum diaktifkan oleh admin');
    expect(html).toContain('Mode ringkas (hitungan otomatis)');
    expect(html).toContain('Sumber: 1 catatan usaha terkait');
    expect(html).not.toContain('MENUNGGU_KUNCI_OPENROUTER');
    expect(html).not.toContain('particle-ai/particle-1:free');
    expect(html).not.toContain('fallback/degraded');
    expect(html).not.toContain('planner_receivables:rec-1');
  });

  it('renders OpenRouterSettingsPanel without exposing secret keys and lists all 5 free models', () => {
    const html = renderToStaticMarkup(
      createElement(OpenRouterSettingsPanel, {
        openRouterStatus: { configured: false, hint: null },
        modelConfig: DEFAULT_ORG_MODEL_CONFIG,
        canEdit: true,
        demoActive: false,
        savingKey: false,
        savingConfig: false,
        onSaveKey: async () => true,
        onDeleteKey: async () => {},
        onSaveConfig: async () => {},
      }),
    );
    expect(html).toContain('MENUNGGU_KUNCI_OPENROUTER');
    expect(html).not.toContain('baidu/ernie-5.5-flash-preview:free');
    expect(html).not.toContain('particle-ai/particle-1:free');
    expect(html).not.toContain('meta/muse-ember-1.1:free');
    expect(html).toContain('nvidia/nemotron-3-ultra-550b-a55b:free');
    expect(html).toContain('nvidia/nemotron-3.5-super-vl:free');
    expect(html).toContain('liquid/lfm-3-1.7b:free');
  });

  it('resolves /app/kantor-agen query tabs cleanly including ?tab=models alias & renders agent collaboration progress', () => {
    expect(resolveOfficeTab(null)).toBe('chat');
    expect(resolveOfficeTab('chat')).toBe('chat');
    expect(resolveOfficeTab('models')).toBe('settings');
    expect(resolveOfficeTab('settings')).toBe('settings');
    expect(resolveOfficeTab('office')).toBe('monitor');
    expect(resolveOfficeTab('monitor')).toBe('monitor');

    const html = renderToStaticMarkup(
      createElement(KantorAiChatPanel, {
        messages: [
          {
            id: 'm-md',
            runId: 'run-md',
            role: 'assistant',
            agentId: 'manager',
            content: '**Ringkasan Progres:**\n- `Proyek Parit Bugis` aman\n- Cek bukti lampiran',
            attachments: [],
            toolTrace: [],
            evidenceRefs: [],
            modelUsed: 'baidu/ernie-5.5-flash-preview:free',
            degraded: false,
            promptTokens: 50,
            completionTokens: 25,
            costUsd: 0,
            latencyMs: 120,
            createdAt: '2026-12-06T12:05:00Z',
          },
        ],
        agentTasks: [
          {
            id: 'task-1',
            sop_id: 'minta_update_progres_lapangan',
            assigned_agent: 'project',
            status: 'queued',
            priority: 80,
            payload: { title: 'Foto progres Parit Bugis' },
            evidence_refs: ['planner_work_items:w-1'],
            last_error: null,
            created_at: '2026-12-06T12:01:00Z',
            updated_at: '2026-12-06T12:01:00Z',
          },
        ],
        agentMessages: [
          {
            id: 'msg-1',
            from_agent: 'manager',
            to_agent: 'project',
            message_type: 'handoff',
            body: 'Verifikasi lampiran item Parit Bugis',
            created_at: '2026-12-06T12:02:00Z',
          },
        ],
        ownerQueue: [],
        reversibleUndoList: [],
        isWorker: false,
        demoActive: false,
        openRouterConfigured: true,
        sending: false,
        busyInboxId: null,
        busyUndoId: null,
        canUndo: true,
        onSendMessage: () => {},
        onDecideInbox: () => {},
        onUndoAction: () => {},
        onOpenSettingsTab: () => {},
        onOpenLegacyModal: () => {},
      }),
    );

    expect(html).toContain('Progres &amp; Koordinasi Agen');
    expect(html).toContain('Foto progres Parit Bugis');
    expect(html).toContain('manager → project');
    expect(html).toContain('<strong class="font-bold">Ringkasan Progres:</strong>');
    expect(html).toContain('mt-auto p-4 space-y-3');
  });

  it('rejects non-sk-or keys client-side and normalizes valid Bearer keys on saveOpenRouterApiKey', async () => {
    const invoker = vi.fn(async () => ({
      data: { ok: true, hint: 'sk-...cdef' },
      error: null,
    }));

    const rejected = await saveOpenRouterApiKey('abcdef1293', invoker);
    expect(rejected.ok).toBe(false);
    expect(rejected.error).toContain('sk-or-v1-');
    expect(invoker).not.toHaveBeenCalled();

    const accepted = await saveOpenRouterApiKey('  "Bearer sk-or-v1-1234567890abcdef1234567890"  ', invoker);
    expect(accepted.ok).toBe(true);
    expect(invoker).toHaveBeenCalledWith('planner-ai-proxy', {
      body: {
        action: 'set_key',
        provider: 'openrouter',
        apiKey: 'sk-or-v1-1234567890abcdef1234567890',
      },
    });
  });

  it('handles connected, invalid_format, and model_error in testOpenRouterConnection', async () => {
    const okRes = await testOpenRouterConnection({
      model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
      invokeFn: async () => ({
        data: {
          ok: true,
          stage: 'connected',
          keyValid: true,
          chatOk: true,
          provider: 'openrouter',
          model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
          hint: 'sk-...9a1b',
          latency_ms: 410,
          replyPreview: 'OK',
          usage: { prompt_tokens: 10, completion_tokens: 1, cost_usd: 0 },
        },
        error: null,
      }),
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.stage).toBe('connected');
    expect(okRes.replyPreview).toBe('OK');

    const badFormat = await testOpenRouterConnection({
      invokeFn: async () => ({
        data: {
          ok: false,
          stage: 'invalid_format',
          keyValid: false,
          chatOk: false,
          hint: '••••93',
          error: 'Format kunci OpenRouter tidak valid',
        },
        error: null,
      }),
    });
    expect(badFormat.ok).toBe(false);
    expect(badFormat.keyValid).toBe(false);
    expect(isSuspiciousOpenRouterHint(badFormat.hint)).toBe(true);
    expect(isSuspiciousOpenRouterHint('sk-...9a1b')).toBe(false);

    const modelErr = await testOpenRouterConnection({
      invokeFn: async () => ({
        data: {
          ok: false,
          stage: 'model_error',
          keyValid: true,
          chatOk: false,
          upstream_status: 429,
          error: 'Rate limit model',
        },
        error: null,
      }),
    });
    expect(modelErr.ok).toBe(false);
    expect(modelErr.keyValid).toBe(true);
    expect(modelErr.upstreamStatus).toBe(429);
  });

  it('sorts chat messages chronologically with newest at the bottom and user before assistant on ties', () => {
    const base = {
      runId: 'r1',
      agentId: 'manager',
      attachments: [],
      toolTrace: [],
      evidenceRefs: [],
      modelUsed: null,
      degraded: false,
      promptTokens: 0,
      completionTokens: 0,
      costUsd: 0,
      latencyMs: null,
    };
    const sorted = sortChatMessagesChronologically([
      { ...base, id: 'a2', role: 'assistant', content: 'balasan 2', createdAt: '2026-12-07T02:00:00.000Z' },
      { ...base, id: 'a1', role: 'assistant', content: 'balasan 1', createdAt: '2026-12-07T01:00:00.000Z' },
      { ...base, id: 'u1', role: 'user', content: 'tanya 1', createdAt: '2026-12-07T01:00:00.000Z' },
      { ...base, id: 'u2', role: 'user', content: 'tanya 2', createdAt: '2026-12-07T01:59:59.000Z' },
    ]);
    expect(sorted.map((m) => m.id)).toEqual(['u1', 'a1', 'u2', 'a2']);
  });

  it('renders Tes Koneksi button and diagnostic states in KantorAiChatPanel and OpenRouterSettingsPanel', () => {
    const chatHtml = renderToStaticMarkup(
      createElement(KantorAiChatPanel, {
        messages: [],
        ownerQueue: [],
        reversibleUndoList: [],
        isWorker: false,
        demoActive: false,
        openRouterConfigured: true,
        sending: false,
        testingConnection: false,
        connectionTestResult: {
          ok: true,
          stage: 'connected',
          keyValid: true,
          chatOk: true,
          provider: 'openrouter',
          model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
          hint: 'sk-...9a1b',
          latencyMs: 350,
          replyPreview: 'OK',
        },
        busyInboxId: null,
        busyUndoId: null,
        canUndo: true,
        onSendMessage: () => {},
        onDecideInbox: () => {},
        onUndoAction: () => {},
        onOpenSettingsTab: () => {},
        onOpenLegacyModal: () => {},
        onTestConnection: () => {},
      }),
    );
    expect(chatHtml).toContain('Tes Koneksi');
    expect(chatHtml).toContain('Koneksi OpenRouter OK');

    const settingsHtml = renderToStaticMarkup(
      createElement(OpenRouterSettingsPanel, {
        openRouterStatus: { configured: true, hint: '••••93' },
        modelConfig: DEFAULT_ORG_MODEL_CONFIG,
        canEdit: true,
        demoActive: false,
        savingKey: false,
        savingConfig: false,
        testingConnection: false,
        connectionTestResult: {
          ok: false,
          stage: 'invalid_format',
          keyValid: false,
          chatOk: false,
          provider: 'openrouter',
          model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
          hint: '••••93',
          latencyMs: 0,
          error: 'Format kunci OpenRouter tidak valid',
        },
        onSaveKey: async () => true,
        onDeleteKey: async () => {},
        onSaveConfig: async () => {},
        onTestConnection: async () => {},
      }),
    );
    expect(settingsHtml).toContain('Tes Koneksi');
    expect(settingsHtml).toContain('Kunci tersimpan terdeteksi tidak standar');
    expect(settingsHtml).toContain('••••93');
    expect(settingsHtml).toContain('Hasil Tes Koneksi: Gagal Autentikasi / Format');
  });

  it('parses snake_case OpenRouter quota payload cleanly in getOpenRouterQuota', async () => {
    const quota = await getOpenRouterQuota(async () => ({
      data: {
        ok: true,
        configured: true,
        is_free_tier: true,
        limit: 1000,
        remaining: 940,
        usage_daily: 60,
        rate_limit_requests: 20,
        rate_limit_interval: '1m',
        hint: 'sk-...c401',
      },
      error: null,
    }));
    expect(quota.ok).toBe(true);
    expect(quota.configured).toBe(true);
    expect(quota.isFreeTier).toBe(true);
    expect(quota.limitRemaining).toBe(940);
    expect(quota.usageDaily).toBe(60);
    expect(quota.rateLimit).toEqual({ requests: 20, interval: '1m' });
  });

  it('recognizes platform_super_admin shared OpenRouter status and renders shared banner without input form for regular users', async () => {
    const status = await getOpenRouterKeyStatus(async () => ({
      data: {
        ok: true,
        providers: ['openrouter'],
        hints: { openrouter: 'Pusat (Super Admin)' },
        keySource: { openrouter: 'platform_super_admin' },
        platformOpenRouterConfigured: true,
        isSuperAdmin: false,
      },
      error: null,
    }));
    expect(status.configured).toBe(true);
    expect(status.keySource).toBe('platform_super_admin');
    expect(status.isSuperAdmin).toBe(false);

    const html = renderToStaticMarkup(
      createElement(OpenRouterSettingsPanel, {
        openRouterStatus: status,
        modelConfig: DEFAULT_ORG_MODEL_CONFIG,
        canEdit: true,
        demoActive: false,
        savingKey: false,
        savingConfig: false,
        onSaveKey: async () => true,
        onDeleteKey: async () => {},
        onSaveConfig: async () => {},
        onTestConnection: async () => {},
      }),
    );
    expect(html).toContain('Aktif lewat Akun OpenRouter Pusat (Super Admin)');
    expect(html).not.toContain('Masukkan Kunci OpenRouter');
    expect(html).not.toContain('Kunci tersimpan terdeteksi tidak standar');
  });
});
