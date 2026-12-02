// scripts/ingest/parse.mjs
// Parsing tabel analisis AHSP Lampiran VI (se-47-2026-10904.pdf) langsung dari PDF.
// Koordinat X (pt): No <96 | Uraian 96..210 | Kode 210..252 | Satuan 252..302 | Koefisien 302..385.
// Urutan baris Y: top-to-bottom (b.y - a.y), dengan penggabungan superskrip (m2/m3).
// Ekstraksi mencakup seluruh 3 bagian: A Tenaga Kerja, B Bahan, C Peralatan.
// Output: data/staging/se-47-2026/analisis-lampiran-vi.json
// Jalankan: node scripts/ingest/parse.mjs   (dari root repo/worktree)

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PDFJS_PATH = path.join(ROOT, "apps/web/node_modules/pdfjs-dist/legacy/build/pdf.mjs");
const { getDocument, GlobalWorkerOptions } = await import(pathToFileURL(PDFJS_PATH).href);
GlobalWorkerOptions.workerSrc = pathToFileURL(
  path.join(ROOT, "apps/web/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"),
).href;

const PDF = path.join(ROOT, "data/sources/se-47-2026/se-47-2026-10904.pdf");
const OUT = path.join(ROOT, "data/staging/se-47-2026/analisis-lampiran-vi.json");
const SUMBER = "SE 47/SE/Dk/2026 Lampiran VI";
const TAHUN = 2026;

// Halaman isi tabel AHSP dimulai sekitar pdfPage 155 (halaman cetak 5248/5251).
const START_PDF_PAGE = 155;

const KODE_PEKERJAAN_RE = /^(\d+(?:\.\d+){2,}(?:\.?[a-z])?)(?:\s+(.*))?$/;
const SATUAN_WITH_QTY_RE = /\b\d+(?:[.,]\d+)?\s*(m2|m²|m3|m³|m['’`′]?|kg|liter|ltr|buah|bh|set|sak|zak|titik|unit|hari|jam|ls|lembar|lbr|batang|btg|pasang|roll|dus|OH)\b/i;
const SATUAN_TOKEN_RE = /\b(m2|m²|m3|m³|kg|liter|buah|set|sak|zak|titik|unit|hari|jam|ls|lembar|batang|pasang|roll|dus|OH)\b/i;
const KOMPONEN_KODE_RE = /^[A-Z]\.[A-Za-z0-9]+$/;

function normSatuan(s) {
  if (!s) return null;
  let t = String(s).trim().toLowerCase();
  t = t.replace(/²/g, "2").replace(/³/g, "3").replace(/['’`′.]/g, "").replace(/\s+/g, "");
  const map = {
    m2: "m²",
    m3: "m³",
    m: "m",
    kg: "kg",
    liter: "liter",
    ltr: "liter",
    l: "liter",
    buah: "buah",
    bh: "buah",
    set: "set",
    sak: "sak",
    zak: "zak",
    titik: "titik",
    unit: "unit",
    hari: "hari",
    hr: "hari",
    jam: "jam",
    oh: "OH",
    ls: "ls",
    lembar: "lembar",
    lbr: "lembar",
    batang: "batang",
    btg: "batang",
    pasang: "pasang",
    psg: "pasang",
    roll: "roll",
    rol: "roll",
    dus: "dus",
    dos: "dus",
    tube: "tube",
    kaleng: "kaleng",
    botol: "botol",
    ribu: "ribu",
    paket: "paket",
    gram: "gram",
    gr: "gram",
    bln: "bulan",
    bulan: "bulan",
    oj: "OJ",
    daun: "daun",
    lot: "lot",
    keping: "keping",
    batu: "batu",
  };
  return map[t] || t;
}

/** Parsing angka format Indonesia ("1.009" -> 1009, "0,1475" -> 0.1475, "0,0001" -> 0.0001). */
function parseNumId(str) {
  if (str == null) return null;
  let s = String(str).trim().replace(/\s+/g, "");
  if (!s) return null;
  // Format ribuan Indonesia: 1.009 atau 1.234,56
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else {
    s = s.replace(",", ".");
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Gabungkan token superskrip ("2", "3") ke token "m" tepat di bawahnya
 * (selisih y sekitar +1.5..+6.5 pt) lalu kelompokkan menjadi baris top-to-bottom.
 */
function buildTopDownLines(rawItems) {
  const items = rawItems
    .map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width || 0 }))
    .filter((i) => i.str && i.str.trim().length > 0);

  // Urutkan sementara top-to-bottom untuk mendeteksi superskrip
  const supConsumed = new Set();
  for (let i = 0; i < items.length; i++) {
    const sup = items[i];
    const t = sup.str.trim();
    if (t !== "2" && t !== "3" && t !== "²" && t !== "³") continue;
    // Cari token tepat di bawahnya yang diakhiri 'm' atau 'm '
    let bestIdx = -1;
    let bestScore = Infinity;
    for (let j = 0; j < items.length; j++) {
      if (i === j || supConsumed.has(j)) continue;
      const base = items[j];
      const dy = sup.y - base.y;
      if (dy <= 0.8 || dy > 6.8) continue;
      const endX = base.x + (base.w > 0 ? base.w : base.str.length * 4.5);
      const dx = sup.x - endX;
      if (dx < -14 || dx > 14) continue;
      if (!/(?:^|\s|\d)m\s*$/i.test(base.str)) continue;
      const score = Math.abs(dx) + dy;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = j;
      }
    }
    if (bestIdx >= 0) {
      const supChar = t === "2" || t === "²" ? "2" : "3";
      items[bestIdx].str = items[bestIdx].str.replace(/\s+$/, "") + supChar;
      items[bestIdx].w = Math.max(items[bestIdx].w, sup.x - items[bestIdx].x + 6);
      supConsumed.add(i);
    }
  }

  const kept = items.filter((_, idx) => !supConsumed.has(idx));
  // Urutkan top-to-bottom (y DESC), lalu left-to-right (x ASC)
  kept.sort((a, b) => b.y - a.y || a.x - b.x);

  const lines = [];
  const tol = 2.6;
  for (const it of kept) {
    let placed = null;
    for (const line of lines) {
      if (Math.abs(it.y - line.y) <= tol) {
        placed = line;
        break;
      }
    }
    if (!placed) {
      lines.push({ y: it.y, items: [it] });
    } else {
      placed.items.push(it);
    }
  }

  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    line.text = line.items.map((i) => i.str.trim()).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  }
  return lines.sort((a, b) => b.y - a.y);
}

function parseLineColumns(line) {
  const noParts = [];
  const uraianParts = [];
  const kodeParts = [];
  const satuanParts = [];
  const koefTokens = [];

  for (const it of line.items) {
    const x = it.x;
    const s = it.str.trim();
    if (!s) continue;
    if (x < 96) noParts.push(s);
    else if (x >= 96 && x < 210) uraianParts.push(s);
    else if (x >= 210 && x < 252) kodeParts.push(s);
    else if (x >= 252 && x < 302) satuanParts.push(s);
    else if (x >= 302 && x < 390) koefTokens.push(s);
  }

  const no = noParts.join(" ").trim();
  const uraian = uraianParts.join(" ").replace(/\s+/g, " ").trim();
  const kodeRaw = kodeParts.join("").trim();
  const kode = KOMPONEN_KODE_RE.test(kodeRaw) ? kodeRaw : null;
  const satuanRaw = satuanParts.join(" ").trim();
  const satuan = normSatuan(satuanRaw);
  // Gabungkan pecahan digit koefisien (mis. "0,16" + "67" -> "0,1667")
  const koefJoined = koefTokens.join("").trim();
  const koefisien = parseNumId(koefJoined);

  return {
    y: line.y,
    text: line.text,
    no,
    uraian,
    kode,
    satuanRaw,
    satuan,
    koefisien,
    koefRaw: koefJoined,
  };
}

function isPageFooter(text) {
  return /^-\s*\d{3,6}\s*-$/.test(text.trim());
}

function footerOf(lines) {
  for (const l of lines) {
    const m = l.text.match(/^-\s*(\d{3,6})\s*-$/);
    if (m) return m[1];
  }
  return null;
}

function isTableChrome(text) {
  const t = text.trim();
  if (!t) return true;
  if (/^-\s*\d{3,6}\s*-$/.test(t)) return true;
  if (/^Harga\s+Jumlah$/i.test(t)) return true;
  if (/^No\s+Uraian\s+Kode\s+Satuan/i.test(t)) return true;
  if (/^\(Rp\)\s*\(Rp\)$/i.test(t)) return true;
  if (/^(Harga|Jumlah|\(Rp\))$/i.test(t)) return true;
  if (/^JUMLAH HARGA\s+(TENAGA|BAHAN|ALAT|PERALATAN)/i.test(t)) return true;
  if (/^Jumlah Harga\s+(Tenaga|Bahan|Alat|Peralatan)/i.test(t)) return true;
  return false;
}

function detectSection(cols) {
  const full = cols.text.trim();
  if (/^A\s+Tenaga\s+Kerja$/i.test(full)) return "tenaga";
  if (/^B\s+Bahan$/i.test(full)) return "bahan";
  if (/^C\s+(Peralatan|Alat)$/i.test(full)) return "alat";
  if (/^[DEF]\s+(Jumlah Harga|Biaya Umum|Harga Satuan)/i.test(full)) return "END";
  return null;
}

function inferJenis(section, kode) {
  if (section) return section;
  if (kode) {
    const k = kode.toUpperCase();
    if (k.startsWith("L") || k.startsWith("T")) return "tenaga";
    if (k.startsWith("A")) return "alat";
  }
  return "bahan";
}

function flushSectionBuffer(current, section, buf) {
  if (!current || !section || buf.length === 0) return;

  // Baris jangkar = punya satuan & koefisien valid (0 < k <= 50000)
  const anchors = [];
  const extras = [];
  for (const row of buf) {
    if (row.satuan && row.koefisien != null && row.koefisien > 0 && row.koefisien <= 50000) {
      anchors.push({ ...row, uraianBefore: [], uraianSame: row.uraian ? [row.uraian] : [], uraianAfter: [] });
    } else if (row.uraian || row.no) {
      // Baris tanpa satuan/koefisien (teks wrapping multi-baris atau subheader grup bahan)
      if (row.uraian) extras.push(row);
    }
  }

  for (const ex of extras) {
    // Abaikan baris subjudul tanpa koefisien yang jauh dari anchor
    let best = null;
    let bestDist = Infinity;
    for (const an of anchors) {
      const dist = Math.abs(ex.y - an.y);
      if (dist <= 9.5 && dist < bestDist) {
        bestDist = dist;
        best = an;
      }
    }
    if (best) {
      if (ex.y > best.y + 1.5) best.uraianBefore.push(ex.uraian);
      else if (ex.y < best.y - 1.5) best.uraianAfter.push(ex.uraian);
      else best.uraianSame.push(ex.uraian);
    }
  }

  for (const an of anchors) {
    const fullUraian = [...an.uraianBefore, ...an.uraianSame, ...an.uraianAfter]
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (!fullUraian && !an.kode) continue;
    const jenis = inferJenis(section, an.kode);
    current.komponen.push({
      uraian: fullUraian || an.kode || "",
      kode: an.kode || null,
      jenis,
      satuan: an.satuan,
      koefisien: an.koefisien,
      waste: null,
    });
  }
}

function finalize(a) {
  if (a._activeSection && a._sectionBuf.length > 0) {
    flushSectionBuffer(a, a._activeSection, a._sectionBuf);
  }
  let headerText = a._headerLines.join(" ").replace(/\s+/g, " ").trim();
  headerText = headerText.replace(/\s*\(Lihat[^)]*\)\s*$/i, "").trim();
  a.uraianPekerjaan = headerText;
  a.rawText = `${a.kodePekerjaan} ${headerText}`.trim();

  const qtyMatch = headerText.match(SATUAN_WITH_QTY_RE);
  const tokMatch = !qtyMatch ? headerText.match(SATUAN_TOKEN_RE) : null;
  a.satuanPekerjaan = normSatuan(qtyMatch ? qtyMatch[1] : tokMatch ? tokMatch[1] : null);

  delete a._headerLines;
  delete a._collectingHeader;
  delete a._activeSection;
  delete a._sectionBuf;

  const reasons = [];
  if (!a.kodePekerjaan) reasons.push("kode pekerjaan tidak terdeteksi");
  if (!a.uraianPekerjaan) reasons.push("uraian pekerjaan kosong");
  if (!a.satuanPekerjaan) reasons.push("satuan pekerjaan tidak terdeteksi");
  if (a.komponen.length === 0) reasons.push("tidak ada komponen dengan koefisien > 0");
  else {
    for (const c of a.komponen) {
      if (c.jenis === "tenaga" && !c.kode) { reasons.push(`tenaga ${c.uraian} tanpa kode`); break; }
      if (!c.uraian && !c.kode) { reasons.push("komponen tanpa uraian/kode"); break; }
      if (!(c.koefisien > 0)) { reasons.push(`koefisien ${c.kode || c.uraian} <= 0`); break; }
      if (!c.satuan) { reasons.push(`komponen ${c.kode || c.uraian} tanpa satuan`); break; }
    }
  }
  a.needs_review = reasons.length > 0;
  a.alasanNeedsReview = reasons;
  return a;
}

async function main() {
  const buf = fs.readFileSync(PDF);
  const data = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  const pdf = await getDocument({ data }).promise;
  const total = pdf.numPages;

  const rows = [];
  let current = null;
  let pagesWithTable = 0;

  for (let p = START_PDF_PAGE; p <= total; p++) {
    const page = await pdf.getPage(p);
    try {
      const tc = await page.getTextContent();
      const lines = buildTopDownLines(tc.items);
      const halamanCetak = footerOf(lines);
      const rowsBefore = rows.length;

      for (const line of lines) {
        if (isPageFooter(line.text)) continue;

        const cols = parseLineColumns(line);
        const sec = detectSection(cols);
        if (sec === "END") {
          if (current) {
            flushSectionBuffer(current, current._activeSection, current._sectionBuf);
            current._activeSection = null;
            current._sectionBuf = [];
            current._collectingHeader = false;
            if (current.komponen.length > 0) rows.push(finalize(current));
            current = null;
          }
          continue;
        }
        if (sec) {
          if (current) {
            flushSectionBuffer(current, current._activeSection, current._sectionBuf);
            current._activeSection = sec;
            current._sectionBuf = [];
            current._collectingHeader = false;
          }
          continue;
        }

        // Deteksi kode pekerjaan di margin kiri (x < 130 biasanya kode seperti 2.2.1.5.1)
        const firstToken = line.items[0];
        const mKode = firstToken && firstToken.x < 130 ? cols.text.match(KODE_PEKERJAAN_RE) : null;
        if (mKode && !current?._activeSection) {
          // Mulai kandidat pekerjaan baru
          if (current) {
            if (current.komponen.length > 0) rows.push(finalize(current));
            current = null;
          }
          current = {
            kodePekerjaan: mKode[1],
            uraianPekerjaan: "",
            satuanPekerjaan: null,
            halaman: halamanCetak,
            halamanPdf: p,
            sumber: SUMBER,
            tahun: TAHUN,
            komponen: [],
            needs_review: false,
            alasanNeedsReview: [],
            rawText: "",
            _headerLines: mKode[2] ? [mKode[2]] : [],
            _collectingHeader: true,
            _activeSection: null,
            _sectionBuf: [],
          };
          continue;
        }

        // Jika masih di dalam section (kadang kode pekerjaan baru muncul tepat setelah Jumlah Harga Bahan/Alat tanpa baris D/E/F)
        if (mKode && current?._activeSection && !/^\d+\.\d+\.\d+\)?/.test(mKode[2] || "")) {
          // Pastikan bukan referensi Permen di tengah paragraf
          if (firstToken.x < 92 && !/Lihat\s+Permen/i.test(cols.text)) {
            if (current.komponen.length > 0) rows.push(finalize(current));
            current = {
              kodePekerjaan: mKode[1],
              uraianPekerjaan: "",
              satuanPekerjaan: null,
              halaman: halamanCetak,
              halamanPdf: p,
              sumber: SUMBER,
              tahun: TAHUN,
              komponen: [],
              needs_review: false,
              alasanNeedsReview: [],
              rawText: "",
              _headerLines: mKode[2] ? [mKode[2]] : [],
              _collectingHeader: true,
              _activeSection: null,
              _sectionBuf: [],
            };
            continue;
          }
        }

        if (!current) continue;

        if (isTableChrome(cols.text)) {
          if (/^No\s+Uraian\s+Kode/i.test(cols.text)) {
            current._collectingHeader = false;
          }
          continue;
        }

        if (current._collectingHeader) {
          current._headerLines.push(cols.text);
          continue;
        }

        if (current._activeSection) {
          current._sectionBuf.push(cols);
        }
      }

      if (rows.length > rowsBefore) pagesWithTable++;
      if (p % 300 === 0) process.stderr.write(`  halaman ${p}/${total} (baris ${rows.length})\r`);
    } catch (e) {
      process.stderr.write(`  halaman ${p}: ERROR ${e.message}\n`);
    }
  }

  if (current && current.komponen.length > 0) rows.push(finalize(current));

  const valid = rows.filter((r) => !r.needs_review);
  const jenisCounts = { tenaga: 0, bahan: 0, alat: 0 };
  for (const r of rows) for (const c of r.komponen) jenisCounts[c.jenis] = (jenisCounts[c.jenis] || 0) + 1;

  const out = {
    generatedAt: "2026-12-02",
    sumber: SUMBER,
    tahun: TAHUN,
    fileSumber: "se-47-2026-10904.pdf",
    totalBaris: rows.length,
    terdeteksiValid: valid.length,
    needsReview: rows.length - valid.length,
    halamanDenganTabel: pagesWithTable,
    ringkasanKomponen: jenisCounts,
    baris: rows,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify({
    totalBaris: out.totalBaris,
    valid: out.terdeteksiValid,
    needsReview: out.needsReview,
    halamanDenganTabel: pagesWithTable,
    ringkasanKomponen: jenisCounts,
    output: OUT,
  }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
