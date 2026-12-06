import { supabase } from '../lib/supabase';
import {
  DEFAULT_MATERIAL_INDICES,
  DEFAULT_PUBLISHED_REFERENCES,
  DEFAULT_REGION_IKK,
} from '@rab-module/data/priceDefaults';
import type {
  MaterialPriceIndexPoint,
  PriceReference,
  RegionIndexEntry,
} from '@rab-module/data/types';

export interface LiveRabPricePayload {
  references: PriceReference[];
  regionIkk: RegionIndexEntry[];
  materialIndices: MaterialPriceIndexPoint[];
  fromSupabase: boolean;
}

/**
 * Ambil data IKK BPS & referensi harga berstatus `terbit` dari Supabase live.
 * Selalu fallback aman ke bundel terverifikasi di repo bila tabel masih kosong atau offline.
 */
export async function fetchLiveRabPriceData(): Promise<LiveRabPricePayload> {
  try {
    const [ikkRes, refRes] = await Promise.all([
      supabase
        .from('rab_region_index')
        .select('kode_wilayah,nama,ikk,tahun')
        .order('kode_wilayah', { ascending: true })
        .limit(1000),
      supabase
        .from('rab_price_reference')
        .select('id,komponen_kode,lokasi,harga,satuan,source_id,halaman,tanggal_berlaku,status,periode')
        .eq('status', 'terbit')
        .limit(2000),
    ]);

    const ikkRows: RegionIndexEntry[] =
      !ikkRes.error && Array.isArray(ikkRes.data) && ikkRes.data.length > 0
        ? ikkRes.data.map((row) => ({
            kodeWilayah: String(row.kode_wilayah),
            nama: String(row.nama),
            ikk: Number(row.ikk),
            tahun: Number(row.tahun),
            sourceId: 'bps-ikk-2025',
          }))
        : DEFAULT_REGION_IKK;

    const refRows: PriceReference[] =
      !refRes.error && Array.isArray(refRes.data) && refRes.data.length > 0
        ? refRes.data.map((row) => ({
            id: String(row.id),
            komponenKode: String(row.komponen_kode),
            lokasi: String(row.lokasi),
            harga: Number(row.harga),
            satuan: String(row.satuan),
            sourceId: String(row.source_id),
            halaman: row.halaman ? String(row.halaman) : null,
            tanggalBerlaku: String(row.tanggal_berlaku),
            status: 'terbit',
            periode: String(row.periode),
          }))
        : DEFAULT_PUBLISHED_REFERENCES;

    return {
      references: refRows,
      regionIkk: ikkRows,
      materialIndices: DEFAULT_MATERIAL_INDICES,
      fromSupabase:
        !ikkRes.error &&
        !refRes.error &&
        ((ikkRes.data?.length ?? 0) > 0 || (refRes.data?.length ?? 0) > 0),
    };
  } catch {
    return {
      references: DEFAULT_PUBLISHED_REFERENCES,
      regionIkk: DEFAULT_REGION_IKK,
      materialIndices: DEFAULT_MATERIAL_INDICES,
      fromSupabase: false,
    };
  }
}

/**
 * Terbitkan atau perbarui status referensi terpilih di Supabase (hanya diizinkan bagi Super Admin via RLS).
 */
export async function publishReferencesStatusSupabase(
  refs: PriceReference[],
): Promise<{ count: number; error?: string }> {
  const validIds = refs.map((r) => r.id).filter((id): id is string => Boolean(id && /^[0-9a-f-]{36}$/i.test(id)));
  if (validIds.length === 0) {
    return { count: refs.length };
  }
  const { error, count } = await supabase
    .from('rab_price_reference')
    .update({ status: 'terbit' }, { count: 'exact' })
    .in('id', validIds);

  if (error) {
    return { count: 0, error: error.message };
  }
  return { count: count ?? validIds.length };
}
