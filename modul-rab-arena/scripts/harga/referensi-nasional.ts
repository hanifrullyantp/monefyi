#!/usr/bin/env node
/**
 * Hitung harga referensi nasional sebagai median dari referensi daerah 2026-Q4.
 * Bila tabel IKK BPS resmi tersedia di `data/harga/ikk/ikk-2025.json`, setiap harga daerah
 * dinormalisasi ke basis IKK=100 (`harga / IKK * 100`) terlebih dahulu.
 * Bila IKK belum tersedia, dihitung median polos dan diberi label eksplisit "tanpa normalisasi IKK".
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lokasiCocok } from "../../src/data/komponenSource";
import type { PriceReference, RegionIndexEntry } from "../../src/data/types";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../..");
const OUT_DIR = path.join(REPO_ROOT, "data/harga/2026-Q4");
const IKK_PATH = path.join(REPO_ROOT, "data/harga/ikk/ikk-2025.json");

function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export function buildNationalReferences(): {
  metode: string;
  count: number;
  items: PriceReference[];
} {
  const files = fs
    .readdirSync(OUT_DIR)
    .filter((f) => f.startsWith("referensi-") && f.endsWith(".json") && f !== "referensi-nasional.json" && f !== "referensi-draft.json");

  const regional: PriceReference[] = [];
  for (const f of files) {
    const arr = JSON.parse(fs.readFileSync(path.join(OUT_DIR, f), "utf8")) as PriceReference[];
    // Lewati entri berbendera outlier agar median nasional tidak tercemar
    regional.push(...arr.filter((r) => r.outlier !== true));
  }

  let ikkRows: RegionIndexEntry[] = [];
  if (fs.existsSync(IKK_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(IKK_PATH, "utf8")) as unknown;
      if (Array.isArray(parsed)) ikkRows = parsed as RegionIndexEntry[];
    } catch {
      ikkRows = [];
    }
  }

  const useIkk = ikkRows.length > 0;
  const metode = useIkk
    ? "median SSH daerah non-outlier dinormalisasi IKK BPS 2025 (harga / IKK × 100)"
    : "median SSH daerah non-outlier (tanpa normalisasi IKK — data IKK BPS BELUM tersedia)";

  const byKode = new Map<string, PriceReference[]>();
  for (const r of regional) {
    const list = byKode.get(r.komponenKode) ?? [];
    list.push(r);
    byKode.set(r.komponenKode, list);
  }

  const out: PriceReference[] = [];
  for (const [kode, rows] of [...byKode.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const normalizedPrices: number[] = [];
    for (const r of rows) {
      if (useIkk) {
        const ikk = ikkRows.find((x) => x.ikk > 0 && lokasiCocok(x.nama, r.lokasi));
        if (ikk) normalizedPrices.push(Math.round((r.harga / ikk.ikk) * 100));
      } else {
        normalizedPrices.push(r.harga);
      }
    }
    // Minimal 2 daerah agar anomali kota tunggal tidak menjadi rujukan nasional Indonesia
    if (normalizedPrices.length < 2) continue;
    const med = median(normalizedPrices);
    const sortedDates = rows.map((x) => x.tanggalBerlaku).sort();
    const medDate = sortedDates[Math.floor(sortedDates.length / 2)] ?? "2025-01-01";
    out.push({
      id: `nasional-${kode}`,
      komponenKode: kode,
      lokasi: "nasional",
      harga: med,
      satuan: rows[0].satuan,
      sourceId: useIkk ? "median-ssh-ikk-2025" : "median-ssh-tanpa-ikk",
      halaman: null,
      uraianAsli: `${metode} (n=${normalizedPrices.length} daerah: ${rows.map((x) => x.lokasi).join(", ")})`,
      tanggalBerlaku: medDate,
      status: "draft",
      periode: "2026-Q4",
    });
  }

  const payload = {
    periode: "2026-Q4",
    metode,
    ikkTersedia: useIkk,
    generatedAt: new Date().toISOString().slice(0, 10),
    count: out.length,
    items: out,
  };
  fs.writeFileSync(path.join(OUT_DIR, "referensi-nasional.json"), JSON.stringify(payload, null, 2) + "\n", "utf8");
  return { metode, count: out.length, items: out };
}

if (process.argv[1] && process.argv[1].endsWith("referensi-nasional.ts")) {
  const res = buildNationalReferences();
  console.log(JSON.stringify({ metode: res.metode, count: res.count }, null, 2));
}
