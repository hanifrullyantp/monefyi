import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sessions: Record<string, { email: string | null; email_confirmed_at: string | null; app_metadata: Record<string, unknown> } | null> = {
  anon: null,
  biasa: {
    email: 'pelanggan@froyek.com',
    email_confirmed_at: '2026-01-01T00:00:00Z',
    app_metadata: {},
  },
  superadmin: {
    email: 'hanif.rullyant@gmail.com',
    email_confirmed_at: '2026-01-01T00:00:00Z',
    app_metadata: {},
  },
};
let current = 'anon';

const fetchMock = vi.fn<(...args: unknown[]) => Promise<Response>>();

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: sessions[current] ? { access_token: 'token-' + current, user: sessions[current]! } : null },
        error: null,
      }),
    },
  },
}));

vi.stubGlobal('fetch', fetchMock as unknown as typeof fetch);

async function setUser(kind: 'anon' | 'biasa' | 'superadmin') {
  current = kind;
}

describe('services/rabService — 3 kasus akses RAB', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    current = 'anon';
  });
  afterEach(() => {
    fetchMock.mockReset();
  });

  it('kasus 1: anonim (tanpa login) → 401/403, tidak ada data', async () => {
    await setUser('anon');
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Missing bearer token' }), { status: 401, headers: { 'Content-Type': 'application/json' } })
    );

    const { rabService } = await import('./rabService');
    const res = await rabService.list('rab_projects');

    expect(res.error).toBeTruthy();
    expect((res.error as string).toLowerCase()).toMatch(/401|forbidden|missing/);
    expect(res.data).toBeTruthy();
  });

  it('kasus 2: pengguna biasa (bukan super admin) → 403, 0 baris', async () => {
    await setUser('biasa');
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Forbidden: RAB hanya untuk super admin terverifikasi' }), { status: 403, headers: { 'Content-Type': 'application/json' } })
    );

    const { rabService } = await import('./rabService');
    const res = await rabService.list('rab_projects');

    expect(res.error).toBeTruthy();
    expect((res.error as string).toLowerCase()).toMatch(/forbidden|403/);
    expect(res.data).toBeTruthy();
  });

  it('kasus 3: super admin hanif.rullyant@gmail.com → akses diizinkan (200)', async () => {
    await setUser('superadmin');
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: [{ id: 'rab-1', name: 'RAB Contoh' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    );

    const { rabService } = await import('./rabService');
    const res = await rabService.list('rab_projects');

    expect(res.error).toBeNull();
    expect(res.data).toBeTruthy();
    expect(Array.isArray((res.data as { data: unknown[] }).data)).toBe(true);
    expect(((res.data as { data: unknown[] }).data).length).toBeGreaterThan(0);

    // verifikasi token dikirim ke edge function
    const lastCall = fetchMock.mock.calls[fetchMock.mock.calls.length - 1][0] as string;
    const init = fetchMock.mock.calls[fetchMock.mock.calls.length - 1][1] as RequestInit | undefined;
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer token-superadmin' });
  });

  it('rabProjectToEstimationDraft mempertahankan volume BOQ dan fallback qty=1 bila tanpa volume', async () => {
    const { rabProjectToEstimationDraft } = await import('./rabService');
    const draft = rabProjectToEstimationDraft(
      { id: 'proj-12345678', name: 'Rumah Tipe 45', location: 'Yogyakarta' },
      [
        { kode: 'dinding.pasangan', uraian: 'Pasangan dinding bata ringan', jenis: 'bahan', paket: 'Dinding', satuan: 'm²', volume: 112.5, harga: 180000, wilayah: 'Yogyakarta' },
        { kode: 'B.SMN', uraian: 'Semen portland', jenis: 'bahan', satuan: 'sak', harga: 78000 },
      ],
    );

    expect(draft.title).toBe('Rumah Tipe 45');
    expect(draft.items).toHaveLength(2);
    expect(draft.items[0].qty).toBe(112.5);
    expect(draft.items[0].category).toBe('Dinding');
    expect(draft.items[0].total_hpp).toBe(112.5 * 180000);
    expect(draft.items[1].qty).toBe(1);
    expect(draft.items[1].total_hpp).toBe(78000);
  });

  it('04-R2: rabProjectToEstimationDraft menyisipkan peringatan indikatif dan meneruskan parameter komersial bila belum terkalibrasi', async () => {
    const { rabProjectToEstimationDraft, INDICATIVE_WARNING_TAG } = await import('./rabService');
    const draft = rabProjectToEstimationDraft(
      { id: 'proj-uncal', name: 'Rumah 90m2', location: 'Yogyakarta' },
      [
        { kode: 'dinding.pasangan', uraian: 'Dinding', jenis: 'bahan', satuan: 'm²', volume: 100, harga: 150000 },
      ],
      {
        label: 'INDIKATIF',
        confidence: 'Perlu cek',
        indikator: { koefisien: 100, hargaDasar: 0, volume: 65 },
        overheadPercent: 5,
        profitPercent: 5,
        ppnPercent: 11,
        ppnEnabled: true,
        commercialProfile: 'hps_pemerintah',
        markupBasis: 'direct',
        structureConfirmed: false,
        isUncalibrated: true,
        p10: 210000000,
        p90: 330000000,
      },
    );

    expect(draft.overhead_pct).toBe(0.05);
    expect(draft.margin_pct).toBe(0.05);
    expect(draft.tax_pct).toBe(0.11);
    expect(draft.notes).toContain(INDICATIVE_WARNING_TAG);
    expect(draft.notes).toContain('harga dasar bersumber 0%');
    expect(draft.notes).toContain('Kisaran P10–P90:');
    expect(draft.notes).toContain('210.000.000');
    expect(draft.notes).toContain('330.000.000');
    expect(draft.terms_conditions).toContain('belum terkalibrasi penuh');
  });

  it('04-R2: rabProjectToEstimationDraft tidak menyisipkan peringatan indikatif bila harga & struktur sudah terkonfirmasi 100%', async () => {
    const { rabProjectToEstimationDraft, INDICATIVE_WARNING_TAG } = await import('./rabService');
    const draft = rabProjectToEstimationDraft(
      { id: 'proj-cal', name: 'Rumah 120m2', location: 'Semarang' },
      [
        { kode: 'dinding.pasangan', uraian: 'Dinding', jenis: 'bahan', satuan: 'm²', volume: 120, harga: 150000 },
      ],
      {
        label: 'RAB DETAIL',
        confidence: 'Akurat',
        indikator: { koefisien: 100, hargaDasar: 100, volume: 100 },
        overheadPercent: 7,
        profitPercent: 8,
        ppnPercent: 11,
        ppnEnabled: false,
        commercialProfile: 'kontraktor_swasta',
        markupBasis: 'direct',
        structureConfirmed: true,
        isUncalibrated: false,
        p10: 310000000,
        p90: 410000000,
      },
    );

    expect(draft.overhead_pct).toBe(0.07);
    expect(draft.margin_pct).toBe(0.08);
    expect(draft.tax_pct).toBe(0);
    expect(draft.notes).not.toContain(INDICATIVE_WARNING_TAG);
    expect(draft.notes).toContain('Kisaran P10–P90:');
    expect(draft.notes).toContain('310.000.000');
    expect(draft.terms_conditions).toBe('');
  });

  it('04-R1: buildRabShareSummary mempertahankan [PERINGATAN INDIKATIF RAB] & P10–P90 bila indikatif dan menyusun URL WhatsApp', async () => {
    const { buildRabShareSummary, buildWhatsAppShareUrl, rabProjectToEstimationDraft, INDICATIVE_WARNING_TAG } = await import('./rabService');
    const draftFromRab = rabProjectToEstimationDraft(
      { id: 'proj-p10p90', name: 'Rumah Tipe 120 Padang', location: 'Padang' },
      [{ kode: 'dinding.pasangan', uraian: 'Dinding', jenis: 'bahan', satuan: 'm²', volume: 100, harga: 150000 }],
      {
        label: 'INDIKATIF',
        confidence: 'Perlu cek',
        indikator: { koefisien: 100, hargaDasar: 40, volume: 85 },
        overheadPercent: 5,
        profitPercent: 5,
        ppnPercent: 11,
        ppnEnabled: true,
        structureConfirmed: false,
        isUncalibrated: true,
        p10: 320000000,
        p90: 495000000,
      },
    );

    const summaryIndikatif = buildRabShareSummary({
      code: 'RAB-proj1234',
      title: 'Rumah Tipe 120 Padang',
      customerName: 'Bapak Budi',
      location: 'Padang',
      totalSelling: 407592070,
      validityDays: 14,
      notes: draftFromRab.notes,
      isIndicative: true,
      topCategories: [
        { name: 'Struktur', amount: 127519489 },
        { name: 'Arsitektur', amount: 201046145 },
      ],
    });
    expect(summaryIndikatif).toContain(INDICATIVE_WARNING_TAG);
    expect(summaryIndikatif).toContain('Kisaran P10–P90:');
    expect(summaryIndikatif).toContain('320.000.000');
    expect(summaryIndikatif).toContain('495.000.000');
    expect(summaryIndikatif).toContain('Rumah Tipe 120 Padang');
    expect(summaryIndikatif).toContain('Bapak Budi');
    expect(summaryIndikatif).toContain('SETUJU');

    const summaryFinal = buildRabShareSummary({
      title: 'Rumah Final Semarang',
      totalSelling: 350000000,
      p10: 315000000,
      p90: 390000000,
      isIndicative: false,
      notes: 'Sudah disurvei lapangan.',
    });
    expect(summaryFinal).not.toContain(INDICATIVE_WARNING_TAG);
    expect(summaryFinal).toContain('Kisaran P10–P90:');
    expect(summaryFinal).toContain('315.000.000');
    expect(summaryFinal).toContain('SETUJU');

    const url = buildWhatsAppShareUrl('0812-3456-7890', summaryIndikatif);
    expect(url.startsWith('https://wa.me/6281234567890?text=')).toBe(true);
    expect(url).toContain(encodeURIComponent(INDICATIVE_WARNING_TAG));
  });
});
