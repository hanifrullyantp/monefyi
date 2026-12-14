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
import type {
  ChatActionCardBlock,
  ChatRealizationPreviewBlock,
  ChatRichBlock,
  ChatTableBlock,
} from '../chatBlocks';
import { tryResolveAppControlIntent } from '../appControlEngine';
import {
  isEstimatorCreationPrompt,
  parseEstimatorChatPrompt,
  resolveEstimatorTargetProjectAndOwner,
} from '../estimatorChatParser';
import { interpretCommandWithContext, resolvePageContext } from '../pageContextRegistry';
import { runChatCommand } from '../../../services/chatCommandEngine';
import { ChatMessageBlocks } from '../../../components/chat/ChatMessageBlocks';
import { RealizationPreviewCard } from '../../../components/chat/RealizationPreviewCard';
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
      total_selling_price: 1_600_000,
      items: [
        {
          id: 'item-verita-1',
          name: 'Ganti sink',
          unit: 'ls',
          quantity: 1,
          unit_price: 900_000,
          hpp_unit: 700_000,
          total_hpp: 700_000,
          margin_pct: 22.22,
          selling_unit: 900_000,
          total_selling: 900_000,
          category: 'Material',
          notes: 'Item awal',
        },
        {
          id: 'item-verita-2',
          name: 'Pasang keran dapur',
          unit: 'ls',
          quantity: 1,
          unit_price: 700_000,
          hpp_unit: 500_000,
          total_hpp: 500_000,
          margin_pct: 28.57,
          selling_unit: 700_000,
          total_selling: 700_000,
          category: 'Pekerjaan',
          notes: 'Item awal',
        },
      ],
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
  it('memasukkan 6 item pekerjaan Verita = Rp 2.384.000 ke Estimator yang sudah ada (append_estimation_items) & hanya buat baru bila diminta eksplisit', async () => {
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
    expect(resolved.mode).toBe('append_existing');
    expect(resolved.existingEstimation?.id).toBe(VERITA_EST_ID);
    expect(resolved.projectId).toBe(VERITA_PROJECT_ID);
    expect(resolved.projectName).toBe('Kc Karet');
    expect(resolved.customerName).toBe('Verita');
    expect(resolved.suggestedTitle).toBe('Kc Karet');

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
    expect(actionCard?.intentKey).toBe('append_estimation_items');
    expect(actionCard?.route).toBe(`/app/estimator/${VERITA_EST_ID}`);
    const payload = actionCard?.payload ?? {};
    expect(payload.estimationId).toBe(VERITA_EST_ID);
    expect(payload.estimatedTotal).toBe(2_384_000);
    expect(payload.customerName).toBe('Verita');
    expect(payload.projectId).toBe(VERITA_PROJECT_ID);
    expect(Array.isArray(payload.items)).toBe(true);
    expect((payload.items as unknown[]).length).toBe(6);

    // Jika eksplisit meminta "buat estimasi baru", tetap buat dokumen Estimator terpisah
    const explicitNewReply = await runChatCommand({
      sessionId: 'sess-verita-est-new',
      text: `buat estimasi baru untuk project verita\nPasang exhaust fan dinding: Rp700.000`,
      pageContext: homeCtx,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    const newActionCard = explicitNewReply.blocks.find(
      (b): b is ChatActionCardBlock => b.type === 'kartu_tindakan',
    );
    expect(newActionCard?.intentKey).toBe('create_estimation_draft');
  });

  it('navigasi "buka estimator verita", tanya isi estimator, follow-up multi-turn, edit/hapus item, progres proyek, & draf WA', async () => {
    const { rawData } = makeVeritaFixture();
    const homeCtx = resolvePageContext({
      pathname: '/app',
      search: '',
      projects: rawData.projects,
    });

    // 1. Navigasi langsung ke Estimator Verita (Kc Karet)
    const navAction = tryResolveAppControlIntent('buka estimator verita', rawData.projects, {
      estimations: rawData.estimations.map((e) => ({
        id: String(e.id),
        title: String(e.title || ''),
        code: e.code ? String(e.code) : null,
        customer_name: e.customer_name ? String(e.customer_name) : null,
        project_id: e.converted_project_id ? String(e.converted_project_id) : null,
        converted_project_id: e.converted_project_id ? String(e.converted_project_id) : null,
      })),
    });
    expect(navAction?.kind).toBe('navigate');
    expect(navAction?.route).toBe(`/app/estimator/${VERITA_EST_ID}`);

    // 2. Bertanya isi Estimator
    const inspectReply = await runChatCommand({
      sessionId: 'sess-copilot-inspect',
      text: 'apa saja isi estimator verita?',
      pageContext: homeCtx,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    expect(inspectReply.content).toContain('Kc Karet');
    expect(inspectReply.content).not.toMatch(/belum mengenali/i);
    const estTable = inspectReply.blocks.find((b): b is ChatTableBlock => b.type === 'tabel');
    expect(estTable?.rows.length).toBe(2);

    // 3. Pertanyaan pendek 1 kata ("verita") tidak buntu
    const shortReply = await runChatCommand({
      sessionId: 'sess-copilot-short',
      text: 'verita',
      pageContext: homeCtx,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    expect(shortReply.content).toContain('Kc Karet');
    expect(shortReply.content).toContain('Verita');
    expect(shortReply.content).not.toMatch(/belum mengenali/i);

    // 4. Multi-turn follow-up memakai recentMessages tanpa mengulang nama proyek
    const removeFollowUp = await runChatCommand({
      sessionId: 'sess-copilot-followup',
      text: 'hapus item ganti sink',
      recentMessages: [
        { role: 'user', content: 'verita' },
        { role: 'assistant', content: 'Ringkasan Estimator Kc Karet (Owner: Verita).' },
      ],
      pageContext: homeCtx,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    const removeCard = removeFollowUp.blocks.find(
      (b): b is ChatActionCardBlock => b.type === 'kartu_tindakan',
    );
    expect(removeCard?.intentKey).toBe('update_estimation_items');
    expect(removeCard?.payload?.estimationId).toBe(VERITA_EST_ID);

    // 5. Update progres proyek -> approval card
    const progressReply = await runChatCommand({
      sessionId: 'sess-copilot-progress',
      text: 'update progres verita jadi 75%',
      pageContext: homeCtx,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    const progressCard = progressReply.blocks.find(
      (b): b is ChatActionCardBlock => b.type === 'kartu_tindakan',
    );
    expect(progressCard?.intentKey).toBe('update_project_progress');
    expect(progressCard?.payload?.projectId).toBe(VERITA_PROJECT_ID);
    expect(progressCard?.payload?.progress).toBe(75);

    // 6. Draf WA klien -> draf aman di chat
    const waReply = await runChatCommand({
      sessionId: 'sess-copilot-wa',
      text: 'buatkan pesan whatsapp penawaran untuk verita',
      pageContext: homeCtx,
      rawData,
      orgId: 'demo',
      demoActive: true,
    });
    expect(waReply.content).toContain('Verita');
    expect(waReply.content).toContain('Kc Karet');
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

  it('merender Quick Bar 1-baris tema Light kontras tinggi, tombol Riwayat, serta bebas token gelap pada ChatMessageBlocks & RealizationPreviewCard', () => {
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

    expect(contextOptions.map((o) => o.label)).toEqual([
      'Proyek & RAP',
      'Estimator',
      'Keuangan Bisnis',
      'Material & Pricelist',
      'SDM & Absensi',
      'Tugas & Umum',
    ]);
    // Tidak boleh ada spam nama item daftar proyek/estimator di dalam menu dropdown konteks
    expect(contextOptions.some((o) => o.label.includes('@'))).toBe(false);
    // Namun descriptor Estimator tetap menyimpan tautan entitas halaman aktif di balik layar
    const estOption = contextOptions.find((o) => o.label === 'Estimator');
    expect(estOption?.descriptor.entityId).toBe(VERITA_EST_ID);
    expect(estOption?.descriptor.customerName).toBe('Verita');
    expect(estOption?.descriptor.linkedProjectId).toBe(VERITA_PROJECT_ID);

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
      sessions: [
        {
          id: 'sess-prev-1',
          title: 'Estimasi Verita',
          updatedAt: '2026-12-06T00:00:00Z',
          messageCount: 4,
          lastContext: { label: 'Estimator' },
        },
      ],
      onSelectHistorySession: () => {},
      onNewSession: () => {},
    };

    const emptyHtml = renderToStaticMarkup(
      React.createElement(FroyekQuickChatBarView, { ...baseProps, value: '' }),
    );
    expect(emptyHtml).toContain(QUICK_CHAT_PLACEHOLDER);
    expect(emptyHtml).toContain('Tanya apapun, @ untuk tag, / untuk perintah');
    expect(emptyHtml).toContain('data-testid="froyek-quick-plus-btn"');
    expect(emptyHtml).toContain('data-testid="froyek-quick-mic-btn"');
    expect(emptyHtml).toContain('data-testid="froyek-quick-send-btn"');
    expect(emptyHtml).toContain('data-testid="froyek-quick-history-btn"');
    expect(emptyHtml).toContain('data-testid="froyek-context-dropdown"');
    expect(emptyHtml).toContain('Estimator');
    expect(emptyHtml).toContain('bg-slate-100 text-slate-500');
    expect(emptyHtml).toContain('color-scheme:light');
    expect(emptyHtml).not.toContain('bg-emerald-600 text-white hover:bg-emerald-700');

    // Pastikan KEDUA dropdown (Konteks & Riwayat) membuka KE ATAS (bottom-full) dan bukan ke bawah (top-full)
    const openMenusHtml = renderToStaticMarkup(
      React.createElement(FroyekQuickChatBarView, {
        ...baseProps,
        value: '',
        defaultContextMenuOpen: true,
        defaultHistoryMenuOpen: true,
      }),
    );
    expect(openMenusHtml).toContain('data-testid="froyek-context-menu"');
    expect(openMenusHtml).toContain('data-testid="froyek-quick-history-menu"');
    expect(openMenusHtml).toContain('bottom-full');
    expect(openMenusHtml).not.toContain('top-full');
    expect(openMenusHtml).toContain('Proyek &amp; RAP');
    expect(openMenusHtml).toContain('Keuangan Bisnis');
    expect(openMenusHtml).not.toContain('Estimator @Kc Karet');

    const filledHtml = renderToStaticMarkup(
      React.createElement(FroyekQuickChatBarView, { ...baseProps, value: 'Cek estimator Verita' }),
    );
    expect(filledHtml).toContain('bg-emerald-600 text-white hover:bg-emerald-700');

    const sampleBlocks: ChatRichBlock[] = [
      { v: 1, type: 'teks', content: 'Ringkasan **Kc Karet** siap diperiksa.' },
      {
        v: 1,
        type: 'tabel',
        title: 'Daftar Item',
        columns: [{ key: 'nama', label: 'Item' }],
        rows: [{ nama: 'Ganti sink' }],
      },
      {
        v: 1,
        type: 'kartu_tindakan',
        actionId: 'act-preview-1',
        intentKey: 'append_estimation_items',
        title: 'Tambah item Verita',
        summary: 'Masuk ke Estimator Kc Karet',
        preview: '6 item | Rp 2.384.000',
        reversible: true,
        status: 'menunggu',
      },
      {
        v: 1,
        type: 'kartu_keputusan_scan',
        decisionId: 'dec-1',
        clusterKey: 'k-1',
        title: 'Piutang jatuh tempo',
        explanation: 'Perlu tindak lanjut penagihan.',
        itemCount: 1,
        actionType: 'reminder',
        reversible: true,
        allowAlwaysApprove: false,
        status: 'menunggu',
      },
    ];

    const blocksHtml = renderToStaticMarkup(
      React.createElement(ChatMessageBlocks, {
        messageId: 'msg-1',
        blocks: sampleBlocks,
      }),
    );

    const realizationBlock: ChatRealizationPreviewBlock = {
      v: 1,
      type: 'pratinjau_realisasi',
      batchId: 'batch-1',
      idempotencyHash: 'hash-1',
      sourceText: 'Beli sink 900rb untuk Verita',
      projects: rawData.projects.map((p) => ({ id: p.id, name: p.name, client_name: p.client_name })),
      preview: {
        batchId: 'batch-1',
        idempotencyHash: 'hash-1',
        sourceTextHash: 'src-1',
        inheritedContextSummary: ['Estimator @Kc Karet'],
        sourceLineCount: 1,
        rows: [],
        totalNominal: 900_000,
        readyCount: 0,
        readyTotalNominal: 0,
        needsCheckCount: 1,
        rapMatchedCount: 0,
        rapMatchRatePct: 0,
        questions: [],
        suppressedQuestionsCount: 0,
        summaryQuestionNote: null,
        suggestedRules: [],
        blockedReasons: [],
      },
      status: 'menunggu',
    };

    const realizationHtml = renderToStaticMarkup(
      React.createElement(RealizationPreviewCard, {
        block: realizationBlock,
      }),
    );

    for (const html of [emptyHtml, filledHtml, blocksHtml, realizationHtml]) {
      expect(html).not.toMatch(/text-bone|text-mist|bg-panel|bg-surface|bg-canvas|border-line|fill-mist|text-on-accent|dark:/);
    }
  });
});
