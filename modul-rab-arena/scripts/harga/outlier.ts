#!/usr/bin/env node
/**
 * Deteksi outlier harga antardaerah (< 0,5x atau > 2x median komponen) pada periode 2026-Q4.
 * Catatan: Pemeriksaan perubahan ±25% dibanding periode lalu bernilai N/A pada periode pertama riset.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PriceReference } from "../../src/data/types";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../..");
const OUT_DIR = path.join(REPO_ROOT, "data/harga/2026-Q4");

function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export function detectOutliers() {
  const files = fs
    .readdirSync(OUT_DIR)
    .filter((f) => f.startsWith("referensi-") && f.endsWith(".json") && f !== "referensi-nasional.json" && f !== "referensi-draft.json");

  const regional: PriceReference[] = [];
  for (const f of files) {
    regional.push(...(JSON.parse(fs.readFileSync(path.join(OUT_DIR, f), "utf8")) as PriceReference[]));
  }

  const byKode = new Map<string, PriceReference[]>();
  for (const r of regional) {
    const list = byKode.get(r.komponenKode) ?? [];
    list.push(r);
    byKode.set(r.komponenKode, list);
  }

  const flagged: Array<{
    komponenKode: string;
    lokasi: string;
    harga: number;
    median: number;
    rasio: number;
    satuan: string;
    alasan: string;
  }> = [];

  for (const [kode, rows] of byKode.entries()) {
    if (rows.length < 2) continue;
    const med = median(rows.map((r) => r.harga));
    if (med <= 0) continue;
    for (const r of rows) {
      const rasio = Math.round((r.harga / med) * 100) / 100;
      if (rasio < 0.5 || rasio > 2) {
        flagged.push({
          komponenKode: kode,
          lokasi: r.lokasi,
          harga: r.harga,
          median: med,
          rasio,
          satuan: r.satuan,
          alasan: rasio < 0.5 ? `Di bawah 0,5× median (${rasio}×)` : `Di atas 2× median (${rasio}×)`,
        });
      }
    }
  }

  const doc = {
    periode: "2026-Q4",
    perbandinganPeriodeLalu: "N/A (periode riset pertama)",
    ambangAntardaerah: "rasio < 0.5 atau > 2.0 terhadap median",
    totalDiperiksa: regional.length,
    jumlahOutlier: flagged.length,
    outliers: flagged,
  };
  fs.writeFileSync(path.join(OUT_DIR, "outlier.json"), JSON.stringify(doc, null, 2) + "\n", "utf8");
  return doc;
}

if (process.argv[1] && process.argv[1].endsWith("outlier.ts")) {
  const res = detectOutliers();
  console.log(JSON.stringify({ totalDiperiksa: res.totalDiperiksa, jumlahOutlier: res.jumlahOutlier, outliers: res.outliers }, null, 2));
}

