import { hargaBersumber, lokasiCocok, normalizeKomponen } from "../data/komponenSource";
import type {
  Komponen,
  KomponenJenis,
  MaterialPriceIndexPoint,
  PriceBookEntry,
  PriceReference,
  RegionIndexEntry,
  SumberJenis,
} from "../data/types";
import { eskalasi, isIhpbEligibleJenis } from "./eskalasi";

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

export function findRegionIkk(regionIkk: RegionIndexEntry[] | undefined, location: string): RegionIndexEntry | undefined {
  if (!regionIkk?.length || !location) return undefined;
  const matches = regionIkk.filter((r) => r.ikk > 0 && lokasiCocok(r.nama, location));
  if (matches.length > 0) {
    const kota = matches.find((r) => /^kota\b/i.test(r.nama.trim()));
    return kota ?? matches[0];
  }
  const clean = location.trim().toLowerCase().replace(/\s+/g, " ");
  // Normalisasi Jakarta ("Jakarta" / "DKI Jakarta" -> Kota Adm. Jakarta Pusat atau Provinsi DKI Jakarta)
  if (clean === "jakarta" || clean === "dki jakarta") {
    return (
      regionIkk.find((r) => r.ikk > 0 && /daerah khusus ibukota jakarta$/i.test(r.nama.trim())) ??
      regionIkk.find((r) => r.ikk > 0 && /jakarta pusat/i.test(r.nama.trim()))
    );
  }
  // Tangani Kota Administrasi X
  const admMatch = regionIkk.find(
    (r) =>
      r.ikk > 0 &&
      r.nama
        .trim()
        .toLowerCase()
        .replace(/^kota\s+administrasi\s+/i, "")
        .replace(/^kota\s+adm\.\s*/i, "") === clean,
  );
  if (admMatch) return admMatch;

  // Fallback kabupaten unik bila input tidak memakai awalan Kab./Kota (mis. "Minahasa Utara", "Lombok Barat")
  if (!/^(kota|kab\.?|kabupaten|provinsi)\b/i.test(clean)) {
    const bareMatches = regionIkk.filter(
      (r) =>
        r.ikk > 0 &&
        r.nama
          .trim()
          .toLowerCase()
          .replace(/^kabupaten\s+/i, "")
          .replace(/^kota\s+/i, "") === clean,
    );
    if (bareMatches.length === 1) return bareMatches[0];
  }
  return undefined;
}

function maybeApplyEskalasi(
  harga: number,
  jenis: KomponenJenis,
  tanggalBerlaku: string,
  baseSumber: string,
  baseJenis: SumberJenis,
  now: Date,
  materialIndices: MaterialPriceIndexPoint[] | undefined,
): { harga: number; tanggalBerlaku: string; sumber: string; sumberJenis: SumberJenis } {
  // BPS IHPB hanya mengukur material konstruksi; upah tenaga & sewa alat tidak dieskalasi memakai IHPB.
  if (!isIhpbEligibleJenis(jenis)) {
    return { harga, tanggalBerlaku, sumber: baseSumber, sumberJenis: baseJenis };
  }
  const t = new Date(tanggalBerlaku).getTime();
  if (!Number.isFinite(t) || now.getTime() - t <= THREE_MONTHS_MS) {
    return { harga, tanggalBerlaku, sumber: baseSumber, sumberJenis: baseJenis };
  }
  const esc = eskalasi(harga, tanggalBerlaku, now, materialIndices ?? [], { jenis });
  if (!esc) {
    // Tidak ada indeks: pertahankan tanggal asli agar terdeteksi basi oleh isStale
    return { harga, tanggalBerlaku, sumber: baseSumber, sumberJenis: baseJenis };
  }
  return {
    harga: esc.harga,
    tanggalBerlaku: `${esc.periodeTujuan}-01`,
    sumber: `${baseSumber} · eskalasi IHPB ${esc.formula}`,
    // Pertahankan jenis sumber resmi asli (ssh_daerah / riset_resmi) agar provenance & indikator hargaDasar tetap jujur.
    sumberJenis: baseJenis,
  };
}

export interface PriceResolverIndex {
  bookByKode: Map<string, PriceBookEntry[]>;
  sshByKode: Map<string, PriceReference[]>;
  natByKode: Map<string, PriceReference[]>;
  ikkRow?: RegionIndexEntry;
}

/**
 * Bangun indeks lookup O(1) per komponen untuk satu siklus `prepare()` di engine RAB.
 */
export function createPriceResolverIndex(ctx: ResolveKomponenContext): PriceResolverIndex {
  const bookByKode = new Map<string, PriceBookEntry[]>();
  for (const entry of ctx.priceBook ?? []) {
    if (!lokasiCocok(entry.lokasi, ctx.location)) continue;
    let list = bookByKode.get(entry.kode);
    if (!list) {
      list = [];
      bookByKode.set(entry.kode, list);
    }
    list.push(entry);
  }
  for (const list of bookByKode.values()) {
    if (list.length > 1) list.sort((a, b) => (b.versi - a.versi) || b.updatedAt.localeCompare(a.updatedAt));
  }

  const sshByKode = new Map<string, PriceReference[]>();
  const natByKode = new Map<string, PriceReference[]>();
  for (const r of ctx.references ?? []) {
    if (r.status !== "terbit") continue;
    const isNat = /^nasional$/i.test(r.lokasi.trim());
    if (isNat) {
      let list = natByKode.get(r.komponenKode);
      if (!list) { list = []; natByKode.set(r.komponenKode, list); }
      list.push(r);
    } else if (lokasiCocok(r.lokasi, ctx.location)) {
      let list = sshByKode.get(r.komponenKode);
      if (!list) { list = []; sshByKode.set(r.komponenKode, list); }
      list.push(r);
    }
  }
  for (const list of sshByKode.values()) {
    if (list.length > 1) list.sort((a, b) => b.tanggalBerlaku.localeCompare(a.tanggalBerlaku));
  }
  for (const list of natByKode.values()) {
    if (list.length > 1) list.sort((a, b) => b.tanggalBerlaku.localeCompare(a.tanggalBerlaku));
  }

  return {
    bookByKode,
    sshByKode,
    natByKode,
    ikkRow: findRegionIkk(ctx.regionIkk, ctx.location),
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
export function resolveKomponen(
  k: Komponen,
  ctx: ResolveKomponenContext,
  index?: PriceResolverIndex,
): ResolvedKomponen {
  const norm = k.sumberJenis && k.lokasi ? (k as Komponen & { sumberJenis: SumberJenis; lokasi: string }) : normalizeKomponen(k);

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
  const bookBest = index
    ? index.bookByKode.get(norm.kode)?.find((entry) => unitsMatch(entry.satuan, norm.satuan))
    : (ctx.priceBook ?? [])
        .filter(
          (entry) =>
            entry.kode === norm.kode &&
            lokasiCocok(entry.lokasi, ctx.location) &&
            unitsMatch(entry.satuan, norm.satuan),
        )
        .sort((a, b) => (b.versi - a.versi) || b.updatedAt.localeCompare(a.updatedAt))[0];
  if (bookBest) {
    return {
      ...norm,
      harga: Math.round(bookBest.harga),
      tanggalBerlaku: bookBest.updatedAt.slice(0, 10),
      sumberJenis: "input_pengguna",
      lokasi: bookBest.lokasi,
      wilayah: bookBest.lokasi,
      indeksTermasuk: true,
      sumber: bookBest.catatan ? `Harga Saya · ${bookBest.catatan}` : "Harga Saya (buku harga pengguna)",
    };
  }

  // 4. SSH daerah terbit (lokasi cocok, bukan nasional)
  const sshRef = index
    ? index.sshByKode.get(norm.kode)?.find((r) => unitsMatch(r.satuan, norm.satuan))
    : (ctx.references ?? [])
        .filter(
          (r) =>
            r.status === "terbit" &&
            r.komponenKode === norm.kode &&
            unitsMatch(r.satuan, norm.satuan) &&
            !/^nasional$/i.test(r.lokasi.trim()) &&
            lokasiCocok(r.lokasi, ctx.location),
        )
        .sort((a, b) => b.tanggalBerlaku.localeCompare(a.tanggalBerlaku))[0];
  if (sshRef) {
    const baseSumber = `SSH ${sshRef.lokasi} (${sshRef.periode}${sshRef.halaman ? `, hlm. ${sshRef.halaman}` : ""})`;
    const adj = maybeApplyEskalasi(
      Math.round(sshRef.harga),
      norm.jenis,
      sshRef.tanggalBerlaku,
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
      lokasi: sshRef.lokasi,
      wilayah: sshRef.lokasi,
      indeksTermasuk: true,
      sumber: adj.sumber,
    };
  }

  // 5. Referensi nasional terbit × IKK(location) / 100 bila IKK BPS nyata tersedia
  const ikkRow = index ? index.ikkRow : findRegionIkk(ctx.regionIkk, ctx.location);
  const natRef = ikkRow
    ? index
      ? index.natByKode.get(norm.kode)?.find((r) => unitsMatch(r.satuan, norm.satuan))
      : (ctx.references ?? [])
          .filter(
            (r) =>
              r.status === "terbit" &&
              r.komponenKode === norm.kode &&
              unitsMatch(r.satuan, norm.satuan) &&
              /^nasional$/i.test(r.lokasi.trim()),
          )
          .sort((a, b) => b.tanggalBerlaku.localeCompare(a.tanggalBerlaku))[0]
    : undefined;
  if (natRef && ikkRow) {
    const scaled = Math.round(natRef.harga * (ikkRow.ikk / 100));
    const baseSumber = `Ref nasional ${Math.round(natRef.harga).toLocaleString("id-ID")} × IKK ${ikkRow.nama} (${ikkRow.ikk}/100)`;
    const adj = maybeApplyEskalasi(
      scaled,
      norm.jenis,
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

