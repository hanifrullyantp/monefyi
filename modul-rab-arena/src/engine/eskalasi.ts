import type { KomponenJenis, MaterialPriceIndexPoint } from "../data/types";

/**
 * Tanggal acuan harga seragam resmi (YYYY-MM) untuk eskalasi IHPB BPS bahan bangunan.
 * Merujuk titik rilis terbaru pada `data/harga/indeks-bahan.json` (BPS IHPB 2023=100, Nov 2026 = 113,49).
 */
export const UNIFIED_PRICE_REF_DATE = "2026-11";

/**
 * BPS IHPB Bangunan Tempat Tinggal hanya mengukur indeks harga perdagangan besar bahan bangunan;
 * komponen upah (`tenaga`) dan sewa `alat` tidak boleh dieskalasi memakai indeks material.
 */
export const IHPB_APPLICABLE_JENIS: ReadonlySet<KomponenJenis> = new Set<KomponenJenis>(["bahan"]);

export function isIhpbEligibleJenis(jenis: KomponenJenis): boolean {
  return IHPB_APPLICABLE_JENIS.has(jenis);
}

export interface EskalasiOptions {
  jenis?: KomponenJenis;
  targetPeriode?: string;
}

export interface EskalasiResult {
  harga: number;
  factor: number;
  formula: string;
  periodeAsal: string;
  periodeTujuan: string;
}

function toYearMonth(isoDateOrMonth: string): string | null {
  const m = /^(\d{4})-(\d{2})/.exec(isoDateOrMonth.trim());
  return m ? `${m[1]}-${m[2]}` : null;
}

/**
 * Eskalasi harga antar riset berbasis seri indeks harga bahan bangunan BPS.
 * Hanya berlaku untuk komponen `bahan` (bila `opts.jenis` diberikan dan bukan `bahan`, mengembalikan `null`).
 * Mengembalikan `null` bila titik indeks periode asal atau periode tujuan tidak tersedia
 * (dalam hal ini harga tetap memakai tanggal asli agar ditandai basi oleh `isStale`).
 */
export function eskalasi(
  harga: number,
  tanggalHarga: string,
  now: Date | string,
  indeksSeri: MaterialPriceIndexPoint[],
  opts?: EskalasiOptions,
): EskalasiResult | null {
  if (opts?.jenis && !isIhpbEligibleJenis(opts.jenis)) return null;
  if (!Number.isFinite(harga) || harga < 0 || indeksSeri.length === 0) return null;
  const asalYm = toYearMonth(tanggalHarga);
  const nowStr = typeof now === "string" ? now : now.toISOString();
  const targetYm = opts?.targetPeriode ? toYearMonth(opts.targetPeriode) : toYearMonth(nowStr);
  if (!asalYm || !targetYm) return null;

  const pAsal = indeksSeri.find((p) => toYearMonth(p.periode) === asalYm);
  let pNow = indeksSeri.find((p) => toYearMonth(p.periode) === targetYm);
  if (!pNow && !opts?.targetPeriode) {
    // Bila bulan berjalan belum rilis BPS, gunakan titik resmi terakhir <= targetYm
    const prior = indeksSeri
      .map((p) => ({ point: p, ym: toYearMonth(p.periode) }))
      .filter((x): x is { point: MaterialPriceIndexPoint; ym: string } => Boolean(x.ym && x.ym <= targetYm))
      .sort((a, b) => a.ym.localeCompare(b.ym));
    const latest = prior.at(-1);
    if (latest) {
      const [yN, mN] = targetYm.split("-").map(Number);
      const [yL, mL] = latest.ym.split("-").map(Number);
      const monthGap = (yN - yL) * 12 + (mN - mL);
      if (monthGap >= 0 && monthGap <= 2) {
        pNow = latest.point;
      }
    }
  }
  if (!pAsal || !pNow || pAsal.indeks <= 0 || pNow.indeks <= 0) return null;

  const actualNowYm = toYearMonth(pNow.periode) ?? targetYm;
  const factor = pNow.indeks / pAsal.indeks;
  return {
    harga: Math.round(harga * factor),
    factor,
    formula: `${harga} × (${pNow.indeks}/${pAsal.indeks}) [${asalYm}→${actualNowYm}]`,
    periodeAsal: asalYm,
    periodeTujuan: actualNowYm,
  };
}

