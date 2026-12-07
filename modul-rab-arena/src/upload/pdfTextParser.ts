/**
 * PDF text-to-RAB parser supporting multi-column text layouts, pdfjs-dist
 * positioned text items, wrapped descriptions, Rekapitulasi separation,
 * and automatic OCR fallback when text density indicates a scanned PDF.
 * Zero external runtime dependencies.
 */

import { canonicalJsonStringify, sha256BytesHex, sha256Hex } from "./sha256";
import { classifySummaryKind } from "./tableExtractor";
import type {
  CorpusDocType,
  OcrProvider,
  ParsedRabDocument,
  ParsedRabRow,
  ParsedSummaryRow,
  PdfPageText,
  UploadFileFormat,
} from "./types";
import { isKnownUnitToken, normalizeUnit, parseIndonesianNumber, type ParseNumberOptions } from "./units";

export interface ParsePdfOptions {
  fileName?: string;
  ocrProvider?: OcrProvider;
  minCharsPerPage?: number;
  pdfBuffer?: ArrayBuffer | Uint8Array;
  pageImages?: Record<number, ArrayBuffer | Uint8Array> | Map<number, ArrayBuffer | Uint8Array>;
  fileSizeBytes?: number;
  fileSha256?: string;
  docType?: CorpusDocType;
  parsedAt?: string;
}

const DEFAULT_MIN_CHARS_PER_PAGE = 80;

function reconstructLinesFromItems(
  items: NonNullable<PdfPageText["items"]>,
): string[] {
  const rows: { y: number; parts: { x: number; text: string }[] }[] = [];
  for (const it of items) {
    if (!it || typeof it.text !== "string" || !it.text.trim()) continue;
    const x = Number(it.x ?? 0);
    const y = Number(it.y ?? 0);
    const bucket = rows.find((r) => Math.abs(r.y - y) <= 2.5);
    if (bucket) {
      bucket.parts.push({ x, text: it.text });
    } else {
      rows.push({ y, parts: [{ x, text: it.text }] });
    }
  }
  rows.sort((a, b) => b.y - a.y);
  return rows
    .map((r) =>
      r.parts
        .sort((a, b) => a.x - b.x)
        .map((p) => p.text.trim())
        .filter(Boolean)
        .join(" "),
    )
    .filter(Boolean);
}

function getPageLines(page: PdfPageText): string[] {
  if (page.lines && page.lines.length > 0) {
    return page.lines.map((l) => l.trim()).filter(Boolean);
  }
  if (page.items && page.items.length > 0) {
    return reconstructLinesFromItems(page.items);
  }
  return (page.text ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function countPageNonWsChars(page: PdfPageText): number {
  if (page.text && page.text.trim().length > 0) {
    return page.text.replace(/\s+/g, "").length;
  }
  return getPageLines(page).join("").replace(/\s+/g, "").length;
}

function getImageForPage(
  pageImages: ParsePdfOptions["pageImages"],
  pageNumber: number,
): ArrayBuffer | Uint8Array | undefined {
  if (!pageImages) return undefined;
  if (pageImages instanceof Map) {
    return pageImages.get(pageNumber);
  }
  return pageImages[pageNumber];
}

function preprocessPageLines(rawLines: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    let line = rawLines[i].replace(/\s+/g, " ").trim();
    if (!line) continue;

    // Handle PDF superscript "2" / "3" extracted on its own line immediately above "M ..."
    if ((line === "2" || line === "3") && i + 1 < rawLines.length) {
      const next = rawLines[i + 1].replace(/\s+/g, " ").trim();
      if (/\bM\s+(?=\d)/i.test(next)) {
        const sup = line === "2" ? "M²" : "M³";
        out.push(next.replace(/\bM(\s+(?=\d))/i, `${sup}$1`));
        i++;
        continue;
      }
    }

    // Merge PDF kerning spaces around thousands dots (e.g. `41 . 972 . 611` -> `41.972.611`)
    line = line
      .replace(/(\d)\s+\.\s+(\d{3})/g, "$1.$2")
      .replace(/(\d)\s+\.\s+(\d{3})/g, "$1.$2");

    out.push(line);
  }
  return out;
}

function detectPdfLocale(lines: string[]): ParseNumberOptions {
  let enHits = 0;
  let idHits = 0;
  for (const line of lines) {
    const enMatches = line.match(/\b\d{1,3}(?:,\d{3})+\.\d{1,2}\b/g);
    if (enMatches) enHits += enMatches.length;
    const idMatches = line.match(/\b\d{1,3}(?:\.\d{3})+(?:,\d+)?\b/g);
    if (idMatches) idHits += idMatches.length;
  }
  return { localeHint: enHits > idHits ? "en" : "id" };
}

function isNoiseOrJournalLine(line: string): boolean {
  if (/^\d{1,4}$/.test(line)) return true;
  if (/^[-=_*.\s]{3,}$/.test(line)) return true;

  // Generic academic/journal running headers & citation lines (ISSN, Vol/No, Author1, Author2 / JOURNAL)
  if (/\b(?:e-?issn|p-?issn|issn)\s*[:\-]/i.test(line)) return true;
  if (/\bvol(?:ume)?\.?\s*\d+.*\bno(?:mor)?\.?\s*\d+/i.test(line)) return true;
  if (/^(?:\d+\s+)?[A-Za-z.\s]+,\s*[A-Za-z.\s]+(?:,\s*[A-Za-z.\s]+)*\/\s*[A-Z]{2,}(?:\s+\d+)?$/.test(line)) {
    return true;
  }

  // Generic RAB table header / multi-row sub-header lines (no monetary values)
  const hasCurrencyOrDecimalNumber = /\d+[.,]\d{2,}|\d{1,3}(?:[.,]\d{3})+/.test(line);
  if (!hasCurrencyOrDecimalNumber) {
    if (
      /^(?:no\.?\s+)?(?:uraian(?:\s+pekerjaan)?|jenis\s+pekerjaan|item\s+pekerjaan)\b.*\b(?:satuan|sat|volume|vulume|kuantitas|qty|harga|jumlah|total)\b/i.test(
        line,
      )
    ) {
      return true;
    }
    if (
      /^(?:harga\s+jumlah\s+harga|kuantit\w*\s+harga\s+jumlah|\(rp\)\s*\(rp\)|(?:[a-z]{1,8}\s+)?satuan\s*\((?:rp|idr)\))/i.test(
        line,
      )
    ) {
      return true;
    }
  }

  return false;
}

function isNonRabSectionStart(line: string): boolean {
  const compact = line.replace(/\s+/g, " ").trim();
  // Closing report/paper sections
  if (/^(?:\d+\s*\.\s*\d*\s+)?(?:daftar\s+pustaka|referensi|kesimpulan|saran|lampiran|ucapan\s+terima\s*kasih)\b/i.test(compact)) {
    return true;
  }
  // Resource/material quantity schedules (non-priced) or financial/investment evaluation tables
  if (
    /\b(?:analis\s*is|analisa)\s+kebutuhan\s+(?:material|bahan|tenaga)\b/i.test(compact) ||
    /\b(?:total|daftar)\s+kebutuhan\s+(?:material|bahan)\b/i.test(compact) ||
    /\b(?:benefit\s+cost\s+ratio|net\s+present\s+value|internal\s+rate\s+of\s+return|payback\s+period|evaluasi\s+ekonomi)\b/i.test(
      compact,
    )
  ) {
    return true;
  }
  // Non-RAB table column header (e.g. material koefisien/volume or BCR/year schedule without unit+price)
  if (
    /\bkoefisien\b/i.test(compact) &&
    /\b(?:bahan|material)\b/i.test(compact) &&
    !/\bharga\b/i.test(compact)
  ) {
    return true;
  }
  if (/\b(?:benefit|skenario)\b/i.test(compact) && /\b(?:bcr|cost)\b/i.test(compact)) {
    return true;
  }
  return false;
}

function isRabSectionResume(line: string): boolean {
  return /^(?:tabel\s+\d+\s*[.:]?\s*)?(?:rencana\s+anggaran\s+biaya|rekapitulasi\b|bill\s+of\s+quantities)/i.test(
    line,
  );
}

interface ParsedItemTokens {
  kode?: string;
  uraian: string;
  satuan: string;
  volume?: number;
  hargaSatuan?: number;
  jumlah?: number;
  warnings: string[];
}

function stripKodeFromUraian(raw: string): { kode?: string; uraian: string } {
  const t = raw.trim();
  if (t.startsWith("- ")) {
    return { uraian: t.slice(2).trim() };
  }
  const m = t.match(/^(\d+(?:\.\d+)*|[a-zA-Z])\.\s+(.+)$/);
  if (m) {
    return { kode: m[1], uraian: m[2].trim() };
  }
  const spaceNum = t.match(/^(\d+(?:\.\d+)*)\s+([A-Z].+)$/);
  if (spaceNum) {
    return { kode: spaceNum[1], uraian: spaceNum[2].trim() };
  }
  return { uraian: t };
}

function stripCurrencyTokens(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (/^(?:rp\.?|idr)$/i.test(tok) && i + 1 < tokens.length) {
      continue;
    }
    const stripped = tok.replace(/^(?:rp\.?|idr)/i, "");
    out.push(stripped || tok);
  }
  return out;
}

function tryParseItemLine(line: string, numOpts: ParseNumberOptions): ParsedItemTokens | null {
  const rawTokens = stripCurrencyTokens(line.split(/\s+/).filter(Boolean));
  if (rawTokens.length < 4) return null;

  // Collect trailing numeric tokens from right to left
  const trailingNums: number[] = [];
  let splitIdx = rawTokens.length;
  for (let i = rawTokens.length - 1; i >= 0; i--) {
    const n = parseIndonesianNumber(rawTokens[i], numOpts);
    if (n !== null) {
      trailingNums.unshift(n);
      splitIdx = i;
    } else {
      break;
    }
  }

  if (trailingNums.length < 2) return null;

  // Check unit token(s) immediately before trailing numbers
  const beforeNumTokens = rawTokens.slice(0, splitIdx);
  if (beforeNumTokens.length < 2) return null;

  let unitLen = 0;
  let unitRaw = "";
  if (beforeNumTokens.length >= 3) {
    const twoWord = `${beforeNumTokens[beforeNumTokens.length - 2]} ${beforeNumTokens[beforeNumTokens.length - 1]}`;
    if (isKnownUnitToken(twoWord)) {
      unitLen = 2;
      unitRaw = twoWord;
    }
  }
  if (unitLen === 0) {
    const oneWord = beforeNumTokens[beforeNumTokens.length - 1];
    if (isKnownUnitToken(oneWord)) {
      unitLen = 1;
      unitRaw = oneWord;
    }
  }

  if (unitLen === 0) return null;

  const leftOfUnit = beforeNumTokens.slice(0, beforeNumTokens.length - unitLen);
  if (leftOfUnit.length === 0) return null;

  let volume: number | undefined;
  let hargaSatuan: number | undefined;
  let jumlah: number | undefined;
  let uraianTokens = leftOfUnit;
  const warnings: string[] = [];

  if (trailingNums.length >= 3) {
    // Pattern A: Uraian | Satuan | Vol | Harga | Jumlah (or 6 cols dual-scenario: pick first 3)
    volume = trailingNums[0];
    hargaSatuan = trailingNums[1];
    jumlah = trailingNums[2];
  } else {
    // trailingNums.length === 2: check Pattern B (Uraian | Vol | Satuan | Harga | Jumlah)
    const lastLeft = leftOfUnit[leftOfUnit.length - 1];
    const prevLeft = leftOfUnit.length >= 2 ? leftOfUnit[leftOfUnit.length - 2] : "";
    const candidateVol = parseIndonesianNumber(lastLeft, numOpts);

    const looksLikeDimensionOrCode =
      /^(?:ø|Ø|no\.?|type|camp\.?|k-?|t=|h=)$/i.test(prevLeft) || leftOfUnit.length === 1;

    if (candidateVol !== null && !looksLikeDimensionOrCode) {
      const expectedWithVol = candidateVol * trailingNums[0];
      const expectedDirect = trailingNums[1];
      const arithmeticClose =
        expectedDirect === 0
          ? candidateVol === 0
          : Math.abs(expectedDirect - expectedWithVol) <= Math.max(25, Math.abs(expectedDirect) * 0.03);

      if (arithmeticClose || !/[a-zA-Z]/.test(lastLeft)) {
        volume = candidateVol;
        hargaSatuan = trailingNums[0];
        jumlah = trailingNums[1];
        uraianTokens = leftOfUnit.slice(0, -1);
      } else {
        hargaSatuan = trailingNums[0];
        jumlah = trailingNums[1];
      }
    } else {
      // Missing volume (e.g. `1. Pek. Pasangan keramik 30/30 M² 121,012.00 0.00`)
      hargaSatuan = trailingNums[0];
      jumlah = trailingNums[1];
    }
  }

  const rawUraian = uraianTokens.join(" ").trim();
  if (!/[a-zA-Z]{2,}/.test(rawUraian)) return null;

  // Guard: never match summary lines as items
  if (
    classifySummaryKind(rawUraian, {
      hasUnit: false,
      hasVolume: false,
      hasUnitPrice: false,
      hasAmount: true,
    })
  ) {
    return null;
  }

  // Guard: distinguish Material Needs / Koefisien tables (`koef * vol = total` with huge/tiny numbers is valid only if unit+3 numbers or 2 numbers matching price)
  if (volume !== undefined && hargaSatuan !== undefined && jumlah !== undefined) {
    const expected = volume * hargaSatuan;
    const diff = Math.abs(jumlah - expected);
    if (diff > Math.max(10, Math.abs(expected) * 0.01)) {
      warnings.push(
        `Ketidakcocokan aritmetika pada "${rawUraian}": ${volume} × ${hargaSatuan} = ${Math.round(expected)}, tertulis ${jumlah}.`,
      );
    }
  }

  const { kode, uraian } = stripKodeFromUraian(rawUraian);
  if (!/[a-zA-Z]{2,}/.test(uraian)) return null;

  return {
    kode,
    uraian,
    satuan: normalizeUnit(unitRaw),
    volume,
    hargaSatuan,
    jumlah,
    warnings,
  };
}

function tryParseSummaryOrSection(
  line: string,
  numOpts: ParseNumberOptions,
  inRekapSection: boolean,
  priorSubtotalsCount: number,
  priorItemsSum: number,
): {
  kind: "subtotal" | "overhead" | "ppn" | "grand_total" | "section_header";
  kode?: string;
  label: string;
  amount?: number;
  percent?: number;
} | null {
  const tokens = stripCurrencyTokens(line.split(/\s+/).filter(Boolean));
  if (tokens.length === 0) return null;

  // Strip up to 2 trailing monetary values (handles dual-column comparative tables),
  // without swallowing label indices such as "SUBTOTAL 1", "LANTAI 1", or "TYPE 1".
  const trailingNums: number[] = [];
  let splitIdx = tokens.length;
  for (let i = tokens.length - 1; i >= 0; i--) {
    const rawTok = tokens[i];
    const n = parseIndonesianNumber(rawTok, numOpts);
    if (n === null) break;

    const prevWord = i > 0 ? tokens[i - 1] : "";
    if (/^(?:lantai|type|tipe|tahap|kelas|tingkat|bab|tabel|paket)$/i.test(prevWord) && n < 100) {
      break;
    }
    if (trailingNums.length > 0 && /^\d{1,2}$/.test(rawTok) && n < 100) {
      break;
    }
    if (trailingNums.length >= 2) break;

    trailingNums.unshift(n);
    splitIdx = i;
  }

  const labelPart = tokens.slice(0, splitIdx).join(" ").trim();
  const amount = trailingNums.length > 0 ? trailingNums[0] : undefined;

  if (!labelPart || !/[a-zA-Z]{2,}/.test(labelPart)) {
    return null;
  }

  const summaryKind = classifySummaryKind(labelPart, {
    hasUnit: false,
    hasVolume: false,
    hasUnitPrice: false,
    hasAmount: amount !== undefined,
    inRekapSection,
    priorSubtotalsCount,
    priorItemsSum,
    amount: amount ?? null,
  });

  if (summaryKind) {
    const pctMatch = labelPart.match(/(\d+(?:[.,]\d+)?)\s*%/);
    const percent = pctMatch ? (parseIndonesianNumber(pctMatch[1]) ?? undefined) : undefined;
    return {
      kind: summaryKind,
      label: labelPart,
      amount,
      percent,
    };
  }

  // Section header check (e.g. `IV PEKERJAAN ARSITEKTUR 246,628,715.36`, `IV.A Pekerjaan Paket IV.A`, `1 Pekerjaan Dinding`, `1.1. Pondasi`)
  const isSectionPattern =
    /^(?:[IVXLC]+(?:\.[A-Z0-9]+)*)\s*[.)]?\s+[A-Z]/i.test(labelPart) ||
    /^(?:[A-Z])\s+[A-Z]{2,}/.test(labelPart) ||
    /^\d+(?:\.\d+)*\.?\s+(?:pekerjaan|pek\.?|pondasi|sloof|kolom|balok|plat|atap|dinding|lantai|plafond?|pintu|kuzen|cat|type)\b/i.test(
      labelPart,
    ) ||
    (labelPart === labelPart.toUpperCase() && /[A-Z]{4,}/.test(labelPart) && /\bPEKERJAAN\b/i.test(labelPart));

  if (isSectionPattern && !inRekapSection && labelPart.length <= 110) {
    const { kode, uraian } = stripKodeFromUraian(labelPart);
    return {
      kind: "section_header",
      kode,
      label: uraian || labelPart,
      amount,
    };
  }

  return null;
}

function isContinuationFragment(line: string): boolean {
  if (line.length > 60) return false;
  if (/\d{3,}/.test(line)) return false;
  if (/^[IVXLC]+\.\s+/i.test(line)) return false;
  if (/^(?:\d+(?:\.\d+)*|[a-z])\.\s+/i.test(line)) return false;
  if (/^-\s+/.test(line)) return false;
  if (/^(?:tabel|gambar|catatan|terbilang|total|subtotal|ppn|profit|grand)/i.test(line)) return false;
  // Typically lowercase continuation words like "menerus dengan angkur", "triplek", "besi ulir"
  return /^[a-z0-9(\/]/i.test(line) && !/[.:;]$/.test(line);
}

/**
 * Parse extracted PDF page texts into a structured `ParsedRabDocument`.
 * Automatically invokes `ocrProvider` if average non-whitespace characters
 * per page falls below `minCharsPerPage` (default 80), or marks `requiresOcr`
 * in metadata + warnings when unavailable.
 */
export async function parsePdfPages(
  pages: PdfPageText[],
  options?: ParsePdfOptions,
): Promise<ParsedRabDocument> {
  const fileName = options?.fileName ?? "uploaded.pdf";
  const minCharsPerPage = options?.minCharsPerPage ?? DEFAULT_MIN_CHARS_PER_PAGE;
  const warnings: string[] = [];
  let fileFormat: UploadFileFormat = "pdf";
  let requiresOcr = false;

  const pageCharCounts = pages.map(countPageNonWsChars);
  const totalNonWs = pageCharCounts.reduce((a, b) => a + b, 0);
  const avgCharsPerPage = pages.length > 0 ? totalNonWs / pages.length : 0;

  let workingPages = pages;

  if (pages.length > 0 && avgCharsPerPage < minCharsPerPage) {
    const provider = options?.ocrProvider;
    const providerAvailable = provider ? await provider.isAvailable() : false;

    if (provider && providerAvailable) {
      let ocrPages: PdfPageText[] | null = null;
      try {
        if (provider.extractPdfPages) {
          ocrPages = await provider.extractPdfPages(options?.pdfBuffer ?? new Uint8Array(0));
        } else if (options?.pageImages) {
          const rebuilt: PdfPageText[] = [];
          for (const p of pages) {
            const img = getImageForPage(options.pageImages, p.pageNumber);
            if (img) {
              const res = await provider.extractTextFromImage(img);
              rebuilt.push({
                pageNumber: p.pageNumber,
                text: res.text,
                lines: res.lines,
                hasEmbeddedText: false,
                ocrUsed: true,
                confidence: res.confidence,
              });
            } else {
              rebuilt.push(p);
            }
          }
          ocrPages = rebuilt;
        }
      } catch (err) {
        warnings.push(
          `OCR gagal dijalankan (${provider.name}): ${err instanceof Error ? err.message : String(err)}`,
        );
      }

      if (ocrPages && ocrPages.some((p) => countPageNonWsChars(p) >= 10)) {
        workingPages = ocrPages;
        fileFormat = "pdf_ocr";
      } else {
        requiresOcr = true;
        warnings.push(
          `PDF terdeteksi sebagai hasil pindai/gambar (rata-rata ${Math.round(avgCharsPerPage)} karakter/halaman < ${minCharsPerPage}); hasil OCR kosong dan memerlukan pemrosesan manual.`,
        );
      }
    } else {
      requiresOcr = true;
      warnings.push(
        `PDF terdeteksi sebagai hasil pindai/gambar (rata-rata ${Math.round(avgCharsPerPage)} karakter/halaman < ${minCharsPerPage}) dan memerlukan OCR.`,
      );
    }
  } else if (pages.some((p) => p.ocrUsed)) {
    fileFormat = "pdf_ocr";
  }

  // Flag individual low-text / image-only pages even when overall document has text
  const lowTextPages: number[] = [];
  for (let idx = 0; idx < workingPages.length; idx++) {
    const cnt = countPageNonWsChars(workingPages[idx]);
    if (cnt < minCharsPerPage) {
      lowTextPages.push(workingPages[idx].pageNumber);
    }
  }
  if (lowTextPages.length > 0 && !requiresOcr) {
    warnings.push(
      `Halaman dengan teks minim (< ${minCharsPerPage} karakter non-spasi, kemungkinan berisi tabel gambar/scan): halaman ${lowTextPages.join(", ")}.`,
    );
  }

  const allPreprocessedLines: { pageNumber: number; line: string }[] = [];
  for (const page of workingPages) {
    const rawLines = getPageLines(page);
    const cleaned = preprocessPageLines(rawLines);
    for (const line of cleaned) {
      allPreprocessedLines.push({ pageNumber: page.pageNumber, line });
    }
  }

  const numOpts = detectPdfLocale(allPreprocessedLines.map((x) => x.line));

  const rows: ParsedRabRow[] = [];
  const summaries: ParsedSummaryRow[] = [];
  let computedItemsSum = 0;
  let currentPaketHint: string | undefined;
  let inRekapSection = false;
  let inNonRabSection = false;
  let rowCounter = 0;
  let arithmeticWarningCount = 0;

  for (let i = 0; i < allPreprocessedLines.length; i++) {
    const { pageNumber, line } = allPreprocessedLines[i];
    if (isNoiseOrJournalLine(line)) continue;

    if (isRabSectionResume(line)) {
      inNonRabSection = false;
      if (/rekapitulasi/i.test(line)) {
        inRekapSection = true;
      }
      rows.push({
        rowIndex: rowCounter++,
        sourcePage: pageNumber,
        kind: "section_header",
        uraian: line,
        rawCells: [line],
        rawText: line,
        parseConfidence: 0.9,
      });
      continue;
    }

    if (isNonRabSectionStart(line)) {
      inNonRabSection = true;
      inRekapSection = false;
      continue;
    }
    // Exit Rekapitulasi if a numbered narrative/section heading starts a different section
    if (inRekapSection && /^\d+\s*\.\s*\d+\s+[A-Z]/.test(line) && !/\b(?:rekapitulasi|rencana\s+anggaran|rab)\b/i.test(line)) {
      inRekapSection = false;
    }
    if (inNonRabSection) continue;

    // 1. Try summary or section header first? Wait: check summary BEFORE item, and item BEFORE section header!
    const summaryFirst = tryParseSummaryOrSection(
      line,
      numOpts,
      inRekapSection,
      summaries.filter((s) => s.kind === "subtotal").length,
      computedItemsSum,
    );
    if (summaryFirst && summaryFirst.kind !== "section_header") {
      const idx = rowCounter++;
      rows.push({
        rowIndex: idx,
        sourcePage: pageNumber,
        kind: summaryFirst.kind,
        uraian: summaryFirst.label,
        jumlah: summaryFirst.amount,
        paketHint: currentPaketHint,
        rawCells: [line],
        rawText: line,
        parseConfidence: 0.93,
      });
      if (summaryFirst.amount !== undefined) {
        summaries.push({
          rowIndex: idx,
          kind: summaryFirst.kind,
          label: summaryFirst.label,
          paketHint: currentPaketHint,
          percent: summaryFirst.percent,
          amount: summaryFirst.amount,
          rawCells: [line],
        });
      }
      continue;
    }

    // 2. Try structured RAB item line
    if (!inRekapSection) {
      const item = tryParseItemLine(line, numOpts);
      if (item) {
        // Check if next line is a wrapped uraian continuation
        if (i + 1 < allPreprocessedLines.length) {
          const nextEntry = allPreprocessedLines[i + 1];
          if (
            nextEntry.pageNumber === pageNumber &&
            !isNoiseOrJournalLine(nextEntry.line) &&
            !tryParseItemLine(nextEntry.line, numOpts) &&
            !tryParseSummaryOrSection(
              nextEntry.line,
              numOpts,
              inRekapSection,
              summaries.filter((s) => s.kind === "subtotal").length,
              computedItemsSum,
            ) &&
            isContinuationFragment(nextEntry.line)
          ) {
            item.uraian = `${item.uraian} ${nextEntry.line}`.trim();
            i++;
          }
        }

        const idx = rowCounter++;
        let arithmeticValid: boolean | undefined;
        let arithmeticDiff: number | undefined;
        if (item.volume !== undefined && item.hargaSatuan !== undefined && item.jumlah !== undefined) {
          const expected = item.volume * item.hargaSatuan;
          arithmeticDiff = Math.round((item.jumlah - expected) * 100) / 100;
          arithmeticValid = Math.abs(arithmeticDiff) <= Math.max(10, Math.abs(expected) * 0.01);
          if (!arithmeticValid) arithmeticWarningCount++;
        }
        for (const w of item.warnings) warnings.push(w);

        computedItemsSum += item.jumlah ?? 0;

        rows.push({
          rowIndex: idx,
          sourcePage: pageNumber,
          kind: "item",
          kode: item.kode,
          uraian: item.uraian,
          satuan: item.satuan,
          volume: item.volume,
          hargaSatuan: item.hargaSatuan,
          jumlah: item.jumlah,
          paketHint: currentPaketHint,
          rawCells: [line],
          rawText: line,
          arithmeticValid,
          arithmeticDiff,
          parseConfidence: item.volume !== undefined ? 0.94 : 0.82,
          warnings: item.warnings.length > 0 ? item.warnings : undefined,
        });
        continue;
      }
    }

    // 3. Section header
    if (summaryFirst && summaryFirst.kind === "section_header") {
      currentPaketHint = summaryFirst.label;
      rows.push({
        rowIndex: rowCounter++,
        sourcePage: pageNumber,
        kind: "section_header",
        kode: summaryFirst.kode,
        uraian: summaryFirst.label,
        jumlah: summaryFirst.amount,
        paketHint: summaryFirst.label,
        rawCells: [line],
        rawText: line,
        parseConfidence: 0.9,
      });
      continue;
    }

    // 4. Explicit note lines
    if (/^(?:terbilang|catatan|keterangan|nb|sumber|note)\s*[:\-]/i.test(line)) {
      rows.push({
        rowIndex: rowCounter++,
        sourcePage: pageNumber,
        kind: "note",
        uraian: line,
        rawCells: [line],
        rawText: line,
        parseConfidence: 0.85,
      });
    }
  }

  computedItemsSum = Math.round(computedItemsSum * 100) / 100;

  // Derive declaredTotals
  const explicitDocSubtotal =
    summaries.find(
      (s) =>
        s.kind === "subtotal" &&
        /^(?:[A-Z]\s+)?(?:sub\s*-?\s*total(?:\s*1)?|biaya\s+pembangunan(?:\s+rumah)?|biaya\s+langsung)\s*:?$/i.test(
          s.label.trim(),
        ),
    ) ??
    summaries.find(
      (s) =>
        s.kind === "subtotal" &&
        /\b(?:sub\s*-?\s*total\s*1|biaya\s+pembangunan(?:\s+rumah)?|biaya\s+langsung)\b/i.test(s.label),
    );
  const allSubtotals = summaries.filter((s) => s.kind === "subtotal");
  const declaredSubtotal =
    explicitDocSubtotal?.amount ?? (allSubtotals.length === 1 ? allSubtotals[0].amount : undefined);

  const overheadRows = summaries.filter((s) => s.kind === "overhead");
  const declaredOverhead =
    overheadRows.length > 0 ? overheadRows.reduce((acc, s) => acc + s.amount, 0) : undefined;

  const ppnRows = summaries.filter((s) => s.kind === "ppn");
  const declaredPpn = ppnRows.length > 0 ? ppnRows.reduce((acc, s) => acc + s.amount, 0) : undefined;

  const grandRows = summaries.filter((s) => s.kind === "grand_total");
  const primaryGrand =
    grandRows.find(
      (s) =>
        !/\b(?:dibulatkan|pembulatan|nilai\s+kontrak)\b/i.test(s.label) &&
        /\b(?:grand\s*-?\s*total|total\s+(?:biaya(?:\s+pembangunan)?|keseluruhan|akhir|anggaran|rab))\b|^TOTAL$/i.test(
          s.label.trim(),
        ),
    ) ??
    grandRows.find((s) => !/\b(?:dibulatkan|pembulatan|nilai\s+kontrak)\b/i.test(s.label)) ??
    grandRows.find((s) => !/\b(?:dibulatkan|pembulatan)\b/i.test(s.label));
  const declaredGrandTotal = primaryGrand?.amount ?? grandRows[0]?.amount;

  const subtotalBaseline =
    declaredSubtotal ??
    (declaredOverhead === undefined && declaredPpn === undefined ? declaredGrandTotal : undefined);
  let subtotalPctDiff: number | undefined;
  if (subtotalBaseline !== undefined && subtotalBaseline > 0 && computedItemsSum > 0) {
    subtotalPctDiff = Math.round((Math.abs(computedItemsSum - subtotalBaseline) / subtotalBaseline) * 10000) / 100;
  }

  const fileSha256 =
    options?.fileSha256 ??
    (options?.pdfBuffer
      ? sha256BytesHex(
          options.pdfBuffer instanceof Uint8Array
            ? options.pdfBuffer
            : new Uint8Array(options.pdfBuffer),
        )
      : sha256Hex(canonicalJsonStringify(workingPages.map((p) => p.text))));

  const metadata: Record<string, string> = {
    avgCharsPerPage: String(Math.round(avgCharsPerPage)),
    arithmeticWarnings: String(arithmeticWarningCount),
    ...(subtotalPctDiff !== undefined ? { subtotalPctDiff: String(subtotalPctDiff) } : {}),
    ...(requiresOcr ? { requiresOcr: "true" } : {}),
    ...(lowTextPages.length > 0 ? { lowTextPages: lowTextPages.join(",") } : {}),
    ...(fileFormat === "pdf_ocr" && options?.ocrProvider ? { ocrProvider: options.ocrProvider.name } : {}),
  };

  return {
    id: `rab-${fileSha256.slice(0, 12)}`,
    fileName,
    fileFormat,
    fileSizeBytes: options?.fileSizeBytes ?? options?.pdfBuffer?.byteLength ?? 0,
    fileSha256,
    parsedAt: options?.parsedAt ?? new Date().toISOString(),
    docType: options?.docType,
    pageCount: workingPages.length,
    rows,
    summaries,
    declaredSubtotal,
    declaredOverhead,
    declaredPpn,
    declaredGrandTotal,
    computedItemsSum,
    currency: "IDR",
    metadata,
    warnings,
  };
}
