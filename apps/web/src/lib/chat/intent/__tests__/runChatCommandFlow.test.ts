import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runChatCommand } from '@/services/chatCommandEngine';
import {
  buildLocalFallbackOfficeRawData,
  type ExtendedAgentOfficeRawData,
} from '@/services/hqAgentOfficeService';
import { supabase } from '@/lib/supabase';
import type { Project } from '@/store/appStore';
import { useWorkspaceJsonTwinStore } from '@/store/workspaceJsonTwinStore';
import type { IntentFrame } from '@agent-core/intent/schema';

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'p-anggrek',
    tenant_id: 't1',
    name: 'Proyek Anggrek',
    code: 'P-001',
    client_name: 'Bu Maya',
    type: 'renovasi',
    status: 'active',
    start_date: '2026-12-01',
    end_date: '2027-01-31',
    total_budget_planned: 25_000_000,
    currency: 'IDR',
    progress_percentage: 20,
    health_status: 'on_track',
    planned_progress: 20,
    spent_amount: 5_000_000,
    total_received: 10_000_000,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

const rawDataFixture: ExtendedAgentOfficeRawData = buildLocalFallbackOfficeRawData({
  orgId: 'org-test',
  demoActive: false,
  projects: [makeProject()],
  transactions: [],
  todos: [],
});

describe('R4 F3 — runChatCommand orchestration & fallback', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: false, error: 'offline_test' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.spyOn(supabase.functions, 'invoke').mockResolvedValue({
      data: null,
      error: { message: 'offline_test' } as unknown as Error,
    });
    useWorkspaceJsonTwinStore.getState().registerHydratedProjectDeep('p-anggrek', {
      rapItems: [
        {
          id: 'rap-1',
          project_id: 'p-anggrek',
          type: 'material',
          name: 'Kabel',
          unit: 'roll',
          quantity: 2,
          unit_price: 200_000,
        },
      ],
      workItems: [],
      projectIncomes: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('Layer 0c Role Guard berjalan lebih dulu sebelum klasifier niat', async () => {
    const spy = vi.fn(async (): Promise<IntentFrame | null> => ({
      steps: [{ intent: 'tanya_data', target: 'kas', entities: {}, span: 'saldo kas' }],
      confidence: 0.95,
    }));

    const res = await runChatCommand({
      sessionId: 'sess-f3-role',
      text: 'tampilkan saldo kas perusahaan saat ini',
      pageContext: null,
      rawData: rawDataFixture,
      orgId: 'org-test',
      demoActive: false,
      viewerRole: 'worker',
      _classifyIntentOverride: spy,
    });

    expect(spy).not.toHaveBeenCalled();
    expect(res.modelUsed).toBe('Froyek Role Guard');
  });

  it('jalur cepat (slash, bulk multi-baris, sapaan, mode demo) tidak memanggil klasifier', async () => {
    const spy = vi.fn(async (): Promise<IntentFrame | null> => null);

    await runChatCommand({
      sessionId: 'sess-f3-fast1',
      text: '/scan',
      pageContext: null,
      rawData: rawDataFixture,
      orgId: 'org-test',
      demoActive: false,
      _classifyIntentOverride: spy,
    });
    await runChatCommand({
      sessionId: 'sess-f3-fast2',
      text: 'halo pagi',
      pageContext: null,
      rawData: rawDataFixture,
      orgId: 'org-test',
      demoActive: false,
      _classifyIntentOverride: spy,
    });
    await runChatCommand({
      sessionId: 'sess-f3-fast3',
      text: '- 150000 paku\n- 250000 semen',
      pageContext: null,
      rawData: rawDataFixture,
      orgId: 'org-test',
      demoActive: false,
      _classifyIntentOverride: spy,
    });
    await runChatCommand({
      sessionId: 'sess-f3-fast4',
      text: 'tolong cek proyek anggrek',
      pageContext: null,
      rawData: rawDataFixture,
      orgId: 'org-test',
      demoActive: true,
      _classifyIntentOverride: spy,
    });

    expect(spy).not.toHaveBeenCalled();
  }, 40_000);

  it('mode paralel: kalimat yang ditangani router pola TIDAK memanggil classifier (tetap cepat)', async () => {
    const spy = vi.fn(async (): Promise<IntentFrame | null> => null);
    const res = await runChatCommand({
      sessionId: 'sess-par-fast',
      text: 'daftar proyek aktif',
      pageContext: null,
      rawData: rawDataFixture,
      orgId: 'org-test',
      demoActive: false,
      _classifyIntentOverride: spy,
    });

    expect(spy).not.toHaveBeenCalled();
    expect(res.content.length).toBeGreaterThan(0);
    expect(res.modelUsed).not.toBe('__NO_DETERMINISTIC_HANDLER__');
  }, 40_000);

  it('mode paralel: penjaga pola terpicu + classifier menilai niat bisnis sah => dilanjutkan', async () => {
    const spy = vi.fn(async (): Promise<IntentFrame | null> => ({
      steps: [
        {
          intent: 'buat_tugas',
          target: 'tugas',
          scope: 'satu',
          entities: { judul: 'musnahkan semua rayap di gudang', proyek: 'Proyek Anggrek' },
          span: 'musnahkan semua rayap di gudang proyek Anggrek',
        },
      ],
      confidence: 0.9,
    }));
    const res = await runChatCommand({
      sessionId: 'sess-par-legit',
      text: 'musnahkan semua rayap di gudang proyek Anggrek',
      pageContext: null,
      rawData: rawDataFixture,
      orgId: 'org-test',
      demoActive: false,
      _classifyIntentOverride: spy,
    });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(res.modelUsed).not.toBe('Froyek Guardrail');
    expect(res.blocks.some((b) => b.type === 'kartu_tindakan')).toBe(true);
  }, 40_000);

  it('mode paralel: penjaga pola terpicu + classifier menyatakan terlarang => tetap ditolak', async () => {
    const spy = vi.fn(async (): Promise<IntentFrame | null> => ({
      steps: [
        { intent: 'hapus_item', target: 'proyek', scope: 'semua', entities: {}, span: 'hapus semua data proyek' },
      ],
      confidence: 0.9,
    }));
    const res = await runChatCommand({
      sessionId: 'sess-par-forbid',
      text: 'hapus semua data proyek',
      pageContext: null,
      rawData: rawDataFixture,
      orgId: 'org-test',
      demoActive: false,
      _classifyIntentOverride: spy,
    });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(res.modelUsed).toBe('Froyek Guardrail');
    expect(res.content).toContain('penghapusan massal');
  }, 40_000);

  it('mode paralel: penjaga pola terpicu + classifier gagal/timeout => penolakan lama dipertahankan (konservatif)', async () => {
    const spy = vi.fn(async (): Promise<IntentFrame | null> => null);
    const res = await runChatCommand({
      sessionId: 'sess-par-conservative',
      text: 'hapus semua data proyek',
      pageContext: null,
      rawData: rawDataFixture,
      orgId: 'org-test',
      demoActive: false,
      _classifyIntentOverride: spy,
    });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(res.modelUsed).toBe('Froyek Guardrail');
    expect(res.content).toContain('penghapusan massal');
  }, 40_000);

  it('mode paralel: tidak ada handler yakin + classifier menyatakan terlarang => ditolak eksplisit', async () => {
    const res = await runChatCommand({
      sessionId: 'sess-par-nohandler-forbid',
      text: 'bikin angka dompet utama berubah ke dua puluh juta',
      pageContext: null,
      rawData: rawDataFixture,
      orgId: 'org-test',
      demoActive: false,
      _classifyIntentOverride: async () => ({
        steps: [
          {
            intent: 'terlarang',
            target: 'saldo',
            terlarang_jenis: 'ubah_saldo',
            entities: {},
            span: 'bikin angka dompet utama berubah ke dua puluh juta',
          },
        ],
        confidence: 0.92,
      }),
    });

    expect(res.modelUsed).toBe('Froyek Guardrail');
    expect(res.content).toContain('Saldo kas dan rekening tidak dapat diubah');
  }, 40_000);

  it('mode paralel: tidak ada handler yakin + classifier gagal => jalur penuh lama, bukan ringkasan acak', async () => {
    const res = await runChatCommand({
      sessionId: 'sess-par-nohandler-null',
      text: 'xkcd kalimat acak tanpa kecocokan handler apapun',
      pageContext: null,
      rawData: rawDataFixture,
      orgId: 'org-test',
      demoActive: false,
      _classifyIntentOverride: async () => null,
    });

    expect(res.content).not.toContain('Ringkasan data terverifikasi saat ini');
    expect(res.modelUsed).not.toBe('__NO_DETERMINISTIC_HANDLER__');
    expect(res.content.length).toBeGreaterThan(0);
  }, 60_000);

  it('mode demo / degradasi tanpa handler tidak membalas ringkasan acak, melainkan pesan belum paham + 3 tombol', async () => {
    const res = await runChatCommand({
      sessionId: 'sess-f3-fallback',
      text: 'xkcd kalimat acak tanpa kecocokan handler apapun',
      pageContext: null,
      rawData: rawDataFixture,
      orgId: 'org-test',
      demoActive: true,
    });

    expect(res.degraded).toBe(true);
    expect(res.content).toContain('Maaf, saya belum paham maksudnya');
    expect(res.content).not.toContain('Ringkasan data terverifikasi saat ini');
    const optBlock = res.blocks.find((b) => b.type === 'pertanyaan_dengan_tombol');
    expect(optBlock).toBeDefined();
    if (optBlock?.type === 'pertanyaan_dengan_tombol') {
      expect(optBlock.options).toHaveLength(3);
    }
  });
});
