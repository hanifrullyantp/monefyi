#!/usr/bin/env node
/**
 * Ekstrak & normalisasi harga SSH/SHS Pemda dari hasil dump teks PDF (`*.pages.json`).
 * Pemakaian:
 *   npx tsx scripts/harga/ekstrak-ssh.ts --daerah <id>
 *   npx tsx scripts/harga/ekstrak-ssh.ts --all
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Catalog, PriceReference } from "../../src/data/types";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../..");
const KATALOG_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");
const PEMETAAN_PATH = path.join(REPO_ROOT, "data/harga/pemetaan-komponen.json");
const STAGING_DIR = path.join(REPO_ROOT, "data/staging/harga/2026-Q4");
const OUT_DIR = path.join(REPO_ROOT, "data/harga/2026-Q4");

interface PageDump {
  halaman: number;
  teks: string;
}

interface UnitRule {
  unit: string;
  requirePattern?: string;
  excludePattern?: string;
  faktorKonversi?: number;
  divideByRegexGroup?: number;
  dynamicLengthMeter?: boolean;
  alasan: string;
}

interface MappingEntry {
  komponenKode: string;
  uraianKatalog: string;
  satuanKatalog: string;
  semarangKode?: string[];
  pola: string[];
  exclude?: string[];
  allowedUnits?: string[];
  unitRules?: UnitRule[];
  faktorKonversi?: number;
  catatan: string;
}

interface RegionConfig {
  id: string;
  lokasi: string;
  sourceId: string;
  dumpFile: string;
  tanggalBerlaku: string;
  minPage?: number;
  maxPage?: number;
  format: "semarang" | "yogyakarta" | "depok" | "kab-bandung" | "cimahi" | "malang" | "pontianak" | "banjarmasin";
}

export const REGIONS: RegionConfig[] = [
  {
    id: "semarang",
    lokasi: "Kota Semarang",
    sourceId: "semarang-perwali-6-2025",
    dumpFile: "semarang.pages.json",
    tanggalBerlaku: "2025-01-01",
    minPage: 21,
    maxPage: 48,
    format: "semarang",
  },
  {
    id: "yogyakarta",
    lokasi: "Kota Yogyakarta",
    sourceId: "jogja-kepwal-270-2024",
    dumpFile: "yogyakarta.pages.json",
    tanggalBerlaku: "2025-01-01",
    format: "yogyakarta",
  },
  {
    id: "depok",
    lokasi: "Kota Depok",
    sourceId: "depok-perwali-25-2024",
    dumpFile: "depok.pages.json",
    tanggalBerlaku: "2025-01-01",
    minPage: 13,
    format: "depok",
  },
  {
    id: "kab-bandung",
    lokasi: "Kab. Bandung",
    sourceId: "kab-bandung-perbup-55-2025",
    dumpFile: "kab-bandung.pages.json",
    tanggalBerlaku: "2026-01-01",
    format: "kab-bandung",
  },
  {
    id: "cimahi",
    lokasi: "Kota Cimahi",
    sourceId: "cimahi-perwal-13-2024",
    dumpFile: "cimahi.pages.json",
    tanggalBerlaku: "2025-01-01",
    minPage: 15,
    format: "cimahi",
  },
  {
    id: "malang",
    lokasi: "Kota Malang",
    sourceId: "malang-perwali-14-2025",
    dumpFile: "malang.pages.json",
    tanggalBerlaku: "2025-01-01",
    minPage: 25,
    format: "malang",
  },
  {
    id: "pontianak",
    lokasi: "Kota Pontianak",
    sourceId: "pontianak-perwali-27-2025",
    dumpFile: "pontianak.pages.json",
    tanggalBerlaku: "2025-01-01",
    minPage: 9,
    format: "pontianak",
  },
  {
    id: "banjarmasin",
    lokasi: "Kota Banjarmasin",
    sourceId: "banjarmasin-perwali-66-2024",
    dumpFile: "banjarmasin.pages.json",
    tanggalBerlaku: "2025-01-01",
    minPage: 8,
    format: "banjarmasin",
  },
];

interface ParsedRawRow {
  halaman: number;
  kodeAsli?: string;
  uraian: string;
  satuan: string;
  harga: number;
}

function parseIdNumber(raw: string): number | null {
  const s = raw.trim().replace(/^rp\s*/i, "");
  if (!s || !/\d/.test(s)) return null;
  // Format Indonesia: 138.190 atau 69.800,00 atau 1.650
  let normalized: string;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    normalized = s.replace(/\./g, "").replace(",", ".");
  } else if (/^\d+(,\d+)$/.test(s)) {
    normalized = s.replace(",", ".");
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    normalized = s.replace(/,/g, "");
  } else {
    normalized = s.replace(/\./g, "");
  }
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const UNIT_TOKEN_RE =
  /^(OH|OJ|OK|Kg|kg|Zak|zak|Sak|sak|M3|m3|m³|M2|m2|m²|M1|m1|M'|m'|M|m|Ltr|ltr|Liter|liter|Lbr|lbr|Lembar|lembar|Btg|btg|Batang|batang|Bt|bt|Buah|buah|Bh|bh|Biji|biji|Unit|unit|Set|set|Dus|dus|Kotak|kotak|Roll|roll|Kaleng|kaleng|Pail|pail|Galon|galon|Titik|titik|Hari|hari|Org\/hari|Orang\/Hari|Orang \/ Hari|Orang\/Jam|Orang \/ Jam|Ribu|ribu|Meter|meter|Set\/Hari|Set·Hari)$/i;

const PRICE_AT_END_RE = /(?:\s|^)(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*$/;
const STANDALONE_PRICE_RE = /^(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)$/;

function parseRowsFromDump(pages: PageDump[], reg: RegionConfig): ParsedRawRow[] {
  const out: ParsedRawRow[] = [];
  const filteredPages = pages.filter(
    (p) => (reg.minPage ? p.halaman >= reg.minPage : true) && (reg.maxPage ? p.halaman <= reg.maxPage : true),
  );

  for (const page of filteredPages) {
    const lines = page.teks.split("\n").map((l) => l.trim()).filter(Boolean);

    if (reg.format === "pontianak") {
      for (const l of lines) {
        // Contoh: "1 Pekerja Org/hari L. 01 140.000.00" atau "49 Beton Ready Mix B 0 M³ 954.000.00"
        const normLine = l.replace(/\.00$/, "");
        const m = /^(\d+\s+)?(.+?)\s+(Org\/hari|OH|OJ|OK|Kg|Zak|Sak|M[³3]|M[²2]|M1|M|Ltr|Liter|Lbr|Lembar|Btg|Batang|Buah|Bh|Unit|Set|Dus|Kotak|Roll|Kaleng|Pail|Hari)\s+(?:[LME]\.\s*\d+\s+)?(\d{1,3}(?:\.\d{3})*|\d+)$/i.exec(
          normLine,
        );
        if (!m) continue;
        const harga = parseIdNumber(m[4]);
        if (!harga || harga < 100) continue;
        const uraian = m[2].replace(/\s+/g, " ").trim();
        if (uraian.length < 3) continue;
        out.push({
          halaman: page.halaman,
          uraian,
          satuan: m[3].replace(/^Org\/hari$/i, "OH").trim(),
          harga,
        });
      }
      continue;
    }

    if (reg.format === "banjarmasin") {
      for (const l of lines) {
        // Contoh OCR: "290 Besi Beton Polos Diameter 6 mm Batana Rp 29700" atau "304 BO Slump 10 +1-2 M3 Rp 1.074.300"
        const normLine = l
          .replace(/\bBatana\b|\bBatano\b/gi, "Batang")
          .replace(/\bPall\b/gi, "Pail")
          .replace(/\bRD\s+(?=\d)/gi, "Rp ");
        const m = /^(\d+\s+)?(.+?)\s+(OH|Kg|Zak|Sak|M[³3]|M[²2]|M1|M|Ltr|Liter|Lbr|Lembar|Btg|Batang|Bt|Buah|Bh|Unit|Set|Dus|Kotak|Roll|Kaleng|Pail|Hari)\s+Rp\.?\s*(\d[\d.,]*)$/i.exec(
          normLine,
        );
        if (!m) continue;
        const rawDigits = m[4].replace(/[.,]/g, "");
        const harga = Number(rawDigits);
        if (!Number.isFinite(harga) || harga < 100) continue;
        const uraian = m[2].replace(/\s+/g, " ").trim();
        if (uraian.length < 3) continue;
        out.push({
          halaman: page.halaman,
          uraian,
          satuan: m[3].trim(),
          harga,
        });
      }
      continue;
    }

    if (reg.format === "semarang") {
      for (const l of lines) {
        // Contoh: L.01.01 Pekerja OH 138.190 100,00  | M.48 Semen Portland' Sak 69.800,00 79,49
        const m = /^([LME]\.\d+(?:\.\d+)?)\s+(.+?)\s+(OH|OJ|OK|m3|m2|m1|m|Kg|Sak|Zak|Ltr|Lbr|Btg|Batang|Buah|Unit|Set|Dus|Hari|Set\/Hari)\s+(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?)/i.exec(
          l.replace(/['’]/g, ""),
        );
        if (!m) continue;
        const harga = parseIdNumber(m[4]);
        if (!harga) continue;
        out.push({
          halaman: page.halaman,
          kodeAsli: m[1],
          uraian: m[2].trim(),
          satuan: m[3].trim(),
          harga,
        });
      }
      continue;
    }

    // Generik untuk yogyakarta, depok, kab-bandung, cimahi, malang (mendukung wrap harga di +1/+2 baris)
    for (let i = 0; i < lines.length; i++) {
      let combined = lines[i];
      // Bila baris menyebut satuan namun tidak diakhiri harga, intip +1 / +2 baris untuk angka harga berdiri sendiri atau di akhir baris
      const tokens = combined.split(/\s+/);
      const lastTok = tokens[tokens.length - 1] ?? "";
      const secondLast = tokens[tokens.length - 2] ?? "";

      let priceMatch: RegExpExecArray | null = null;
      let unitStr = "";
      let bodyStr = "";

      if (PRICE_AT_END_RE.test(combined) && UNIT_TOKEN_RE.test(secondLast)) {
        priceMatch = PRICE_AT_END_RE.exec(combined);
        unitStr = secondLast;
        bodyStr = tokens.slice(0, -2).join(" ");
      } else {
        // Cek wrap Orang / Hari dll atau harga pada baris berikutnya (serta baris spesifikasi di atasnya untuk layout tabel Cimahi)
        const prev1 =
          reg.format === "cimahi" &&
          i > 0 &&
          /^\d+\s+/.test(combined) &&
          !/^\d+\s+/.test(lines[i - 1]) &&
          !PRICE_AT_END_RE.test(lines[i - 1]) &&
          !/^(?:NO\s+NAMA|-\s*\d+\s*-)/i.test(lines[i - 1])
            ? lines[i - 1]
            : "";
        const withPrefix = prev1 ? `${prev1} ${combined}` : combined;
        const next1 = lines[i + 1] ?? "";
        const next2 = lines[i + 2] ?? "";
        const join1 = `${withPrefix} ${next1}`.replace(/\s+/g, " ");
        const join2 = `${withPrefix} ${next1} ${next2}`.replace(/\s+/g, " ");
        for (const cand of [join1, join2]) {
          const candClean = cand.replace(/Orang\s*\/\s*Hari/gi, "Orang/Hari").replace(/Orang\s*\/\s*Jam/gi, "Orang/Jam");
          const cToks = candClean.split(/\s+/);
          const pTok = cToks[cToks.length - 1] ?? "";
          const uTok = cToks[cToks.length - 2] ?? "";
          if (STANDALONE_PRICE_RE.test(pTok) && UNIT_TOKEN_RE.test(uTok)) {
            priceMatch = [pTok, pTok] as unknown as RegExpExecArray;
            unitStr = uTok;
            bodyStr = cToks.slice(0, -2).join(" ");
            break;
          }
          // Kasus Cimahi/Malang: "... Satuan [rek] \n [spec] 153.300"
          const pEnd = PRICE_AT_END_RE.exec(candClean);
          if (pEnd && !STANDALONE_PRICE_RE.test(candClean)) {
            const beforePrice = candClean.slice(0, pEnd.index).trim();
            const bToks = beforePrice.split(/\s+/);
            // Pilih token satuan paling kanan atau Zak/Sak/M3/M2/Orang/Hari yang valid sebagai kolom Satuan
            const unitIdx = bToks.findLastIndex(
              (t, idx) => UNIT_TOKEN_RE.test(t) && !(idx > 0 && /^\d+(?:[.,]\d+)?$/.test(bToks[idx - 1]) && /^(kg|cm|mm|m)$/i.test(t)),
            );
            if (unitIdx > 0) {
              unitStr = bToks[unitIdx];
              bodyStr = bToks.filter((_, idx) => idx !== unitIdx && !/^\d+\.\d+\.\d+/.test(bToks[idx])).join(" ");
              priceMatch = pEnd;
              break;
            }
          }
        }
      }

      if (!priceMatch || !unitStr || !bodyStr) continue;
      const harga = parseIdNumber(priceMatch[1]);
      if (!harga || harga < 100) continue;

      // Bersihkan prefix nomor urut, kode rekening, & kata kategori berulang ("Batu Batu Belah" -> "Batu Belah")
      const cleanedUraian = bodyStr
        .replace(/^\d+\s+/, "")
        .replace(/\b\d+\.\d+\.\d+(?:\.\d+)+\b/g, "")
        .replace(/^(?:Bahan Bangunan dan\s+)?Konstruksi\s+/i, "")
        .replace(/^(?:Dan\s+)?Konstruksi\s+/i, "")
        .replace(/^(\S+)\s+\1\b/i, "$1")
        .replace(/\s+/g, " ")
        .trim();
      if (cleanedUraian.length < 3 || /^\d+$/.test(cleanedUraian)) continue;

      out.push({
        halaman: page.halaman,
        uraian: cleanedUraian,
        satuan: unitStr,
        harga,
      });
    }
  }
  return out;
}

function normUnit(u: string): string {
  return u
    .toLowerCase()
    .trim()
    .replace(/³/g, "3")
    .replace(/²/g, "2")
    .replace(/['’]/g, "")
    .replace(/\s+/g, "");
}

function computeKomponenInti(katalog: Catalog): Set<string> {
  const analMap = new Map(katalog.analisis.map((a) => [a.id, a]));
  const used = new Set<string>();
  for (const w of katalog.workItems) {
    if (w.analisisId.includes("{finishing}")) {
      for (const f of ["standar", "menengah", "premium"]) {
        used.add(w.analisisId.replace("{finishing}", f));
      }
    } else {
      used.add(w.analisisId);
    }
  }
  const inti = new Set<string>();
  for (const aid of used) {
    const a = analMap.get(aid);
    if (!a) continue;
    for (const r of a.komponen) inti.add(r.komponenId);
  }
  return inti;
}

function convertPriceForRow(
  rule: MappingEntry,
  row: ParsedRawRow,
): { ok: true; harga: number; factor: number; alasan: string } | { ok: false; reason: string } {
  const nu = normUnit(row.satuan);

  if (rule.allowedUnits) {
    const allowed = rule.allowedUnits.map(normUnit);
    if (allowed.includes(nu)) {
      const f = rule.faktorKonversi ?? 1;
      return {
        ok: true,
        harga: Math.round(row.harga * f),
        factor: f,
        alasan: rule.catatan,
      };
    }
    return { ok: false, reason: `Satuan sumber "${row.satuan}" tidak cocok dengan satuan target "${rule.satuanKatalog}".` };
  }

  if (rule.unitRules) {
    for (const ur of rule.unitRules) {
      if (normUnit(ur.unit) !== nu) continue;
      if (ur.requirePattern && !new RegExp(ur.requirePattern, "i").test(row.uraian)) continue;
      if (ur.excludePattern && new RegExp(ur.excludePattern, "i").test(row.uraian)) continue;

      let factor = ur.faktorKonversi ?? 1;
      if (ur.divideByRegexGroup && ur.requirePattern) {
        const m = new RegExp(ur.requirePattern, "i").exec(row.uraian);
        const rawDiv = m?.[ur.divideByRegexGroup]?.replace(",", ".");
        const div = Number(rawDiv);
        if (!Number.isFinite(div) || div <= 0) continue;
        factor = 1 / div;
      } else if (ur.dynamicLengthMeter) {
        const lm = /(\d+(?:[.,]\d+)?)\s*m\b/i.exec(row.uraian);
        if (lm) {
          const len = Number(lm[1].replace(",", "."));
          if (Number.isFinite(len) && len > 0) factor = 1 / len;
        }
      }
      return {
        ok: true,
        harga: Math.round(row.harga * factor),
        factor: Math.round(factor * 10000) / 10000,
        alasan: ur.alasan,
      };
    }
    return {
      ok: false,
      reason: `Konversi satuan ambigu/tidak terdefinisi untuk "${row.uraian}" (${row.satuan} → ${rule.satuanKatalog}).`,
    };
  }

  return { ok: false, reason: "Aturan satuan belum lengkap." };
}

function medianNum(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export function extractRegion(reg: RegionConfig) {
  const katalog = JSON.parse(fs.readFileSync(KATALOG_PATH, "utf8")) as Catalog;
  const pemetaan = JSON.parse(fs.readFileSync(PEMETAAN_PATH, "utf8")) as { items: MappingEntry[] };
  const intiSet = computeKomponenInti(katalog);

  const dumpPath = path.join(STAGING_DIR, reg.dumpFile);
  const pages = JSON.parse(fs.readFileSync(dumpPath, "utf8")) as PageDump[];
  const rawRows = parseRowsFromDump(pages, reg);

  const accepted: PriceReference[] = [];
  const review: Array<{
    komponenKode: string;
    lokasi: string;
    uraianAsli: string;
    satuanSumber: string;
    satuanTarget: string;
    hargaSumber: number;
    halaman: number;
    alasan: string;
    status: "perlu_tinjau";
  }> = [];

  for (const rule of pemetaan.items) {
    // 1. Coba kecocokan kode Semarang terlebih dahulu bila tersedia
    let candidateRows: ParsedRawRow[] = [];
    if (reg.format === "semarang" && rule.semarangKode?.length) {
      const codeSet = new Set(rule.semarangKode);
      candidateRows = rawRows.filter((r) => r.kodeAsli && codeSet.has(r.kodeAsli));
    }

    // 2. Fallback / wilayah lain: cocokkan pola uraian
    if (candidateRows.length === 0 && rule.pola.length > 0) {
      const incRes = rule.pola.map((p) => new RegExp(p, "i"));
      const excRes = (rule.exclude ?? []).map((p) => new RegExp(p, "i"));
      candidateRows = rawRows.filter((r) => {
        if (excRes.some((ex) => ex.test(r.uraian))) return false;
        return incRes.some((re) => re.test(r.uraian));
      });
    }

    if (candidateRows.length === 0) continue;

    const validConverted: Array<{ row: ParsedRawRow; harga: number; factor: number; alasan: string }> = [];
    for (const row of candidateRows) {
      const conv = convertPriceForRow(rule, row);
      if (conv.ok) {
        validConverted.push({ row, harga: conv.harga, factor: conv.factor, alasan: conv.alasan });
      } else if (review.filter((x) => x.komponenKode === rule.komponenKode).length < 3) {
        review.push({
          komponenKode: rule.komponenKode,
          lokasi: reg.lokasi,
          uraianAsli: row.uraian,
          satuanSumber: row.satuan,
          satuanTarget: rule.satuanKatalog,
          hargaSumber: Math.round(row.harga),
          halaman: row.halaman,
          alasan: conv.reason,
          status: "perlu_tinjau",
        });
      }
    }

    if (validConverted.length > 0) {
      // Ambil median harga dari kandidat sah agar tidak berat sebelah varian ekstrem; catat halaman & uraian wakil
      const sorted = [...validConverted].sort((a, b) => a.harga - b.harga);
      const medHarga = medianNum(sorted.map((x) => x.harga));
      const rep = sorted[Math.floor(sorted.length / 2)];
      accepted.push({
        id: `${reg.id}-${rule.komponenKode}`,
        komponenKode: rule.komponenKode,
        lokasi: reg.lokasi,
        harga: medHarga,
        satuan: rule.satuanKatalog,
        satuanSumber: rep.row.satuan,
        sourceId: reg.sourceId,
        halaman: String(rep.row.halaman),
        uraianAsli: `${rep.row.uraian} [${rep.alasan}]`,
        tanggalBerlaku: reg.tanggalBerlaku,
        status: "draft",
        periode: "2026-Q4",
      });
    }
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const refPath = path.join(OUT_DIR, `referensi-${reg.id}.json`);
  const revPath = path.join(OUT_DIR, `review-${reg.id}.json`);
  fs.writeFileSync(refPath, JSON.stringify(accepted, null, 2) + "\n", "utf8");
  fs.writeFileSync(revPath, JSON.stringify(review, null, 2) + "\n", "utf8");

  const mappedAll = accepted.length;
  const mappedInti = accepted.filter((a) => intiSet.has(a.komponenKode)).length;
  return {
    id: reg.id,
    lokasi: reg.lokasi,
    rawRowCount: rawRows.length,
    mappedAll,
    totalAll: katalog.komponen.length,
    pctAll: Math.round((mappedAll / katalog.komponen.length) * 1000) / 10,
    mappedInti,
    totalInti: intiSet.size,
    pctInti: Math.round((mappedInti / intiSet.size) * 1000) / 10,
    reviewCount: review.length,
    intiList: [...intiSet].sort(),
  };
}

function main() {
  const args = process.argv.slice(2);
  const all = args.includes("--all");
  const idx = args.indexOf("--daerah");
  const target = idx !== -1 ? args[idx + 1] : undefined;

  const selected = all
    ? REGIONS
    : target
      ? REGIONS.filter((r) => r.id === target)
      : [];

  if (selected.length === 0) {
    console.error("Usage: tsx scripts/harga/ekstrak-ssh.ts --all | --daerah <semarang|yogyakarta|depok|kab-bandung|cimahi|malang>");
    process.exit(1);
  }

  const summaries = selected.map(extractRegion);
  console.log("Komponen inti (36):", summaries[0]?.intiList.join(", "));
  for (const s of summaries) {
    console.log(
      `${s.lokasi} (${s.id}): raw=${s.rawRowCount} | (a) ${s.mappedAll}/${s.totalAll} (${s.pctAll}%) | (b) inti ${s.mappedInti}/${s.totalInti} (${s.pctInti}%) | review=${s.reviewCount}`,
    );
  }
}

if (process.argv[1] && process.argv[1].endsWith("ekstrak-ssh.ts")) {
  main();
}
