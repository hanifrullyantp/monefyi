import { hargaBersumber, lokasiCocok, normalizeKomponen } from "../data/komponenSource";
import type {
  Komponen,
  MaterialPriceIndexPoint,
  PriceBookEntry,
  PriceReference,
  RegionIndexEntry,
  SumberJenis,
} from "../data/types";
import { eskalasi } from "./eskalasi";

export interface ResolveKomponenContext {
  location: string;
  now: Date;
  staleMonths: number;
  projectOverrides?: Record<string, { harga: number; satuan: string; alasan?: string; updatedAt?: string }>;
  priceBook?: PriceBookEntry[];
  references?: PriceReference[];
  regionIkk?: RegionIndexEntry[];
  materialIndices?: MaterialPriceIndexPoint[];
}

export type ResolvedKomponen = Komponen & {
  sumberJenis: SumberJenis;
  lokasi: string;
  indeksTermasuk: boolean;
  sumber: string;
};

const THREE_MONTHS_MS = 3 * 30.44 * 24 * 3600 * 1000;

export function normalizeUnit(u: string | undefined): string {
  return (u ?? "")
    .toLowerCase()
    .trim()
    .replace(/³/g, "3")
    .replace(/²/g, "2")
    .replace(/m\s*['’]/g, "m")
    .replace(/\s+/g, "");
}

export function unitsMatch(a: string | undefined, b: string | undefined): boolean {
  const na = normalizeUnit(a);
  const nb = normalizeUnit(b);
  return Boolean(na && nb && na === nb);
}

function findRegionIkk(regionIkk: RegionIndexEntry[] | undefined, location: string): RegionIndexEntry | undefined {
  if (!regionIkk?.length || !location) return undefined;
  const matches = regionIkk.filter((r) => r.ikk > 0 && lokasiCocok(r.nama, location));
  if (matches.length === 0) return undefined;
  // Prioritaskan Kota bila ada ambiguity Kota vs Kab. dengan nama sama
  const kota = matches.find((r) => /^kota\b/i.test(r.nama.trim()));
  return kota ?? matches[0];
}

function maybeApplyEskalasi(
  harga: number,
  tanggalBerlaku: string,
  baseSumber: string,
  baseJenis: SumberJenis,
  now: Date,
  materialIndices: MaterialPriceIndexPoint[] | undefined,
): { harga: number; tanggalBerlaku: string; sumber: string; sumberJenis: SumberJenis } {
  const t = new Date(tanggalBerlaku).getTime();
  if (!Number.isFinite(t) || now.getTime() - t <= THREE_MONTHS_MS) {
    return { harga, tanggalBerlaku, sumber: baseSumber, sumberJenis: baseJenis };
  }
  const esc = eskalasi(harga, tanggalBerlaku, now, materialIndices ?? []);
  if (!esc) {
    // Tidak ada indeks: pertahankan tanggal asli agar terdeteksi basi oleh isStale
    return { harga, tanggalBerlaku, sumber: baseSumber, sumberJenis: baseJenis };
  }
  return {
    harga: esc.harga,
    tanggalBerlaku: now.toISOString().slice(0, 10),
    sumber: `${baseSumber} · eskalasi ${esc.formula}`,
    sumberJenis: "eskalasi",
  };
}

/**
 * Resolusi harga komponen deterministik (urutan prioritas Fase B3):
 * 1. Override khusus proyek (`input_pengguna`, `indeksTermasuk: true`)
 * 2. Buku harga pengguna cocok lokasi & satuan (`input_pengguna`, `indeksTermasuk: true`)
 * 3. (Kalibrasi tetap diterapkan pada level faktor engine di `prepare` / `unitPriceFromAnalysis`)
 * 4. Referensi SSH daerah berstatus `terbit` cocok lokasi & satuan (`ssh_daerah`, `indeksTermasuk: true`)
 * 5. Referensi nasional berstatus `terbit` × IKK BPS / 100 (`riset_resmi`, `indeksTermasuk: true`)
 * 6. Fallback komponen katalog apa adanya (`indeksTermasuk: false`)
 */
export function resolveKomponen(k: Komponen, ctx: ResolveKomponenContext): ResolvedKomponen {
  const norm = normalizeKomponen(k);

  // 1. Project override
  const ov = ctx.projectOverrides?.[norm.kode];
  if (ov && unitsMatch(ov.satuan, norm.satuan) && Number.isFinite(ov.harga) && ov.harga >= 0) {
    const tanggal = ov.updatedAt ? ov.updatedAt.slice(0, 10) : ctx.now.toISOString().slice(0, 10);
    return {
      ...norm,
      harga: Math.round(ov.harga),
      tanggalBerlaku: tanggal,
      sumberJenis: "input_pengguna",
      lokasi: ctx.location,
      wilayah: ctx.location,
      indeksTermasuk: true,
      sumber: ov.alasan ? `Harga proyek (${ov.alasan})` : "Harga khusus proyek (pengguna)",
    };
  }

  // 2. Price book pengguna (lokasi cocok & satuan cocok)
  const bookMatches = (ctx.priceBook ?? []).filter(
    (entry) =>
      entry.kode === norm.kode &&
      lokasiCocok(entry.lokasi, ctx.location) &&
      unitsMatch(entry.satuan, norm.satuan),
  );
  if (bookMatches.length > 0) {
    const best = [...bookMatches].sort((a, b) => (b.versi - a.versi) || b.updatedAt.localeCompare(a.updatedAt))[0];
    return {
      ...norm,
      harga: Math.round(best.harga),
      tanggalBerlaku: best.updatedAt.slice(0, 10),
      sumberJenis: "input_pengguna",
      lokasi: best.lokasi,
      wilayah: best.lokasi,
      indeksTermasuk: true,
      sumber: best.catatan ? `Harga Saya · ${best.catatan}` : "Harga Saya (buku harga pengguna)",
    };
  }

  // Filter hanya referensi berstatus 'terbit'
  const published = (ctx.references ?? []).filter(
    (r) => r.status === "terbit" && r.komponenKode === norm.kode && unitsMatch(r.satuan, norm.satuan),
  );

  // 4. SSH daerah terbit (lokasi cocok, bukan nasional)
  const sshMatches = published
    .filter((r) => !/^nasional$/i.test(r.lokasi.trim()) && lokasiCocok(r.lokasi, ctx.location))
    .sort((a, b) => b.tanggalBerlaku.localeCompare(a.tanggalBerlaku));
  if (sshMatches.length > 0) {
    const ref = sshMatches[0];
    const baseSumber = `SSH ${ref.lokasi} (${ref.periode}${ref.halaman ? `, hlm. ${ref.halaman}` : ""})`;
    const adj = maybeApplyEskalasi(
      Math.round(ref.harga),
      ref.tanggalBerlaku,
      baseSumber,
      "ssh_daerah",
      ctx.now,
      ctx.materialIndices,
    );
    return {
      ...norm,
      harga: adj.harga,
      tanggalBerlaku: adj.tanggalBerlaku,
      sumberJenis: adj.sumberJenis,
      lokasi: ref.lokasi,
      wilayah: ref.lokasi,
      indeksTermasuk: true,
      sumber: adj.sumber,
    };
  }

  // 5. Referensi nasional terbit × IKK(location) / 100 bila IKK BPS nyata tersedia
  const natMatches = published
    .filter((r) => /^nasional$/i.test(r.lokasi.trim()))
    .sort((a, b) => b.tanggalBerlaku.localeCompare(a.tanggalBerlaku));
  const ikkRow = findRegionIkk(ctx.regionIkk, ctx.location);
  if (natMatches.length > 0 && ikkRow) {
    const natRef = natMatches[0];
    const scaled = Math.round(natRef.harga * (ikkRow.ikk / 100));
    const baseSumber = `Ref nasional ${Math.round(natRef.harga).toLocaleString("id-ID")} × IKK ${ikkRow.nama} (${ikkRow.ikk}/100)`;
    const adj = maybeApplyEskalasi(
      scaled,
      natRef.tanggalBerlaku,
      baseSumber,
      "riset_resmi",
      ctx.now,
      ctx.materialIndices,
    );
    return {
      ...norm,
      harga: adj.harga,
      tanggalBerlaku: adj.tanggalBerlaku,
      sumberJenis: adj.sumberJenis,
      lokasi: ctx.location,
      wilayah: ctx.location,
      indeksTermasuk: true,
      sumber: adj.sumber,
    };
  }

  // 6. Fallback komponen katalog (tetap memakai indeks wilayah CONFIG bila indeksTermasuk false)
  const resolved: ResolvedKomponen = {
    ...norm,
    indeksTermasuk: Boolean(norm.indeksTermasuk),
  };
  // Jaga agar apakah komponen bawaan bersumber tetap mengikuti metadata yang ada
  void hargaBersumber;
  return resolved;
}

