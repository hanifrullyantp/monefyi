#!/usr/bin/env node
/**
 * Ekstrak teks PDF per halaman memakai pdfjs-dist (legacy Node build).
 * Pemakaian: node modul-rab-arena/scripts/harga/pdf-teks.mjs <input.pdf> <out.json>
 * Menghasilkan array [{ halaman: number, teks: string }].
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
const PDFJS_PATH = path.join(REPO_ROOT, "apps/web/node_modules/pdfjs-dist/legacy/build/pdf.mjs");

function groupItemsIntoLines(items) {
  const rows = [];
  for (const it of items) {
    if (!it || typeof it.str !== "string" || !it.str.trim()) continue;
    const x = Array.isArray(it.transform) ? Number(it.transform[4] ?? 0) : 0;
    const y = Array.isArray(it.transform) ? Number(it.transform[5] ?? 0) : 0;
    const bucket = rows.find((r) => Math.abs(r.y - y) <= 2.5);
    if (bucket) {
      bucket.parts.push({ x, str: it.str });
    } else {
      rows.push({ y, parts: [{ x, str: it.str }] });
    }
  }
  rows.sort((a, b) => b.y - a.y);
  return rows
    .map((r) =>
      r.parts
        .sort((a, b) => a.x - b.x)
        .map((p) => p.str.trim())
        .filter(Boolean)
        .join(" "),
    )
    .filter(Boolean)
    .join("\n");
}

async function main() {
  const [pdfArg, outArg] = process.argv.slice(2);
  if (!pdfArg || !outArg) {
    console.error("Usage: node pdf-teks.mjs <input.pdf> <out.json>");
    process.exit(1);
  }
  const pdfPath = path.resolve(process.cwd(), pdfArg);
  const outPath = path.resolve(process.cwd(), outArg);
  const data = new Uint8Array(fs.readFileSync(pdfPath));

  const pdfjs = await import(pathToFileURL(PDFJS_PATH).href);
  const doc = await pdfjs.getDocument({
    data,
    verbosity: 0,
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise;

  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const teks = groupItemsIntoLines(content.items ?? []);
    pages.push({ halaman: p, teks });
  }
  await doc.destroy();

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(pages, null, 2) + "\n", "utf8");
  console.log(`Extracted ${pages.length} pages -> ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

