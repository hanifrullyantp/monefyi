import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_MATERIAL_INDICES,
  DEFAULT_PUBLISHED_REFERENCES,
  DEFAULT_REGION_IKK,
} from '@rab-module/data/priceDefaults';

type QueryResult = { data: unknown[] | null; error: { message: string } | null; count?: number | null };

let ikkResult: QueryResult = { data: null, error: null };
let refResult: QueryResult = { data: null, error: null };
let updateResult: QueryResult = { data: null, error: null, count: 0 };

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'rab_region_index') {
        return {
          select: () => ({
            order: () => ({
              limit: async () => ikkResult,
            }),
          }),
        };
      }
      if (table === 'rab_price_reference') {
        return {
          select: () => ({
            eq: () => ({
              limit: async () => refResult,
            }),
          }),
          update: () => ({
            in: async () => updateResult,
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  },
}));

describe('services/rabPriceService', () => {
  beforeEach(() => {
    ikkResult = { data: null, error: null };
    refResult = { data: null, error: null };
    updateResult = { data: null, error: null, count: 0 };
  });

  it('fallback aman ke bundel lokal terverifikasi saat tabel Supabase kosong atau error', async () => {
    const { fetchLiveRabPriceData } = await import('./rabPriceService');

    ikkResult = { data: [], error: null };
    refResult = { data: [], error: null };
    const emptyRes = await fetchLiveRabPriceData();
    expect(emptyRes.fromSupabase).toBe(false);
    expect(emptyRes.regionIkk).toEqual(DEFAULT_REGION_IKK);
    expect(emptyRes.references).toEqual(DEFAULT_PUBLISHED_REFERENCES);
    expect(emptyRes.materialIndices).toEqual(DEFAULT_MATERIAL_INDICES);

    ikkResult = { data: null, error: { message: 'network error' } };
    refResult = { data: null, error: { message: 'network error' } };
    const errRes = await fetchLiveRabPriceData();
    expect(errRes.fromSupabase).toBe(false);
    expect(errRes.regionIkk.length).toBeGreaterThan(0);
    expect(errRes.references.length).toBeGreaterThan(0);
  });

  it('memakai data live Supabase saat rab_region_index dan rab_price_reference terisi', async () => {
    const { fetchLiveRabPriceData } = await import('./rabPriceService');

    ikkResult = {
      data: [{ kode_wilayah: '3471', nama: 'Kota Yogyakarta', ikk: 95.4, tahun: 2025 }],
      error: null,
    };
    refResult = {
      data: [
        {
          id: '11111111-1111-1111-1111-111111111111',
          komponen_kode: 'B.SMN',
          lokasi: 'Kota Yogyakarta',
          harga: 72500,
          satuan: 'sak',
          source_id: 'ssh-yogya-2025',
          halaman: '12',
          tanggal_berlaku: '2026-01-01',
          status: 'terbit',
          periode: '2026-Q4',
        },
      ],
      error: null,
    };

    const res = await fetchLiveRabPriceData();
    expect(res.fromSupabase).toBe(true);
    expect(res.regionIkk).toHaveLength(1);
    expect(res.regionIkk[0].nama).toBe('Kota Yogyakarta');
    expect(res.references).toHaveLength(1);
    expect(res.references[0].harga).toBe(72500);
    expect(res.references[0].status).toBe('terbit');
  });

  it('publishReferencesStatusSupabase hanya meng-update UUID valid dan mengembalikan error bila RLS menolak', async () => {
    const { publishReferencesStatusSupabase } = await import('./rabPriceService');

    const localOnly = await publishReferencesStatusSupabase([
      {
        id: 'local-id',
        komponenKode: 'B.SMN',
        lokasi: 'Yogyakarta',
        harga: 70000,
        satuan: 'sak',
        sourceId: 'ssh',
        halaman: null,
        tanggalBerlaku: '2026-01-01',
        status: 'draft',
        periode: '2026-Q4',
      },
    ]);
    expect(localOnly).toEqual({ count: 1 });

    updateResult = { data: null, error: { message: 'RLS denied' }, count: 0 };
    const denied = await publishReferencesStatusSupabase([
      {
        id: '11111111-1111-1111-1111-111111111111',
        komponenKode: 'B.SMN',
        lokasi: 'Yogyakarta',
        harga: 70000,
        satuan: 'sak',
        sourceId: 'ssh',
        halaman: null,
        tanggalBerlaku: '2026-01-01',
        status: 'draft',
        periode: '2026-Q4',
      },
    ]);
    expect(denied).toEqual({ count: 0, error: 'RLS denied' });
  });
});
