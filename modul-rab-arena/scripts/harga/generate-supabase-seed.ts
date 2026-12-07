#!/usr/bin/env node
/**
 * Generator & validator SQL seed Supabase untuk data harga bersih Fase F2:
 *  - 10 sumber resmi dengan SHA-256 valid (BPS IKK 2025, 8 SSH Pemda 2026-Q4, Median Nasional IKK)
 *  - 552 entri BPS IKK 2025 (`data/harga/ikk/ikk-2025.json`)
 *  - 268 entri referensi harga `2026-Q4` (`data/harga/2026-Q4/referensi-draft.json`):
 *      253 non-outlier berstatus `'terbit'`, 15 outlier (`outlier: true`) tetap `'draft'`
 *
 * Pemakaian:
 *   ./modul-rab-arena/node_modules/.bin/tsx modul-rab-arena/scripts/harga/generate-supabase-seed.ts
 *   ./modul-rab-arena/node_modules/.bin/tsx modul-rab-arena/scripts/harga/generate-supabase-seed.ts --check
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PriceReference, RegionIndexEntry } from "../../src/data/types";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../..");

const IKK_PATH = path.join(REPO_ROOT, "data/harga/ikk/ikk-2025.json");
const IKK_META_PATH = path.join(REPO_ROOT, "data/harga/ikk/ikk-2025.meta.json");
const DRAFT_PATH = path.join(REPO_ROOT, "data/harga/2026-Q4/referensi-draft.json");
const NASIONAL_PATH = path.join(REPO_ROOT, "data/harga/2026-Q4/referensi-nasional.json");
const OUTLIER_PATH = path.join(REPO_ROOT, "data/harga/2026-Q4/outlier.json");
const SOURCES_MD_PATH = path.join(REPO_ROOT, "data/harga/2026-Q4/SOURCES.md");

const STANDALONE_SEED_PATH = path.join(REPO_ROOT, "scripts/supabase-seed-rab-prices.sql");
const MIGRATION_SEED_PATH = path.join(
  REPO_ROOT,
  "my-supabase-project/supabase/migrations/20261206220000_rab_price_seed_2026q4_ikk2025.sql",
);
const VERIFIER_SQL_PATH = path.join(REPO_ROOT, "scripts/verify-rab-supabase-seed.sql");
const LIVE_VERIFIED_JSON_PATH = path.join(REPO_ROOT, "docs/audit/rab-92/SEED-LIVE-VERIFIED.json");

interface IkkMeta {
  publikasi: string;
  katalog: string;
  tanggalRilis: string;
  urlResmi: string;
  pdfSha256: string;
  sha256Match?: boolean;
  provinces: number;
  regencies: number;
  totalEntries: number;
}

interface SourceSpec {
  sourceId: string;
  nama: string;
  jenis: "bps_ikk" | "ssh_daerah";
  url: string;
  tanggalTerbit: string;
  filePath: string;
  sha256: string;
  pdfFileName?: string;
}

// 7 entri pra-F2 yang dihapus pada pembersihan pemetaan F2 (CAKUPAN-SSH.md §4):
// bila seed lama sempat dijalankan di staging, arsipkan agar tidak tertinggal berstatus 'terbit'.
const DEPRECATED_PRE_F2_KEYS: ReadonlyArray<readonly [string, string]> = [
  ["B.PNL", "Kota Semarang"],
  ["B.CAT.EKS", "Kota Semarang"],
  ["B.PNL", "Kota Yogyakarta"],
  ["B.PNL", "Kota Depok"],
  ["B.PNL", "Kab. Bandung"],
  ["B.CAT", "Kota Banjarmasin"],
  ["B.PNL", "nasional"],
];

function sqlStr(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function parseSourcesMd(): Map<string, { url: string; sha256: string }> {
  const md = fs.readFileSync(SOURCES_MD_PATH, "utf8");
  const out = new Map<string, { url: string; sha256: string }>();
  for (const line of md.split("\n")) {
    if (!line.startsWith("|")) continue;
    const cols = line.split("|").map((c) => c.trim());
    if (cols.length < 11) continue;
    const url = cols[5];
    const fileCol = cols[6].replace(/`/g, "");
    const sha = cols[10].replace(/`/g, "");
    if (/^https?:\/\//.test(url) && /^[0-9a-f]{64}$/.test(sha) && fileCol.endsWith(".pdf")) {
      out.set(fileCol, { url, sha256: sha });
    }
  }
  return out;
}

function buildSourceSpecs(): SourceSpec[] {
  const ikkMeta = JSON.parse(fs.readFileSync(IKK_META_PATH, "utf8")) as IkkMeta;
  const sourcesMd = parseSourcesMd();
  const nasionalSha256 = sha256File(NASIONAL_PATH);

  const regionalDefs: Array<{
    sourceId: string;
    nama: string;
    tanggalTerbit: string;
    filePath: string;
    pdfFileName: string;
  }> = [
    {
      sourceId: "semarang-perwali-6-2025",
      nama: "Perwali Semarang No. 6 Tahun 2025",
      tanggalTerbit: "2025-01-01",
      filePath: "data/harga/2026-Q4/referensi-semarang.json",
      pdfFileName: "harga-semarang-perwali-6-2025.pdf",
    },
    {
      sourceId: "jogja-kepwal-270-2024",
      nama: "Kepwal Yogyakarta No. 270 Tahun 2024",
      tanggalTerbit: "2025-01-01",
      filePath: "data/harga/2026-Q4/referensi-yogyakarta.json",
      pdfFileName: "harga-jogja-ssh-2025.pdf",
    },
    {
      sourceId: "depok-perwali-25-2024",
      nama: "Perwali Depok No. 25 Tahun 2024",
      tanggalTerbit: "2025-01-01",
      filePath: "data/harga/2026-Q4/referensi-depok.json",
      pdfFileName: "harga-depok-shs-2025.pdf",
    },
    {
      sourceId: "kab-bandung-perbup-55-2025",
      nama: "Perbup Kab. Bandung No. 55 Tahun 2025",
      tanggalTerbit: "2026-01-01",
      filePath: "data/harga/2026-Q4/referensi-kab-bandung.json",
      pdfFileName: "harga-kab-bandung-shs-2026.pdf",
    },
    {
      sourceId: "cimahi-perwal-13-2024",
      nama: "Perwal Cimahi No. 13 Tahun 2024",
      tanggalTerbit: "2025-01-01",
      filePath: "data/harga/2026-Q4/referensi-cimahi.json",
      pdfFileName: "harga-cimahi-shs-2024.pdf",
    },
    {
      sourceId: "malang-perwali-14-2025",
      nama: "Perwali Malang No. 14 Tahun 2025",
      tanggalTerbit: "2025-01-01",
      filePath: "data/harga/2026-Q4/referensi-malang.json",
      pdfFileName: "harga-malang-shs-2025.pdf",
    },
    {
      sourceId: "pontianak-perwali-27-2025",
      nama: "Perwali Pontianak No. 27 Tahun 2025",
      tanggalTerbit: "2025-01-01",
      filePath: "data/harga/2026-Q4/referensi-pontianak.json",
      pdfFileName: "harga-pontianak-hsd-2025.pdf",
    },
    {
      sourceId: "banjarmasin-perwali-66-2024",
      nama: "Perwali Banjarmasin No. 66 Tahun 2024",
      tanggalTerbit: "2025-01-01",
      filePath: "data/harga/2026-Q4/referensi-banjarmasin.json",
      pdfFileName: "harga-banjarmasin-ssh-2025.pdf",
    },
  ];

  const specs: SourceSpec[] = [
    {
      sourceId: "bps-ikk-2025",
      nama: `BPS Indeks Kemahalan Konstruksi 2025 (Katalog ${ikkMeta.katalog})`,
      jenis: "bps_ikk",
      url: ikkMeta.urlResmi,
      tanggalTerbit: ikkMeta.tanggalRilis,
      filePath: "data/harga/ikk/ikk-2025.json",
      sha256: ikkMeta.pdfSha256,
    },
  ];

  for (const r of regionalDefs) {
    const mdEntry = sourcesMd.get(r.pdfFileName);
    if (!mdEntry) {
      throw new Error(`Entri SOURCES.md untuk ${r.pdfFileName} tidak ditemukan atau format tidak valid.`);
    }
    const localPdf = path.join(REPO_ROOT, "data/harga/2026-Q4", r.pdfFileName);
    if (fs.existsSync(localPdf)) {
      const actualSha = sha256File(localPdf);
      if (actualSha !== mdEntry.sha256) {
        throw new Error(`SHA-256 PDF ${r.pdfFileName} (${actualSha}) tidak cocok dengan SOURCES.md (${mdEntry.sha256}).`);
      }
    }
    specs.push({
      sourceId: r.sourceId,
      nama: r.nama,
      jenis: "ssh_daerah",
      url: mdEntry.url,
      tanggalTerbit: r.tanggalTerbit,
      filePath: r.filePath,
      sha256: mdEntry.sha256,
      pdfFileName: r.pdfFileName,
    });
  }

  specs.push({
    sourceId: "median-ssh-ikk-2025",
    nama: "Median SSH Non-Outlier Ternormalisasi IKK BPS 2025 (2026-Q4)",
    jenis: "ssh_daerah",
    url: ikkMeta.urlResmi,
    tanggalTerbit: "2025-01-01",
    filePath: "data/harga/2026-Q4/referensi-nasional.json",
    sha256: nasionalSha256,
  });

  for (const s of specs) {
    if (!/^[0-9a-f]{64}$/.test(s.sha256)) {
      throw new Error(`SHA-256 tidak valid untuk sumber ${s.sourceId}: ${s.sha256}`);
    }
    if (!/^https?:\/\//.test(s.url)) {
      throw new Error(`URL tidak valid untuk sumber ${s.sourceId}: ${s.url}`);
    }
  }

  return specs;
}

function buildSqlBody(sources: SourceSpec[], ikkRows: RegionIndexEntry[], refRows: PriceReference[]) {
  const sourceById = new Map(sources.map((s) => [s.sourceId, s]));
  const bpsSource = sourceById.get("bps-ikk-2025");
  if (!bpsSource) throw new Error("Sumber bps-ikk-2025 tidak ditemukan.");

  const lines: string[] = [];

  for (const s of sources) {
    lines.push(
      `INSERT INTO rab_price_source (nama, jenis, url, tanggal_terbit, file_path, sha256) VALUES (${sqlStr(s.nama)}, ${sqlStr(s.jenis)}, ${sqlStr(s.url)}, ${sqlStr(s.tanggalTerbit)}, ${sqlStr(s.filePath)}, ${sqlStr(s.sha256)}) ON CONFLICT (nama, sha256) DO UPDATE SET jenis = EXCLUDED.jenis, url = EXCLUDED.url, tanggal_terbit = EXCLUDED.tanggal_terbit, file_path = EXCLUDED.file_path;`,
    );
  }
  lines.push("");

  lines.push("INSERT INTO rab_region_index (kode_wilayah, nama, ikk, tahun, source_id) VALUES");
  ikkRows.forEach((row, idx) => {
    const comma = idx === ikkRows.length - 1 ? "" : ",";
    lines.push(
      `(${sqlStr(row.kodeWilayah)}, ${sqlStr(row.nama)}, ${row.ikk.toFixed(3)}, ${row.tahun}, (SELECT id FROM rab_price_source WHERE sha256 = ${sqlStr(bpsSource.sha256)} ORDER BY created_at DESC LIMIT 1))${comma}`,
    );
  });
  lines.push(
    "ON CONFLICT (kode_wilayah, tahun) DO UPDATE SET nama = EXCLUDED.nama, ikk = EXCLUDED.ikk, source_id = EXCLUDED.source_id;",
  );
  lines.push("");

  lines.push(
    "INSERT INTO rab_price_reference (komponen_kode, lokasi, harga, satuan, source_id, halaman, tanggal_berlaku, status, periode) VALUES",
  );
  refRows.forEach((row, idx) => {
    const src = sourceById.get(row.sourceId);
    if (!src) {
      throw new Error(`sourceId '${row.sourceId}' pada ${row.komponenKode} (${row.lokasi}) tidak terdaftar.`);
    }
    const status = row.outlier === true ? "draft" : "terbit";
    const halamanSql =
      row.halaman !== null && row.halaman !== undefined && String(row.halaman).trim() !== ""
        ? sqlStr(String(row.halaman))
        : "NULL";
    const comma = idx === refRows.length - 1 ? "" : ",";
    lines.push(
      `(${sqlStr(row.komponenKode)}, ${sqlStr(row.lokasi)}, ${Math.round(row.harga)}, ${sqlStr(row.satuan)}, (SELECT id FROM rab_price_source WHERE sha256 = ${sqlStr(src.sha256)} ORDER BY created_at DESC LIMIT 1), ${halamanSql}, ${sqlStr(row.tanggalBerlaku)}, ${sqlStr(status)}, ${sqlStr(row.periode)})${comma}`,
    );
  });
  lines.push(
    "ON CONFLICT (komponen_kode, lokasi, periode) DO UPDATE SET harga = EXCLUDED.harga, satuan = EXCLUDED.satuan, source_id = EXCLUDED.source_id, halaman = EXCLUDED.halaman, tanggal_berlaku = EXCLUDED.tanggal_berlaku, status = EXCLUDED.status;",
  );
  lines.push("");

  lines.push(
    "-- Arsipkan 7 entri pra-F2 yang dihapus pada pembersihan pemetaan F2 (aman & idempoten pada DB baru maupun staging).",
  );
  lines.push("UPDATE rab_price_reference");
  lines.push("SET status = 'arsip'");
  lines.push("WHERE periode = '2026-Q4'");
  lines.push("  AND status = 'terbit'");
  lines.push(
    `  AND (komponen_kode, lokasi) IN (${DEPRECATED_PRE_F2_KEYS.map(([k, l]) => `(${sqlStr(k)}, ${sqlStr(l)})`).join(", ")});`,
  );

  return lines.join("\n") + "\n";
}

function generateSqlFiles(): {
  standaloneSql: string;
  migrationSql: string;
  counts: {
    sources: number;
    ikk: number;
    referencesTotal: number;
    referencesTerbit: number;
    referencesDraftOutlier: number;
  };
} {
  const sources = buildSourceSpecs();
  const ikkRows = JSON.parse(fs.readFileSync(IKK_PATH, "utf8")) as RegionIndexEntry[];
  const refRows = JSON.parse(fs.readFileSync(DRAFT_PATH, "utf8")) as PriceReference[];
  const outlierJson = JSON.parse(fs.readFileSync(OUTLIER_PATH, "utf8")) as {
    jumlahOutlier: number;
    outliers: Array<{ komponenKode: string; lokasi: string }>;
  };

  // Validasi IKK (552 unik)
  if (ikkRows.length !== 552) {
    throw new Error(`Jumlah IKK harus 552, ditemukan ${ikkRows.length}.`);
  }
  const ikkKeys = new Set<string>();
  for (const r of ikkRows) {
    const key = `${r.kodeWilayah}::${r.tahun}`;
    if (ikkKeys.has(key)) throw new Error(`Duplikat kode IKK: ${key}`);
    ikkKeys.add(key);
  }

  // Validasi referensi-draft.json (268 total = 253 non-outlier + 15 outlier)
  if (refRows.length !== 268) {
    throw new Error(`Jumlah entri referensi-draft.json harus 268, ditemukan ${refRows.length}.`);
  }
  const refKeys = new Set<string>();
  for (const r of refRows) {
    const key = `${r.komponenKode}::${r.lokasi}::${r.periode}`;
    if (refKeys.has(key)) throw new Error(`Duplikat referensi harga: ${key}`);
    refKeys.add(key);
    if (!Number.isInteger(r.harga) || r.harga < 0) {
      throw new Error(`Harga tidak valid pada ${key}: ${r.harga}`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.tanggalBerlaku)) {
      throw new Error(`tanggalBerlaku tidak valid pada ${key}: ${r.tanggalBerlaku}`);
    }
    if (r.lokasi !== "nasional" && (!r.halaman || String(r.halaman).trim() === "")) {
      throw new Error(`Halaman provenance kosong pada entri daerah ${key}`);
    }
  }

  const terbitCount = refRows.filter((r) => r.outlier !== true).length;
  const outlierCount = refRows.filter((r) => r.outlier === true).length;
  if (terbitCount !== 253 || outlierCount !== 15) {
    throw new Error(`Komposisi harus 253 non-outlier + 15 outlier, ditemukan ${terbitCount} + ${outlierCount}.`);
  }
  if (outlierCount !== outlierJson.jumlahOutlier) {
    throw new Error(`Jumlah outlier tidak cocok dengan outlier.json (${outlierCount} vs ${outlierJson.jumlahOutlier}).`);
  }

  const bodySql = buildSqlBody(sources, ikkRows, refRows);

  const standaloneHeader = [
    "-- Fase F2/F7 (2026-12-06): Seed SQL idempoten harga referensi SSH 2026-Q4 (253 terbit, 15 draft outlier) + BPS IKK 2025 (552 wilayah)",
    "-- Dihasilkan deterministik oleh: modul-rab-arena/scripts/harga/generate-supabase-seed.ts",
    "-- Kebijakan RLS SELECT aman bagi pengguna terautentikasi untuk IKK, sumber harga, dan baris `terbit`.",
    "-- Baris `draft` / `arsip` serta operasi tulis tetap dibatasi hanya untuk `is_super_admin()`.",
    "",
    "DROP POLICY IF EXISTS rab_price_source_authenticated_read ON rab_price_source;",
    "CREATE POLICY rab_price_source_authenticated_read",
    "  ON rab_price_source",
    "  FOR SELECT",
    "  TO authenticated",
    "  USING (true);",
    "",
    "DROP POLICY IF EXISTS rab_region_index_authenticated_read ON rab_region_index;",
    "CREATE POLICY rab_region_index_authenticated_read",
    "  ON rab_region_index",
    "  FOR SELECT",
    "  TO authenticated",
    "  USING (true);",
    "",
    "DROP POLICY IF EXISTS rab_price_reference_published_read ON rab_price_reference;",
    "CREATE POLICY rab_price_reference_published_read",
    "  ON rab_price_reference",
    "  FOR SELECT",
    "  TO authenticated",
    "  USING (status = 'terbit' OR is_super_admin());",
    "",
    "-- Pastikan kombinasi unik untuk upsert deterministik",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_rab_price_reference_kode_lokasi_periode",
    "  ON rab_price_reference (komponen_kode, lokasi, periode);",
    "",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_rab_price_source_nama_sha",
    "  ON rab_price_source (nama, sha256);",
    "",
  ].join("\n");

  const migrationHeader = [
    "-- Idempotent seed (F2/F7): BPS IKK 2025 (552 entri) + SSH 2026-Q4 bersih (268 entri: 253 terbit, 15 draft outlier)",
    "-- Dihasilkan deterministik oleh: modul-rab-arena/scripts/harga/generate-supabase-seed.ts",
    "-- Kebijakan RLS SELECT & unique index sudah dibuat oleh 20261206120000_rab_price_public_read_terbit.sql.",
    "",
  ].join("\n");

  return {
    standaloneSql: standaloneHeader + bodySql,
    migrationSql: migrationHeader + bodySql,
    counts: {
      sources: sources.length,
      ikk: ikkRows.length,
      referencesTotal: refRows.length,
      referencesTerbit: terbitCount,
      referencesDraftOutlier: outlierCount,
    },
  };
}

function stripSqlCommentsAndLiterals(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/'(?:''|[^'])*'/g, " '' ");
}

function verifyExistingOutputs(expected: ReturnType<typeof generateSqlFiles>) {
  const actualStandalone = fs.readFileSync(STANDALONE_SEED_PATH, "utf8");
  const actualMigration = fs.readFileSync(MIGRATION_SEED_PATH, "utf8");

  if (actualStandalone !== expected.standaloneSql) {
    throw new Error("scripts/supabase-seed-rab-prices.sql tidak sinkron dengan generator F2. Jalankan ulang tanpa --check.");
  }
  if (actualMigration !== expected.migrationSql) {
    throw new Error(
      "my-supabase-project/supabase/migrations/20261206220000_rab_price_seed_2026q4_ikk2025.sql tidak sinkron dengan generator F2.",
    );
  }

  // Hitung jumlah baris VALUES langsung dari SQL (independen terhadap generator)
  const sourceMatches = [
    ...actualStandalone.matchAll(
      /^INSERT INTO rab_price_source \([^)]+\) VALUES \('([^']+)', '([^']+)', '([^']+)', '([^']+)', '([^']+)', '([0-9a-f]{64})'\)/gm,
    ),
  ];
  const ikkMatches = [
    ...actualStandalone.matchAll(/^\('(\d{2,4})',\s*'([^']+)',\s*([\d.]+),\s*(\d{4}),\s*\(SELECT id FROM rab_price_source/gm),
  ];
  const refMatches = [
    ...actualStandalone.matchAll(
      /^\('([^']+)',\s*'([^']+)',\s*(\d+),\s*'([^']+)',\s*\(SELECT id FROM rab_price_source WHERE sha256 = '([0-9a-f]{64})'[^)]*\),\s*(NULL|'[^']*'),\s*'(\d{4}-\d{2}-\d{2})',\s*'(terbit|draft)',\s*'([^']+)'\)/gm,
    ),
  ];

  if (sourceMatches.length !== 10) {
    throw new Error(`Jumlah INSERT rab_price_source di SQL harus 10, ditemukan ${sourceMatches.length}.`);
  }
  if (ikkMatches.length !== 552) {
    throw new Error(`Jumlah baris rab_region_index di SQL harus 552, ditemukan ${ikkMatches.length}.`);
  }
  if (refMatches.length !== 268) {
    throw new Error(`Jumlah baris rab_price_reference di SQL harus 268, ditemukan ${refMatches.length}.`);
  }

  const terbitRows = refMatches.filter((m) => m[8] === "terbit");
  const draftRows = refMatches.filter((m) => m[8] === "draft");
  if (terbitRows.length !== 253 || draftRows.length !== 15) {
    throw new Error(
      `Status rab_price_reference di SQL harus 253 terbit & 15 draft, ditemukan ${terbitRows.length} terbit & ${draftRows.length} draft.`,
    );
  }

  // Pastikan 15 baris draft di SQL cocok persis dengan 15 outlier di outlier.json
  const outlierJson = JSON.parse(fs.readFileSync(OUTLIER_PATH, "utf8")) as {
    outliers: Array<{ komponenKode: string; lokasi: string }>;
  };
  const outlierSet = new Set(outlierJson.outliers.map((o) => `${o.komponenKode}::${o.lokasi}`));
  for (const d of draftRows) {
    const key = `${d[1]}::${d[2]}`;
    if (!outlierSet.has(key)) {
      throw new Error(`Baris draft SQL ${key} tidak ada di outlier.json.`);
    }
  }
  for (const t of terbitRows) {
    const key = `${t[1]}::${t[2]}`;
    if (outlierSet.has(key)) {
      throw new Error(`PELANGGARAN: Outlier ${key} berstatus 'terbit' di SQL!`);
    }
  }

  // Verifikasi verifikator SQL read-only
  if (!fs.existsSync(VERIFIER_SQL_PATH)) {
    throw new Error(`Berkas verifikator read-only tidak ditemukan: ${VERIFIER_SQL_PATH}`);
  }
  const verifierRaw = fs.readFileSync(VERIFIER_SQL_PATH, "utf8");
  const verifierSanitized = stripSqlCommentsAndLiterals(verifierRaw).toUpperCase();
  const forbidden = /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|MERGE|COPY|EXECUTE|CALL)\b/;
  const badMatch = forbidden.exec(verifierSanitized);
  if (badMatch) {
    throw new Error(`scripts/verify-rab-supabase-seed.sql mengandung kata kunci DML/DDL terlarang: ${badMatch[1]}`);
  }
  if (!/\bSELECT\b/.test(verifierSanitized)) {
    throw new Error("scripts/verify-rab-supabase-seed.sql tidak mengandung query SELECT.");
  }

  // Rule A6: Pastikan SEED-LIVE-VERIFIED.json BELUM ADA
  if (fs.existsSync(LIVE_VERIFIED_JSON_PATH)) {
    throw new Error(`PELANGGARAN RULE A6: ${LIVE_VERIFIED_JSON_PATH} tidak boleh dibuat sebelum eksekusi pemilik!`);
  }

  console.log(
    JSON.stringify(
      {
        status: "SEED_CHECK_OK",
        sources: sourceMatches.length,
        ikk: ikkMatches.length,
        referencesTotal: refMatches.length,
        referencesTerbit: terbitRows.length,
        referencesDraftOutlier: draftRows.length,
        verifierReadOnly: true,
        seedLiveVerifiedJsonExists: false,
      },
      null,
      2,
    ),
  );
}

function main() {
  const checkOnly = process.argv.includes("--check");
  const generated = generateSqlFiles();

  if (checkOnly) {
    verifyExistingOutputs(generated);
    return;
  }

  fs.writeFileSync(STANDALONE_SEED_PATH, generated.standaloneSql, "utf8");
  fs.writeFileSync(MIGRATION_SEED_PATH, generated.migrationSql, "utf8");
  console.log(
    JSON.stringify(
      {
        status: "SEED_GENERATED_OK",
        files: [
          path.relative(REPO_ROOT, STANDALONE_SEED_PATH),
          path.relative(REPO_ROOT, MIGRATION_SEED_PATH),
        ],
        ...generated.counts,
      },
      null,
      2,
    ),
  );
}

main();
