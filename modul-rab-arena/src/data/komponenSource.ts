import type { Analisis, AnalisisJenis, AuditKomponen, Komponen, SumberJenis } from "./types";

export const SOURCED_SUMBER_JENIS: ReadonlySet<SumberJenis> = new Set<SumberJenis>([
  "riset_resmi",
  "ssh_daerah",
  "input_pengguna",
  "kalibrasi",
]);

/**
 * Klasifikasikan jenis sumber komponen secara deterministik dari metadata yang ada.
 */
export function inferSumberJenis(k: Pick<Komponen, "sumber" | "sumberJenis">): SumberJenis {
  if (k.sumberJenis) return k.sumberJenis;
  const s = (k.sumber || "").toLowerCase();
  if (/contoh/.test(s)) return "contoh";
  if (/asumsi|belum diverifikasi/.test(s)) return "asumsi";
  if (/ssh|hspk|shs|kepwal|pergub|perwali|pemda/.test(s)) return "ssh_daerah";
  if (/kalibrasi|realisasi/.test(s)) return "kalibrasi";
  if (/eskalasi|indeks bps/.test(s)) return "eskalasi";
  if (/riset|survei|bps|inaproc|e-katalog|lkpp|toko/.test(s)) return "riset_resmi";
  return "asumsi";
}

/**
 * Normalisasi lokasi komponen agar tidak pernah kosong ("Indonesia" dipetakan ke "nasional").
 */
export function inferLokasi(k: Pick<Komponen, "lokasi" | "wilayah">): string {
  const raw = (k.lokasi ?? k.wilayah ?? "").trim();
  if (!raw || /^indonesia$/i.test(raw)) return "nasional";
  return raw;
}

/**
 * Pastikan setiap komponen selalu memiliki `sumberJenis` dan `lokasi` terstruktur.
 */
export function normalizeKomponen<T extends Komponen>(
  k: T,
): T & { sumberJenis: SumberJenis; lokasi: string } {
  return {
    ...k,
    sumberJenis: inferSumberJenis(k),
    lokasi: inferLokasi(k),
  };
}

function normalizeCityName(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/^kabupaten\s+/i, "kab. ")
    .replace(/^kota\s+/i, "")
    .replace(/\s+/g, " ");
}

/**
 * Apakah lokasi sumber komponen cocok dengan lokasi proyek?
 * Lokasi "nasional" / "Indonesia" / kosong selalu mengembalikan `false`.
 * Awalan "Kota " dilucuti, sedangkan "Kab. " / "Kabupaten " dipertahankan sebagai "kab. "
 * sehingga sumber kabupaten hanya cocok dengan lokasi proyek kabupaten tersebut (mis. "Kab. Bandung" != "Bandung").
 */
export function lokasiCocok(lokasiSumber: string | undefined, lokasiProyek: string | undefined): boolean {
  const src = normalizeCityName(lokasiSumber ?? "");
  const dst = normalizeCityName(lokasiProyek ?? "");
  if (!src || src === "nasional" || src === "indonesia") return false;
  if (!dst) return false;
  return src === dst;
}

export function isSourcedJenis(jenis: SumberJenis): boolean {
  return SOURCED_SUMBER_JENIS.has(jenis);
}

/**
 * Cek kesegaran tanggal harga tanpa melonggarkan ambang `staleMonths`.
 */
export function isHargaSegar(tanggal: string, staleMonths: number, now: Date = new Date()): boolean {
  const t = new Date(tanggal).getTime();
  if (!Number.isFinite(t)) return false;
  return now.getTime() - t <= staleMonths * 30.44 * 24 * 3600 * 1000;
}

/**
 * Harga dasar dianggap bersumber jujur bila:
 * 1) `sumberJenis` termasuk `riset_resmi | ssh_daerah | input_pengguna | kalibrasi`
 * 2) masih segar (tidak melewati `staleMonths`)
 * 3) untuk `riset_resmi` / `ssh_daerah`, lokasi cocok dengan `lokasiProyek` (`input_pengguna` & `kalibrasi` milik proyek/user tetap berlaku)
 */
export function hargaBersumber(
  k: Pick<Komponen | AuditKomponen, "sumber" | "sumberJenis" | "lokasi" | "tanggalBerlaku"> & { wilayah?: string },
  lokasiProyek: string,
  now: Date = new Date(),
  staleMonths = 6,
): boolean {
  const jenis = inferSumberJenis(k);
  if (!isSourcedJenis(jenis)) return false;
  if (!isHargaSegar(k.tanggalBerlaku, staleMonths, now)) return false;
  if (jenis === "input_pengguna" || jenis === "kalibrasi") return true;
  const lok = k.lokasi ?? k.wilayah ?? "";
  return lokasiCocok(lok, lokasiProyek);
}

export function jenisAnalisisOf(a: Pick<Analisis, "id" | "jenisAnalisis">): AnalisisJenis {
  if (a.jenisAnalisis) return a.jenisAnalisis;
  if (a.id.startsWith("A.")) return "komposit";
  return "se47";
}

