// scripts/ingest/validate.mjs
// Validator staging AHSP Lampiran VI (mendukung tenaga, bahan, & alat).
// Output: data/staging/se-47-2026/validasi-lampiran-vi.json
// Jalankan: node scripts/ingest/validate.mjs   (dari root repo/worktree)

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const IN = path.join(ROOT, "data/staging/se-47-2026/analisis-lampiran-vi.json");
const OUT = path.join(ROOT, "data/staging/se-47-2026/validasi-lampiran-vi.json");

const SATUAN_KNOWN = new Set([
  "OH", "OJ", "sak", "zak", "m²", "m3", "m³", "m", "m'", "kg", "liter", "buah",
  "set", "titik", "unit", "hari", "jam", "paket", "ls", "lembar", "batang",
  "pasang", "roll", "dus", "tube", "kaleng", "botol", "ribu", "gram", "bulan",
  "daun", "lot", "keping", "batu",
]);
const KOEF_MAX = 50000;

function satuanOk(s) {
  if (!s) return false;
  return SATUAN_KNOWN.has(String(s).trim());
}

function main() {
  const d = JSON.parse(fs.readFileSync(IN, "utf8"));
  const rows = d.baris;

  const master = new Map();
  for (const r of rows) {
    for (const c of r.komponen) {
      const key = c.kode || `${c.jenis}:${(c.uraian || "").toLowerCase()}`;
      if (!master.has(key)) master.set(key, { jenis: c.jenis, satuan: c.satuan });
    }
  }

  const accepted = [];
  const rejected = [];
  const needsReview = [];
  const jenisCounts = { tenaga: 0, bahan: 0, alat: 0 };

  const kodeFreq = new Map();
  for (const r of rows) kodeFreq.set(r.kodePekerjaan, (kodeFreq.get(r.kodePekerjaan) || 0) + 1);

  for (const r of rows) {
    const reasons = [];
    if (kodeFreq.get(r.kodePekerjaan) > 1) reasons.push("kode ganda: " + r.kodePekerjaan);

    if (r.needs_review) {
      needsReview.push({ ...r, kategori: "needs_review", alasan: r.alasanNeedsReview });
      continue;
    }

    if (!r.kodePekerjaan || !r.uraianPekerjaan) reasons.push("kode/uraian pekerjaan kosong");
    if (!satuanOk(r.satuanPekerjaan)) reasons.push("satuan pekerjaan tidak dikenal: " + r.satuanPekerjaan);
    if (!r.komponen || r.komponen.length === 0) reasons.push("tidak ada komponen");

    let hasTenaga = false;
    for (const c of r.komponen) {
      const key = c.kode || `${c.jenis}:${(c.uraian || "").toLowerCase()}`;
      if (!master.has(key)) reasons.push("komponen tanpa master: " + key);
      if (!(c.koefisien > 0)) reasons.push("koefisien <= 0: " + key);
      else if (c.koefisien > KOEF_MAX) reasons.push("koefisien tidak wajar: " + key + "=" + c.koefisien);
      if (!satuanOk(c.satuan)) reasons.push("satuan komponen tidak dikenal: " + key + "=" + c.satuan);
      if (c.jenis === "tenaga") hasTenaga = true;
      jenisCounts[c.jenis] = (jenisCounts[c.jenis] || 0) + 1;
    }
    if (!hasTenaga) reasons.push("analisis tanpa tenaga");

    const record = { ...r, kategori: reasons.length ? "ditolak" : "diterima", alasan: reasons };
    if (reasons.length) rejected.push(record);
    else accepted.push(record);
  }

  const sampleSize = Math.ceil(accepted.length * 0.1);
  const sample = accepted.slice(0, sampleSize);

  const report = {
    generatedAt: "2026-12-02",
    sumber: d.sumber,
    tahun: d.tahun,
    totalDibaca: rows.length,
    diterima: accepted.length,
    ditolak: rejected.length,
    needsReviewCount: needsReview.length,
    needsReview: needsReview.map((r) => ({ kode: r.kodePekerjaan, uraian: r.uraianPekerjaan, halaman: r.halaman, alasan: r.alasan })),
    ringkasanKomponen: jenisCounts,
    sampelManual: sample.length,
    masterKomponen: master.size,
    terima: accepted.map((r) => ({ kode: r.kodePekerjaan, uraian: r.uraianPekerjaan, satuan: r.satuanPekerjaan, halaman: r.halaman, nkomponen: r.komponen.length })),
    tolak: rejected.map((r) => ({ kode: r.kodePekerjaan, uraian: r.uraianPekerjaan, alasan: r.alasan })),
    sampel: sample.map((r) => ({ kode: r.kodePekerjaan, uraian: r.uraianPekerjaan, satuan: r.satuanPekerjaan, halaman: r.halaman })),
  };

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({
    totalDibaca: report.totalDibaca,
    diterima: report.diterima,
    ditolak: report.ditolak,
    needsReviewCount: report.needsReviewCount,
    ringkasanKomponen: report.ringkasanKomponen,
    sampelManual: report.sampelManual,
    masterKomponen: report.masterKomponen,
    output: OUT,
  }, null, 2));
}

try {
  main();
} catch (e) {
  console.error(e);
  process.exit(1);
}
