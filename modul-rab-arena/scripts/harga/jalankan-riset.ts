#!/usr/bin/env node
/**
 * Pipeline riset harga triwulanan (selalu menghasilkan status "draft", tidak pernah menerbitkan otomatis).
 * Urutan: ekstrak daerah -> deteksi outlier & tandai entri daerah -> hitung referensi nasional non-outlier -> bundel draft.
 * Pemakaian: cd modul-rab-arena && npx tsx scripts/harga/jalankan-riset.ts --draft-only
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { REGIONS, extractRegion } from "./ekstrak-ssh";
import { buildNationalReferences } from "./referensi-nasional";
import { detectOutliers } from "./outlier";
import type { Catalog, PriceReference } from "../../src/data/types";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../..");
const OUT_DIR = path.join(REPO_ROOT, "data/harga/2026-Q4");
const KATALOG_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");

function main() {
  const summaries = REGIONS.map((reg) => {
    const dumpPath = path.join(REPO_ROOT, "data/staging/harga/2026-Q4", reg.dumpFile);
    const outPath = path.join(OUT_DIR, `referensi-${reg.id}.json`);
    if (!fs.existsSync(dumpPath) && fs.existsSync(outPath)) {
      return { id: reg.id, reviewCount: 0 };
    }
    return extractRegion(reg);
  });
  const out = detectOutliers();

  // Peta outlier per (lokasi, komponenKode)
  const outlierMap = new Map<string, string>();
  for (const o of out.outliers) {
    outlierMap.set(`${o.lokasi}::${o.komponenKode}`, o.alasan);
  }

  const katalog = JSON.parse(fs.readFileSync(KATALOG_PATH, "utf8")) as Catalog;
  const analMap = new Map(katalog.analisis.map((a) => [a.id, a]));
  const usedAnalisis = new Set<string>();
  for (const w of katalog.workItems) {
    if (w.analisisId.includes("{finishing}")) {
      for (const f of ["standar", "menengah", "premium"]) usedAnalisis.add(w.analisisId.replace("{finishing}", f));
    } else usedAnalisis.add(w.analisisId);
  }
  const intiSet = new Set<string>();
  for (const aid of usedAnalisis) {
    for (const r of analMap.get(aid)?.komponen ?? []) intiSet.add(r.komponenId);
  }

  // Tandai outlier pada setiap referensi-<daerah>.json
  const regionalCleanCounts: Array<{ id: string; lokasi: string; totalClean: number; intiClean: number; outlierCount: number }> = [];
  const combined: PriceReference[] = [];
  for (const reg of REGIONS) {
    const p = path.join(OUT_DIR, `referensi-${reg.id}.json`);
    if (!fs.existsSync(p)) continue;
    const rows = JSON.parse(fs.readFileSync(p, "utf8")) as PriceReference[];
    let outlierCount = 0;
    const marked = rows.map((r) => {
      const reason = outlierMap.get(`${r.lokasi}::${r.komponenKode}`);
      if (reason) {
        outlierCount++;
        return { ...r, status: "draft" as const, outlier: true, catatanTinjau: reason };
      }
      const { outlier: _o, catatanTinjau: _c, ...clean } = r;
      void _o; void _c;
      return { ...clean, status: "draft" as const };
    });
    fs.writeFileSync(p, JSON.stringify(marked, null, 2) + "\n", "utf8");
    combined.push(...marked);

    const nonOutliers = marked.filter((r) => r.outlier !== true);
    regionalCleanCounts.push({
      id: reg.id,
      lokasi: reg.lokasi,
      totalClean: nonOutliers.length,
      intiClean: nonOutliers.filter((r) => intiSet.has(r.komponenKode)).length,
      outlierCount,
    });
  }

  // Hitung referensi nasional HANYA dari entri non-outlier
  const nat = buildNationalReferences();
  combined.push(...nat.items.map((r) => ({ ...r, status: "draft" as const })));

  fs.writeFileSync(path.join(OUT_DIR, "referensi-draft.json"), JSON.stringify(combined, null, 2) + "\n", "utf8");

  console.log("=== RINGKASAN RISET HARGA 2026-Q4 (NON-OUTLIER, DRAFT ONLY) ===");
  for (const c of regionalCleanCounts) {
    const pctA = Math.round((c.totalClean / katalog.komponen.length) * 1000) / 10;
    const pctB = Math.round((c.intiClean / intiSet.size) * 1000) / 10;
    const rawRev = summaries.find((s) => s.id === c.id)?.reviewCount ?? 0;
    console.log(
      `- ${c.lokasi}: (a) ${c.totalClean}/${katalog.komponen.length} (${pctA}%) | (b) inti ${c.intiClean}/${intiSet.size} (${pctB}%) | outlier=${c.outlierCount} | perlu_tinjau=${rawRev}`,
    );
  }
  console.log(`- Referensi nasional: ${nat.count} entri (${nat.metode})`);
  console.log(`- Outlier antardaerah: ${out.jumlahOutlier} dari ${out.totalDiperiksa} entri`);
  console.log(`- Bundel draft UI: ${combined.length} entri -> data/harga/2026-Q4/referensi-draft.json`);
}

main();
