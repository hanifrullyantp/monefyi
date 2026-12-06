import ikk2025Raw from "../../../data/harga/ikk/ikk-2025.json";
import ihpbRaw from "../../../data/harga/indeks-bahan.json";
import refs2026Q4Raw from "../../../data/harga/2026-Q4/referensi-draft.json";
import type { MaterialPriceIndexPoint, PriceReference, RegionIndexEntry } from "./types";

/**
 * Tabel resmi Indeks Kemahalan Konstruksi (IKK) BPS 2025 (38 provinsi + 514 kab/kota).
 */
export const DEFAULT_REGION_IKK: RegionIndexEntry[] = ikk2025Raw as RegionIndexEntry[];

/**
 * Seri resmi Indeks Harga Perdagangan Besar (IHPB) Bangunan Tempat Tinggal BPS (basis 2023=100).
 */
export const DEFAULT_MATERIAL_INDICES: MaterialPriceIndexPoint[] = ihpbRaw as MaterialPriceIndexPoint[];

/**
 * Referensi harga non-outlier 2026-Q4 (8 daerah SSH Pemda + nasional ternormalisasi IKK BPS 2025)
 * berstatus `terbit` sebagai basis offline/fallback saat Supabase belum tersambung.
 */
export const DEFAULT_PUBLISHED_REFERENCES: PriceReference[] = (refs2026Q4Raw as PriceReference[])
  .filter((r) => !r.outlier)
  .map((r) => ({ ...r, status: "terbit" as const }));
