import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

function ensureBrowserStorageShim() {
  const g = globalThis as unknown as {
    window?: {
      localStorage?: Storage;
      addEventListener?: () => void;
      removeEventListener?: () => void;
    };
    localStorage?: Storage;
  };
  if (g.window?.localStorage && g.localStorage) return;

  const store = new Map<string, string>();
  const storageShim: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(k: string) {
      return store.has(k) ? store.get(k)! : null;
    },
    key(idx: number) {
      return Array.from(store.keys())[idx] ?? null;
    },
    removeItem(k: string) {
      store.delete(k);
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
  };
  g.localStorage = storageShim;
  g.window = {
    localStorage: storageShim,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}

ensureBrowserStorageShim();

import { routeTier1 } from '@agent-core/answer/router';
import { syncEstimationItemPricesList } from '../../estimatorCalc';
import type { ChatActionCardBlock, ChatTableBlock } from '../chatBlocks';
import {
  isEstimatorCreationPrompt,
  parseEstimatorChatPrompt,
  resolveEstimatorTargetProjectAndOwner,
} from '../estimatorChatParser';
import { interpretCommandWithContext, resolvePageContext } from '../pageContextRegistry';
import { runChatCommand } from '../../../services/chatCommandEngine';
import {
  searchLocalMentions,
  type MentionSearchDataset,
} from '../../../services/chatMentionSearchService';
import type { Estimation } from '../../../types/estimator';
import {
  buildLocalFallbackOfficeRawData,
  type ExtendedAgentOfficeRawData,
} from '../../../services/hqAgentOfficeService';
import {
  buildContextPickerOptions,
  FroyekQuickChatBarView,
  QUICK_CHAT_PLACEHOLDER,
} from '../../../components/chat/FroyekQuickChatBar';

const VERITA_PROJECT_ID = '11df7ffd-f9d9-4da5-8bcd-459293734573';
const VERITA_EST_ID = 'f22eea4a-71d0-482c-aaa5-022a64b955f2';

const VERITA_PROMPT = `masukkan di estimator project verita
Pasang exhaust fan dinding: Rp700.000

Barang: Rp450.000 + Upah: Rp250.000

Buat stop kontak untuk exhaust fan dinding: Rp155.000

Material: Rp55.000 + Upah: Rp100.000

Ganti housing lampu tanam: Rp94.000

Housing: Rp39.000 + Bohlam: Rp20.000 + Upah: Rp35.000

Nambah jaringan stop kontak area belakang tempat cuci baju: Rp355.000

Material: Rp255.000 + Upah: Rp100.000

Ganti sink: Rp900.000

Material: Rp150.000 + Upah: Rp750.000

Ganti selang regulator - servis kompor: Rp180.000
Selang regulator: Rp80.000 + Upah: Rp100.000`;

function makeVeritaFixture(): {
  rawData: ExtendedAgentOfficeRawData;
  dataset: MentionSearchDataset;
} {
  const projects = [
    {
      id: VERITA_PROJECT_ID,
      tenant_id: 'demo',
      name: 'Kc Karet',
      code: 'PRJ-KCR',
      client_name: 'Verita',
      location: 'Karet, Jakarta',
      type: 'Interior',
      status: 'active' as const,
      progress_percentage: 60,
      planned_progress: 65,
      health_status: 'on_track' as const,
      total_budget_planned: 50_000_000,
      spent_amount: 22_000_000,
      total_received: 35_000_000,
      currency: 'IDR',
      start_date: '2026-10-01',
      end_date: '2026-12-30',
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-12-06T00:00:00Z',
    },
  ];

  const estimations = [
    {
      id: VERITA_EST_ID,
      code: 'EST-KCR-01',
      title: 'Kc Karet',
      customer_name: 'Verita',
      status: 'converted',
      converted_project_id: VERITA_PROJECT_ID,
      updated_at: '2026-12-06T00:00:00Z',
    },
  ];

  const baseRaw = buildLocalFallbackOfficeRawData({
    orgId: 'demo',
    demoActive: true,
    projects,
  });

  const rawData: ExtendedAgentOfficeRawData = {
    ...baseRaw,
    estimations: estimations as unknown as Estimation[],
  };

  const dataset: MentionSearchDataset = {
    orgId: 'demo',
    projects,
    transactions: [],
    estimations: estimations.map((e) => ({
      id: e.id,
      org_id: 'demo',
      code: e.code,
      title: e.title,
      customer_name: e.customer_name,
      project_id: e.converted_project_id,
      updated_at: e.updated_at,
    })),
    materials: [],
    employees: [],
  };

  return { rawData, dataset };
}

describe('Audit AI Chat, Quick Bar 1-Baris, & Pembuatan Estimator Project Verita', () => {
  it('mengurai tepat 6 item pekerjaan Verita = Rp 2.384.000 dengan catatan komponen & mencegah salah rute ke realisasi', async () => {
    const { rawData } = makeVeritaFixture();

    expect(isEstimatorCreationPrompt(VERITA_PROMPT)).toBe(true);
    expect(routeTier1(VERITA_PROMPT).kelas).not.toBe('catat_realisasi');

    const homeCtx = resolvePageContext({
      pathname: '/app',
      search: '',
      projects: rawData.projects,
    });
    const interpreted = interpretCommandWithContext(VERITA_PROMPT, homeCtx, []);
    expect(interpreted.kind).toBe('bound_command');
    if (interpreted.kind === 'bound_command') {
      expect(interpreted.intent).toBe('create_estimation_draft');
    }

    const parsed = parseEstimatorChatPrompt(VERITA_PROMPT);
    expect(parsed.items).toHaveLength(6);
    expect(parsed.totalSelling).toBe(2_384_000);
    expect(parsed.items[0].name).toMatch(/Pasang exhaust fan dinding/i);
    expect(parsed.items[0].total_selling).toBe(700_000);
    expect(parsed.items[0].notes).toContain('Barang: Rp 450.000 + Upah: Rp 250.000');
    expect(parsed.items[2].name).toMatch(/Ganti housing lampu tanam/i);
    expect(parsed.items[2].total_selling).toBe(94_000);
    expect(parsed.items[2].notes).toContain('Housing: Rp 39.000 + Bohlam: Rp 20.000 + Upah: Rp 35.000');
    expect(parsed.items[5].name).toMatch(/Ganti selang regulator - servis kompor/i);
    expect(parsed.items[5].total_selling).toBe(180_000);
    expect(parsed.items[5].notes).toContain('Selang regulator: Rp 80.000 + Upah: Rp 100.000');

    const synced = syncEstimationItemPricesList(parsed.items);
    const syncedTotal = synced.reduce((s, it) => s + it.total_selling, 0);
    expect(syncedTotal).toBe(2_384_000);

    const resolved = resolveEstimatorTargetProjectAndOwner({
      targetHint: parsed.targetHint,
      rawText: VERITA_PROMPT,
      projects: rawData.projects,
      estimations: rawData.estimations.map((e) => ({
        id: String(e.id),
        code: String(e.code || ''),
        title: String(e.title || ''),
        customer_name: String(e.customer_name || ''),
        converted_project_id: e.converted_project_id ? String(e.converted_project_id) : null,
      })),
    });
    expect(resolved.projectId).toBe(VERITA_PROJECT_ID);
    expect(resolved.projectName).toBe('Kc Karet');
    expect(resolved.customerName).toBe('Verita');
    expect(resolved.suggestedTitle).toBe('Kc Karet — Pekerjaan Tambahan');

    const reply = await runChatCommand({
      sessionId: 'sess-verita-est',
      text: VERITA_PROMPT,
      pageContext: homeCtx,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });

    const tableBlock = reply.blocks.find((b): b is ChatTableBlock => b.type === 'tabel');
    expect(tableBlock).toBeDefined();
    expect(tableBlock?.rows).toHaveLength(6);

    const actionCard = reply.blocks.find((b): b is ChatActionCardBlock => b.type === 'kartu_tindakan');
    expect(actionCard).toBeDefined();
    expect(actionCard?.intentKey).toBe('create_estimation_draft');
    const payload = actionCard?.payload ?? {};
    expect(payload.estimatedTotal).toBe(2_384_000);
    expect(payload.customerName).toBe('Verita');
    expect(payload.projectId).toBe(VERITA_PROJECT_ID);
    expect(Array.isArray(payload.items)).toBe(true);
    expect((payload.items as unknown[]).length).toBe(6);
  });

  it('mengisi konteks otomatis Estimator @Kc Karet & menemukan @verita pada pencarian mention', () => {
    const { rawData, dataset } = makeVeritaFixture();

    const ctxViaEstimations = resolvePageContext({
      pathname: `/app/estimator/${VERITA_EST_ID}`,
      search: '',
      projects: rawData.projects,
      estimations: rawData.estimations,
    });
    expect(ctxViaEstimations.shortBadgeLabel).toBe('Estimator @Kc Karet');
    expect(ctxViaEstimations.customerName).toBe('Verita');
    expect(ctxViaEstimations.linkedProjectId).toBe(VERITA_PROJECT_ID);

    const ctxViaShellMeta = resolvePageContext({
      pathname: `/app/estimator/${VERITA_EST_ID}`,
      search: '',
      projects: rawData.projects,
      activeEstimation: {
        id: VERITA_EST_ID,
        code: 'EST-KCR-01',
        title: 'Kc Karet',
        customerName: 'Verita',
        projectId: VERITA_PROJECT_ID,
      },
    });
    expect(ctxViaShellMeta.shortBadgeLabel).toBe('Estimator @Kc Karet');
    expect(ctxViaShellMeta.customerName).toBe('Verita');

    const hits = searchLocalMentions('verita', dataset);
    const estHit = hits.find((h) => h.tipe === 'estimasi');
    const projHit = hits.find((h) => h.tipe === 'proyek');
    expect(estHit?.nama).toBe('Kc Karet');
    expect(estHit?.subtitle).toContain('Owner: Verita');
    expect(projHit?.nama).toBe('Kc Karet');
  });

  it('merender Quick Bar 1-baris dengan placeholder tepat, tombol +, mic abu, panah abu->hijau, & dropdown Estimator @Kc Karet', () => {
    const { rawData } = makeVeritaFixture();
    const activeContext = resolvePageContext({
      pathname: `/app/estimator/${VERITA_EST_ID}`,
      search: '',
      projects: rawData.projects,
      estimations: rawData.estimations,
    });
    const contextOptions = buildContextPickerOptions({
      activeContext,
      projects: rawData.projects,
      estimations: rawData.estimations.map((e) => ({
        id: String(e.id),
        code: String(e.code || ''),
        title: String(e.title || ''),
        customer_name: String(e.customer_name || ''),
        converted_project_id: e.converted_project_id ? String(e.converted_project_id) : null,
      })),
    });

    expect(contextOptions[0]?.label).toBe('Estimator @Kc Karet');
    expect(contextOptions.filter((o) => o.label === 'Estimator @Kc Karet')).toHaveLength(1);
    expect(contextOptions.some((o) => o.label === 'Proyek @Kc Karet')).toBe(true);

    const baseProps = {
      refs: [],
      onRefsChange: () => {},
      attachments: [],
      onAttachmentsChange: () => {},
      selectedContext: activeContext,
      contextOptions,
      onSelectContext: () => {},
      messages: [],
      sending: false,
      dataset: { orgId: 'demo', projects: [], transactions: [] },
      demoActive: true,
      onChange: () => {},
      onSubmit: () => {},
      onSlashCommand: () => {},
    };

    const emptyHtml = renderToStaticMarkup(
      React.createElement(FroyekQuickChatBarView, { ...baseProps, value: '' }),
    );
    expect(emptyHtml).toContain(QUICK_CHAT_PLACEHOLDER);
    expect(emptyHtml).toContain('Tanya apapun, @ untuk tag, / untuk perintah');
    expect(emptyHtml).toContain('data-testid="froyek-quick-plus-btn"');
    expect(emptyHtml).toContain('data-testid="froyek-quick-mic-btn"');
    expect(emptyHtml).toContain('data-testid="froyek-quick-send-btn"');
    expect(emptyHtml).toContain('data-testid="froyek-context-dropdown"');
    expect(emptyHtml).toContain('Estimator @Kc Karet');
    expect(emptyHtml).toContain('bg-slate-100 text-slate-400');
    expect(emptyHtml).not.toContain('bg-emerald-600 text-white hover:bg-emerald-700');

    const filledHtml = renderToStaticMarkup(
      React.createElement(FroyekQuickChatBarView, { ...baseProps, value: 'Cek estimator Verita' }),
    );
    expect(filledHtml).toContain('bg-emerald-600 text-white hover:bg-emerald-700');
  });
});
