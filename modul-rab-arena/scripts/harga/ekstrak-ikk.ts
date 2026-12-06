#!/usr/bin/env node
/**
 * Ekstrak Indeks Kemahalan Konstruksi (IKK) resmi BPS edisi 2025
 * (Katalog 7102025 · No. Publikasi 06200.25020 · Rilis 1 Oktober 2025)
 * dari PDF sumber ke `data/harga/ikk/ikk-2025.json`.
 *
 * Mode:
 *   npx tsx modul-rab-arena/scripts/harga/ekstrak-ikk.ts           # ekstrak dari PDF
 *   npx tsx modul-rab-arena/scripts/harga/ekstrak-ikk.ts --check   # validasi ikk-2025.json
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { RegionIndexEntry } from "../../src/data/types";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../..");
const OUT_PATH = path.join(REPO_ROOT, "data/harga/ikk/ikk-2025.json");
const META_PATH = path.join(REPO_ROOT, "data/harga/ikk/ikk-2025.meta.json");
const PDFJS_PATH = path.join(REPO_ROOT, "apps/web/node_modules/pdfjs-dist/legacy/build/pdf.mjs");

const EXPECTED_SHA256 = "db0c63f263869a84c7d9a649082d366f88ccb042c82151e9766b17d4d649ec04";

function resolvePdfPath(): string {
  const arg = process.argv.find((a) => a.startsWith("--pdf="))?.slice(6);
  const candidates = [
    arg,
    process.env.BPS_IKK_PDF_PATH,
    path.join(REPO_ROOT, "data/harga/ikk/BPS0000-indeks_kemahalan_konstruksi_provinsi_dan_kabupatenkota_2025.pdf"),
    path.join(os.homedir(), "Downloads/BPS0000-indeks_kemahalan_konstruksi_provinsi_dan_kabupatenkota_2025.pdf"),
  ].filter(Boolean) as string[];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error(`PDF BPS IKK 2025 tidak ditemukan di salah satu lokasi: ${candidates.join(", ")}`);
}

function validateEntries(entries: RegionIndexEntry[]): { provinces: number; regencies: number } {
  const seen = new Set<string>();
  let provinces = 0;
  let regencies = 0;
  for (const row of entries) {
    if (!row.kodeWilayah || seen.has(row.kodeWilayah)) {
      throw new Error(`Kode wilayah duplikat atau kosong: ${row.kodeWilayah}`);
    }
    seen.add(row.kodeWilayah);
    if (!Number.isFinite(row.ikk) || row.ikk < 70 || row.ikk > 450) {
      throw new Error(`Nilai IKK di luar rentang wajar (${row.ikk}) pada ${row.kodeWilayah} ${row.nama}`);
    }
    if (/^\d{2}$/.test(row.kodeWilayah)) provinces++;
    else if (/^\d{4}$/.test(row.kodeWilayah)) regencies++;
    else throw new Error(`Format kode BPS tidak valid: ${row.kodeWilayah}`);
  }
  if (provinces !== 38) {
    throw new Error(`Jumlah provinsi BPS IKK 2025 harus 38, tercatat ${provinces}`);
  }
  if (regencies !== 514) {
    throw new Error(`Jumlah kab/kota BPS IKK 2025 harus 514, tercatat ${regencies}`);
  }
  return { provinces, regencies };
}

async function extractFromPdf(pdfPath: string) {
  const bytes = fs.readFileSync(pdfPath);
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  const pdfjs = await import(pathToFileURL(PDFJS_PATH).href);
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    verbosity: 0,
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise;

  const provMap = new Map<string, RegionIndexEntry>();
  const kabMap = new Map<string, RegionIndexEntry>();

  for (let p = 58; p <= Math.min(doc.numPages, 145); p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const rows: { y: number; parts: { x: number; str: string }[] }[] = [];
    for (const it of (tc.items ?? []) as { str?: string; transform?: number[] }[]) {
      const s = it.str?.trim();
      if (!s) continue;
      const x = Number(it.transform?.[4] ?? 0);
      const y = Number(it.transform?.[5] ?? 0);
      let bucket = rows.find((r) => Math.abs(r.y - y) <= 2.8);
      if (!bucket) {
        bucket = { y, parts: [] };
        rows.push(bucket);
      }
      bucket.parts.push({ x, str: s });
    }
    rows.sort((a, b) => b.y - a.y);
    const lines = rows.map((r) =>
      r.parts
        .sort((a, b) => a.x - b.x)
        .map((z) => z.str)
        .join(" "),
    );
    const pageText = lines.join("\n");
    if (!/Tabel\s+\d+\s+Indeks Kemahalan Konstruksi|Lanjutan Tabel/i.test(pageText)) continue;

    for (const line of lines) {
      for (const m of line.matchAll(/\b(\d{2})\s+(Provinsi\s+[^0-9]+?)\s+(\d{2,3},\d{2})\b/g)) {
        const kode = m[1];
        const nama = m[2].trim();
        const ikk = Number(m[3].replace(",", "."));
        provMap.set(kode, {
          kodeWilayah: kode,
          nama,
          provinsi: nama,
          ikk,
          tahun: 2025,
          sourceId: "bps-ikk-2025",
        });
      }
      for (const m of line.matchAll(/\b(\d{4})\s+(Kabupaten\s+[^0-9]+|Kota\s+[^0-9]+?)\s+(\d{2,3},\d{2})\b/g)) {
        const kode = m[1];
        const nama = m[2].trim();
        const ikk = Number(m[3].replace(",", "."));
        const provKode = kode.slice(0, 2);
        kabMap.set(kode, {
          kodeWilayah: kode,
          nama,
          provinsi: provMap.get(provKode)?.nama ?? undefined,
          ikk,
          tahun: 2025,
          sourceId: "bps-ikk-2025",
        });
      }
    }
  }
  await doc.destroy();

  // Pastikan seluruh kab/kota punya nama provinsi dari Tabel 4
  const kabRows = [...kabMap.values()]
    .map((r) => ({ ...r, provinsi: r.provinsi ?? provMap.get(r.kodeWilayah.slice(0, 2))?.nama }))
    .sort((a, b) => a.kodeWilayah.localeCompare(b.kodeWilayah));
  const provRows = [...provMap.values()].sort((a, b) => a.kodeWilayah.localeCompare(b.kodeWilayah));

  const combined: RegionIndexEntry[] = [...kabRows, ...provRows];
  const stats = validateEntries(combined);

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(combined, null, 2) + "\n", "utf8");
  fs.writeFileSync(
    META_PATH,
    JSON.stringify(
      {
        publikasi: "Indeks Kemahalan Konstruksi Provinsi dan Kabupaten/Kota 2025",
        katalog: "7102025",
        nomorPublikasi: "06200.25020",
        tanggalRilis: "2025-10-01",
        urlResmi:
          "https://www.bps.go.id/id/publication/2025/10/01/935f3f46173c68d21b6c5126/indeks-kemahalan-konstruksi-provinsi-dan-kabupaten-kota-2025.html",
        pdfSha256: sha256,
        expectedSha256: EXPECTED_SHA256,
        sha256Match: sha256 === EXPECTED_SHA256,
        extractedAt: new Date().toISOString().slice(0, 10),
        provinces: stats.provinces,
        regencies: stats.regencies,
        totalEntries: combined.length,
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );
  return { ...stats, total: combined.length, sha256 };
}

async function main() {
  if (process.argv.includes("--check")) {
    const parsed = JSON.parse(fs.readFileSync(OUT_PATH, "utf8")) as RegionIndexEntry[];
    const stats = validateEntries(parsed);
    console.log(
      `IKK_CHECK_OK provinces=${stats.provinces} regencies=${stats.regencies} total=${parsed.length}`,
    );
    return;
  }
  const pdfPath = resolvePdfPath();
  const res = await extractFromPdf(pdfPath);
  console.log(
    `IKK_EXTRACTED_OK provinces=${res.provinces} regencies=${res.regencies} total=${res.total} sha256=${res.sha256}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
