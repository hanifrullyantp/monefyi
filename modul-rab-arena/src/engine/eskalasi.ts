import type { MaterialPriceIndexPoint } from "../data/types";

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
 * Mengembalikan `null` bila titik indeks periode asal atau periode tujuan tidak tersedia
 * (dalam hal ini harga tetap memakai tanggal asli agar ditandai basi oleh `isStale`).
 */
export function eskalasi(
  harga: number,
  tanggalHarga: string,
  now: Date,
  indeksSeri: MaterialPriceIndexPoint[],
): EskalasiResult | null {
  if (!Number.isFinite(harga) || harga < 0 || indeksSeri.length === 0) return null;
  const asalYm = toYearMonth(tanggalHarga);
  const nowYm = toYearMonth(now.toISOString());
  if (!asalYm || !nowYm) return null;

  const pAsal = indeksSeri.find((p) => toYearMonth(p.periode) === asalYm);
  let pNow = indeksSeri.find((p) => toYearMonth(p.periode) === nowYm);
  if (!pNow) {
    // Bila bulan berjalan belum rilis BPS, gunakan titik resmi terakhir <= nowYm
    const prior = indeksSeri
      .map((p) => ({ point: p, ym: toYearMonth(p.periode) }))
      .filter((x): x is { point: MaterialPriceIndexPoint; ym: string } => Boolean(x.ym && x.ym <= nowYm))
      .sort((a, b) => a.ym.localeCompare(b.ym));
    const latest = prior.at(-1);
    if (latest) {
      const [yN, mN] = nowYm.split("-").map(Number);
      const [yL, mL] = latest.ym.split("-").map(Number);
      const monthGap = (yN - yL) * 12 + (mN - mL);
      if (monthGap >= 0 && monthGap <= 2) {
        pNow = latest.point;
      }
    }
  }
  if (!pAsal || !pNow || pAsal.indeks <= 0 || pNow.indeks <= 0) return null;

  const actualNowYm = toYearMonth(pNow.periode) ?? nowYm;
  const factor = pNow.indeks / pAsal.indeks;
  return {
    harga: Math.round(harga * factor),
    factor,
    formula: `${harga} × (${pNow.indeks}/${pAsal.indeks}) [${asalYm}→${actualNowYm}]`,
    periodeAsal: asalYm,
    periodeTujuan: actualNowYm,
  };
}

