/**
 * Grid-to-RAB extractor with flexible column header detection,
 * Indonesian row classification, arithmetic validation, and strict
 * anti-double-counting guarantees.
 * Zero external runtime dependencies.
 */

import { canonicalJsonStringify, sha256Hex } from "./sha256";
import type {
  CorpusDocType,
  ParsedRabDocument,
  ParsedRabRow,
  ParsedRowKind,
  ParsedSummaryRow,
  UploadFileFormat,
} from "./types";
import { isKnownUnitToken, normalizeUnit, parseIndonesianNumber, type ParseNumberOptions } from "./units";

export interface ColumnMapping {
  no?: number;
  kode?: number;
  uraian: number;
  satuan?: number;
  volume?: number;
  hargaSatuan?: number;
  jumlah?: number;
  paket?: number;
}

export interface HeaderDetectionResult {
  headerRowIndex: number;
  dataStartRowIndex: number;
  columns: ColumnMapping;
  score: number;
}

export interface ExtractRabMeta {
  fileName: string;
  format?: UploadFileFormat;
  fileFormat?: UploadFileFormat;
  parseMethod?: string;
  fileSizeBytes?: number;
  fileSha256?: string;
  docType?: CorpusDocType;
  sheetNames?: string[];
  selectedSheet?: string;
  pageCount?: number;
  warnings?: string[];
  requiresOcr?: boolean;
  metadata?: Record<string, string>;
  parsedAt?: string;
  sourcePageByRow?: number[];
}

type SummaryKind = Extract<ParsedRowKind, "subtotal" | "overhead" | "ppn" | "grand_total">;

const ROMAN_PREFIX_RE = /^(?:[IVXLC]+)\s*[.)\-:]?\s+/i;
const SECTION_NUM_PREFIX_RE = /^(?:\d+(?:\.\d+)*|[A-Z])\s*[.)\-:]\s+/;

function cleanHeaderCell(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\((?:rp|idr|usd|%)\)/gi, "")
    .replace(/[^a-z0-9\s./]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchHeaderRole(cell: string): keyof ColumnMapping | null {
  const c = cleanHeaderCell(cell);
  if (!c) return null;

  if (/^(?:no\.?|nomor|nmr|item\s*no\.?|urut)$/.test(c)) return "no";
  if (/^(?:kode|kd|kode\s*ahsp|kode\s*item|kode\s*pekerjaan|analisa)$/.test(c)) return "kode";
  if (/^(?:paket|divisi|kelompok|bagian)$/.test(c)) return "paket";
  if (
    /^(?:uraian(?:\s+pekerjaan)?|jenis\s+pekerjaan|item\s+pekerjaan|nama\s+pekerjaan|pekerjaan|deskripsi|item|komponen(?:\s+pekerjaan)?)$/.test(
      c,
    )
  ) {
    return "uraian";
  }
  if (/^(?:sat\.?|satuan|unit|uom)$/.test(c)) return "satuan";
  if (/^(?:vol\.?|volume|vulume|qty|kuantitas|banyaknya)$/.test(c)) return "volume";
  if (/^(?:harga\s*satuan|h\.?\s*sat\.?|hrg\.?\s*sat(?:uan)?|harga\s*sat\.?|unit\s*price)$/.test(c)) {
    return "hargaSatuan";
  }
  if (/^(?:jumlah\s*harga|jumlah|total\s*harga|total|biaya|nilai|amount)$/.test(c)) {
    return "jumlah";
  }
  // Secondary/looser matches
  if (/\b(?:uraian|jenis\s+pekerjaan|item\s+pekerjaan)\b/.test(c) && !/\b(?:jumlah|total|harga)\b/.test(c)) {
    return "uraian";
  }
  if (/\bharga\s*satuan\b|\bh\.?\s*sat\b/.test(c)) return "hargaSatuan";
  if (/\b(?:jumlah\s*harga|total\s*harga)\b/.test(c)) return "jumlah";
  if (c === "harga") return "hargaSatuan";
  return null;
}

function isSubheaderContinuationRow(row: string[]): boolean {
  const nonEmpty = row.map((c) => cleanHeaderCell(c)).filter(Boolean);
  if (nonEmpty.length === 0) return false;
  const hasHeaderToken = nonEmpty.some((c) =>
    /\b(?:satuan|sat|harga|jumlah|total|vol|volume|qty|kuantitas|rp|idr|unit)\b/.test(c),
  );
  if (!hasHeaderToken) return false;
  return nonEmpty.every(
    (c) =>
      c.length <= 24 &&
      !/\bpekerjaan\b/.test(c) &&
      !/\d{2,}/.test(c) &&
      !/^[ivxlc]+\b/.test(c),
  );
}

/**
 * Detect the header row and column mapping in a 2D RAB table grid.
 */
export function detectHeaderRow(grid: string[][]): HeaderDetectionResult | null {
  const maxScan = Math.min(grid.length, 40);
  let best: HeaderDetectionResult | null = null;

  for (let i = 0; i < maxScan; i++) {
    const row = grid[i];
    if (!row || row.length < 2) continue;

    // Combine with row i+1 if row i+1 is a subheader row (e.g. merged "Harga / Satuan (Rp)")
    const nextRow = i + 1 < grid.length ? grid[i + 1] : undefined;
    const hasSubheader = nextRow ? isSubheaderContinuationRow(nextRow) && nextRow.some((c) => /satuan|harga|jumlah|rp/i.test(c)) : false;

    const maxCols = Math.max(row.length, hasSubheader && nextRow ? nextRow.length : 0);
    const cols: Partial<ColumnMapping> = {};
    let score = 0;

    for (let c = 0; c < maxCols; c++) {
      const top = row[c] ?? "";
      const bottom = hasSubheader && nextRow ? (nextRow[c] ?? "") : "";
      const combined = `${top} ${bottom}`.trim();

      const role = matchHeaderRole(combined) ?? matchHeaderRole(top);
      if (role && cols[role] === undefined) {
        cols[role] = c;
        score += role === "uraian" ? 15 : 10;
      }
    }

    if (cols.uraian !== undefined && (cols.jumlah !== undefined || cols.hargaSatuan !== undefined || cols.volume !== undefined)) {
      if (cols.satuan !== undefined) score += 8;
      if (cols.volume !== undefined) score += 8;
      if (cols.hargaSatuan !== undefined) score += 8;
      if (cols.jumlah !== undefined) score += 8;

      if (!best || score > best.score) {
        best = {
          headerRowIndex: i,
          dataStartRowIndex: i + (hasSubheader ? 2 : 1),
          columns: cols as ColumnMapping,
          score,
        };
      }
    }
  }

  return best;
}

function inferColumnsWithoutHeader(grid: string[][]): HeaderDetectionResult | null {
  const nonEmptyRows = grid.filter((r) => r.some((c) => c.trim().length > 0));
  if (nonEmptyRows.length === 0) return null;

  const colCount = Math.max(...nonEmptyRows.map((r) => r.length));
  if (colCount < 3) return null;

  let uraianCol = -1;
  let maxAvgTextLen = 0;
  let satuanCol: number | undefined;
  let maxUnitHits = 0;
  const numericCols: number[] = [];

  for (let c = 0; c < colCount; c++) {
    let textLenSum = 0;
    let textCount = 0;
    let unitHits = 0;
    let numHits = 0;
    let nonEmpty = 0;

    for (const r of nonEmptyRows.slice(0, 60)) {
      const val = (r[c] ?? "").trim();
      if (!val) continue;
      nonEmpty++;
      if (isKnownUnitToken(val)) {
        unitHits++;
      }
      if (parseIndonesianNumber(val) !== null) {
        numHits++;
      } else if (/[a-zA-Z]{2,}/.test(val)) {
        textLenSum += val.length;
        textCount++;
      }
    }

    if (nonEmpty === 0) continue;
    if (unitHits > maxUnitHits && unitHits >= Math.max(2, nonEmpty * 0.3)) {
      maxUnitHits = unitHits;
      satuanCol = c;
    }
    if (numHits >= Math.max(2, nonEmpty * 0.4)) {
      numericCols.push(c);
    }
    const avgLen = textCount > 0 ? textLenSum / textCount : 0;
    if (avgLen > maxAvgTextLen && c !== satuanCol) {
      maxAvgTextLen = avgLen;
      uraianCol = c;
    }
  }

  if (uraianCol < 0 || numericCols.length === 0) return null;

  const afterUraianNums = numericCols.filter((c) => c > uraianCol);
  const cols: ColumnMapping = {
    uraian: uraianCol,
    satuan: satuanCol,
  };
  if (uraianCol > 0) cols.no = 0;

  if (afterUraianNums.length >= 3) {
    cols.volume = afterUraianNums[0];
    cols.hargaSatuan = afterUraianNums[1];
    cols.jumlah = afterUraianNums[2];
  } else if (afterUraianNums.length === 2) {
    cols.hargaSatuan = afterUraianNums[0];
    cols.jumlah = afterUraianNums[1];
  } else if (afterUraianNums.length === 1) {
    cols.jumlah = afterUraianNums[0];
  }

  return {
    headerRowIndex: -1,
    dataStartRowIndex: 0,
    columns: cols,
    score: 10,
  };
}

function detectDocumentLocale(grid: string[][], cols: ColumnMapping, startRow: number): ParseNumberOptions {
  let enHits = 0;
  let idHits = 0;
  const targetCols = [cols.volume, cols.hargaSatuan, cols.jumlah].filter((c): c is number => c !== undefined);

  for (let i = startRow; i < grid.length; i++) {
    const row = grid[i];
    for (const c of targetCols) {
      const s = (row[c] ?? "").trim().replace(/\b(?:rp|idr)\b\.?/gi, "").trim();
      if (!s) continue;
      if (/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(s)) enHits++;
      else if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(s)) idHits++;
    }
  }

  return { localeHint: enHits > idHits ? "en" : "id" };
}

function extractPercent(text: string): number | undefined {
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (!m) return undefined;
  const n = parseIndonesianNumber(m[1]);
  return n !== null ? n : undefined;
}

function stripLeadingIndexForSummaryCheck(text: string): string {
  return text
    .trim()
    .replace(/^(?:\d+\.|[A-Z]\.|[IVXLC]+\.)\s+/i, "")
    .trim();
}

/**
 * Classify whether a row label represents a non-item summary row
 * (`subtotal`, `overhead`, `ppn`, or `grand_total`).
 */
export function classifySummaryKind(
  rawLabel: string,
  context?: {
    hasUnit?: boolean;
    hasVolume?: boolean;
    hasUnitPrice?: boolean;
    hasAmount?: boolean;
    inRekapSection?: boolean;
    priorSubtotalsCount?: number;
    priorItemsSum?: number;
    amount?: number | null;
  },
): SummaryKind | null {
  const label = rawLabel.trim();
  if (!label) return null;
  const stripped = stripLeadingIndexForSummaryCheck(label);
  const lower = stripped.toLowerCase();
  const fullLower = label.toLowerCase();

  const looksLikeItemWithMetrics = Boolean(context?.hasUnit && (context?.hasVolume || context?.hasUnitPrice));
  if (looksLikeItemWithMetrics) return null;

  // 1. PPN / Tax
  if (/\b(?:ppn|pajak\s+pertambahan\s+nilai|pajak\s*\(?\s*ppn\s*\)?|vat)\b/i.test(fullLower)) {
    return "ppn";
  }

  // 2. Overhead / Profit / Jasa Kontraktor
  if (
    /\b(?:overhead|o\s*&\s*p|profit|keuntungan|jasa\s+(?:kontraktor|pemborong|pelaksana)|fee\s+kontraktor|biaya\s+umum)\b/i.test(
      fullLower,
    )
  ) {
    return "overhead";
  }

  // 3. Explicit Grand Total
  if (
    /\b(?:grand\s*-?\s*total|total\s+(?:keseluruhan|akhir|anggaran|biaya(?:\s+pembangunan)?|rab|penawaran|semua|seluruhnya)|jumlah\s+(?:total|keseluruhan|akhir|biaya|anggaran|seluruhnya)|nilai\s+(?:proyek|kontrak|rab)|dibulatkan|pembulatan)\b/i.test(
      fullLower,
    )
  ) {
    return "grand_total";
  }

  // 4. Explicit Subtotal
  if (
    /\b(?:sub\s*-?\s*total(?:\s*\d+)?|jumlah\s+sub|total\s+sub|total\s+pekerjaan|jumlah\s+pekerjaan|biaya\s+pembangunan(?:\s+rumah)?|biaya\s+langsung)\b/i.test(
      fullLower,
    ) ||
    /^(?:total|jumlah)\s+(?:paket|bagian|[ivxlc]+)\b/i.test(lower)
  ) {
    return "subtotal";
  }

  // 5. Bare "Total" / "Jumlah" / "Jumlah Harga" / "Total Harga"
  if (/^(?:total(?:\s+harga)?|jumlah(?:\s+harga)?)\s*:?$/i.test(lower)) {
    if (!context?.hasAmount) return null;
    // Exact all-caps "TOTAL" at document level when it matches prior items sum or follows multiple sections
    const isAllCapsTotal = /^TOTAL(?:\s+HARGA)?\s*:?$/.test(stripped);
    const amount = context?.amount ?? 0;
    const priorSum = context?.priorItemsSum ?? 0;
    const matchesGrandSum = priorSum > 0 && amount >= priorSum * 0.85 && (context?.priorSubtotalsCount ?? 0) >= 2;
    if (isAllCapsTotal && (matchesGrandSum || context?.inRekapSection)) {
      return "grand_total";
    }
    return "subtotal";
  }

  // 6. Rekapitulasi package rows (no unit/vol/unitPrice, inside Rekap section, has amount)
  if (context?.inRekapSection && context?.hasAmount && !context?.hasUnit && !context?.hasVolume && !context?.hasUnitPrice) {
    return "subtotal";
  }

  return null;
}

function isRepeatedHeaderRow(row: string[], cols: ColumnMapping): boolean {
  const u = cleanHeaderCell(row[cols.uraian] ?? "");
  const j = cols.jumlah !== undefined ? cleanHeaderCell(row[cols.jumlah] ?? "") : "";
  const s = cols.satuan !== undefined ? cleanHeaderCell(row[cols.satuan] ?? "") : "";
  const uraianHdr = /^(?:uraian(?:\s+pekerjaan)?|jenis\s+pekerjaan|item\s+pekerjaan)$/.test(u);
  const otherHdr = /^(?:jumlah|jumlah\s+harga|total|total\s+harga|satuan|sat)$/.test(j || s);
  return uraianHdr && otherHdr;
}

function findRightmostNumeric(row: string[], excludeCols: Set<number>, numOpts: ParseNumberOptions): number | null {
  for (let c = row.length - 1; c >= 0; c--) {
    if (excludeCols.has(c)) continue;
    const parsed = parseIndonesianNumber(row[c], numOpts);
    if (parsed !== null) return parsed;
  }
  return null;
}

function looksLikeSectionHeader(label: string): boolean {
  const t = label.trim();
  if (!t) return false;
  if (ROMAN_PREFIX_RE.test(t) || SECTION_NUM_PREFIX_RE.test(t)) return true;
  if (/^(?:pekerjaan|pek\.?|bab|bagian|divisi)\b/i.test(t)) return true;
  if (t === t.toUpperCase() && /[A-Z]{3,}/.test(t)) return true;
  return false;
}

function looksLikeNote(label: string): boolean {
  const t = label.trim();
  return /^(?:terbilang|catatan|keterangan|nb|sumber|note)\s*[:\-]/i.test(t);
}

/**
 * Extract structured RAB rows, summaries, and anti-double-counted totals from a 2D grid.
 */
export function extractRabFromGrid(grid: string[][], meta: ExtractRabMeta): ParsedRabDocument {
  const warnings = [...(meta.warnings ?? [])];
  const fileFormat: UploadFileFormat =
    meta.fileFormat ?? meta.format ?? (meta.parseMethod === "pdf_ocr" ? "pdf_ocr" : "csv");
  const fileSha256 = meta.fileSha256 ?? sha256Hex(canonicalJsonStringify(grid));
  const id = `rab-${fileSha256.slice(0, 12)}`;
  const parsedAt = meta.parsedAt ?? new Date().toISOString();

  const headerInfo = detectHeaderRow(grid) ?? inferColumnsWithoutHeader(grid);
  if (!headerInfo) {
    warnings.push("Header kolom RAB tidak terdeteksi; tidak ada baris item yang dapat diekstrak.");
    return {
      id,
      fileName: meta.fileName,
      fileFormat,
      fileSizeBytes: meta.fileSizeBytes ?? 0,
      fileSha256,
      parsedAt,
      docType: meta.docType,
      sheetNames: meta.sheetNames,
      selectedSheet: meta.selectedSheet,
      pageCount: meta.pageCount,
      rows: [],
      summaries: [],
      computedItemsSum: 0,
      currency: "IDR",
      metadata: {
        ...meta.metadata,
        ...(meta.requiresOcr ? { requiresOcr: "true" } : {}),
        ...(meta.parseMethod ? { parseMethod: meta.parseMethod } : {}),
      },
      warnings,
    };
  }

  const { columns, dataStartRowIndex } = headerInfo;
  const numOpts = detectDocumentLocale(grid, columns, dataStartRowIndex);

  const rows: ParsedRabRow[] = [];
  const summaries: ParsedSummaryRow[] = [];
  let computedItemsSum = 0;
  let currentPaketHint: string | undefined;
  let inRekapSection = false;
  let arithmeticWarningCount = 0;

  for (let i = dataStartRowIndex; i < grid.length; i++) {
    const rawCells = (grid[i] ?? []).map((c) => (c ?? "").trim());
    if (rawCells.every((c) => !c)) continue;
    if (rawCells.every((c) => /^[-=_*.\s]+$/.test(c))) continue;
    if (isRepeatedHeaderRow(rawCells, columns)) continue;

    const noVal = columns.no !== undefined ? rawCells[columns.no] ?? "" : "";
    const kodeVal = columns.kode !== undefined ? rawCells[columns.kode] ?? "" : "";
    const uraianCell = rawCells[columns.uraian] ?? "";
    const paketCell = columns.paket !== undefined ? rawCells[columns.paket] ?? "" : "";

    // Sometimes merged Excel cells put section/summary titles into col 0 (`no`/`kode`)
    const label = uraianCell || noVal || kodeVal;
    if (!label) continue;

    const satuanRaw = columns.satuan !== undefined ? rawCells[columns.satuan] ?? "" : "";
    const hasKnownUnit = isKnownUnitToken(satuanRaw);
    const volRaw = columns.volume !== undefined ? rawCells[columns.volume] ?? "" : "";
    const hargaRaw = columns.hargaSatuan !== undefined ? rawCells[columns.hargaSatuan] ?? "" : "";
    const jumlahRaw = columns.jumlah !== undefined ? rawCells[columns.jumlah] ?? "" : "";

    const volume = parseIndonesianNumber(volRaw, numOpts);
    const hargaSatuan = parseIndonesianNumber(hargaRaw, numOpts);
    let jumlah = parseIndonesianNumber(jumlahRaw, numOpts);

    // For summary/rekap rows, amount might be in jumlahCol or rightmost numeric column
    const excludeNonMonetary = new Set<number>();
    if (columns.no !== undefined) excludeNonMonetary.add(columns.no);
    if (columns.uraian !== undefined) excludeNonMonetary.add(columns.uraian);
    if (columns.satuan !== undefined) excludeNonMonetary.add(columns.satuan);
    const fallbackSummaryAmount =
      jumlah ?? findRightmostNumeric(rawCells, excludeNonMonetary, numOpts);

    const sourcePage = meta.sourcePageByRow?.[i];

    // Detect Rekapitulasi header
    if (/^\s*(?:tabel\s+\d+\s*[.:]?\s*)?rekapitulasi\b/i.test(label) && !hasKnownUnit && volume === null && hargaSatuan === null) {
      inRekapSection = true;
      rows.push({
        rowIndex: i,
        sourceSheet: meta.selectedSheet,
        sourcePage,
        kind: "section_header",
        uraian: label,
        rawCells,
        parseConfidence: 0.9,
      });
      continue;
    }

    // 1. Check summary rows FIRST to guarantee 0 double-counting
    const summaryKind = classifySummaryKind(label, {
      hasUnit: hasKnownUnit,
      hasVolume: volume !== null,
      hasUnitPrice: hargaSatuan !== null,
      hasAmount: fallbackSummaryAmount !== null,
      inRekapSection,
      priorSubtotalsCount: summaries.filter((s) => s.kind === "subtotal").length,
      priorItemsSum: computedItemsSum,
      amount: fallbackSummaryAmount,
    });

    if (summaryKind) {
      const amount = fallbackSummaryAmount ?? 0;
      const percent = extractPercent(label);
      const rowWarnings: string[] = [];
      if (fallbackSummaryAmount === null) {
        rowWarnings.push(`Baris ringkasan "${label}" tidak memiliki nominal angka.`);
      }

      rows.push({
        rowIndex: i,
        sourceSheet: meta.selectedSheet,
        sourcePage,
        kind: summaryKind,
        kode: kodeVal || (noVal && uraianCell ? noVal : undefined),
        uraian: label,
        jumlah: fallbackSummaryAmount ?? undefined,
        paketHint: paketCell || currentPaketHint,
        rawCells,
        parseConfidence: 0.95,
        warnings: rowWarnings.length > 0 ? rowWarnings : undefined,
      });

      summaries.push({
        rowIndex: i,
        kind: summaryKind,
        label,
        paketHint: paketCell || currentPaketHint,
        percent,
        amount,
        rawCells,
      });
      continue;
    }

    // 2. Check explicit note rows
    if (looksLikeNote(label) && !hasKnownUnit && volume === null && hargaSatuan === null) {
      rows.push({
        rowIndex: i,
        sourceSheet: meta.selectedSheet,
        sourcePage,
        kind: "note",
        uraian: label,
        rawCells,
        parseConfidence: 0.85,
      });
      continue;
    }

    // 3. Check section_header (no unit, no volume, no unitPrice)
    if (!hasKnownUnit && volume === null && hargaSatuan === null) {
      if (looksLikeSectionHeader(label) && !inRekapSection) {
        currentPaketHint = label;
        rows.push({
          rowIndex: i,
          sourceSheet: meta.selectedSheet,
          sourcePage,
          kind: "section_header",
          kode: kodeVal || (noVal && uraianCell ? noVal : undefined),
          uraian: label,
          jumlah: jumlah ?? undefined,
          paketHint: label,
          rawCells,
          parseConfidence: 0.9,
        });
      } else {
        rows.push({
          rowIndex: i,
          sourceSheet: meta.selectedSheet,
          sourcePage,
          kind: "note",
          uraian: label,
          jumlah: jumlah ?? undefined,
          rawCells,
          parseConfidence: 0.7,
        });
      }
      continue;
    }

    // 4. Item row
    const normalizedSatuan = satuanRaw ? normalizeUnit(satuanRaw) : undefined;
    const rowWarnings: string[] = [];
    let effectiveJumlah = jumlah;

    if (effectiveJumlah === null && volume !== null && hargaSatuan !== null) {
      effectiveJumlah = Math.round(volume * hargaSatuan);
      rowWarnings.push(`Jumlah dihitung otomatis dari volume × harga satuan pada baris ${i + 1}.`);
    }

    let arithmeticValid: boolean | undefined;
    let arithmeticDiff: number | undefined;
    if (volume !== null && hargaSatuan !== null && effectiveJumlah !== null) {
      const expected = volume * hargaSatuan;
      arithmeticDiff = Math.round((effectiveJumlah - expected) * 100) / 100;
      const tolerance = Math.max(10, Math.abs(expected) * 0.01);
      arithmeticValid = Math.abs(arithmeticDiff) <= tolerance;
      if (!arithmeticValid) {
        arithmeticWarningCount++;
        const msg = `Ketidakcocokan aritmetika pada "${label}": ${volume} × ${hargaSatuan} = ${Math.round(expected)}, tertulis ${effectiveJumlah}.`;
        rowWarnings.push(msg);
        warnings.push(msg);
      }
    }

    if (volume === null && effectiveJumlah === 0) {
      rowWarnings.push(`Volume kosong dengan jumlah 0 pada "${label}".`);
    }

    const itemAmount = effectiveJumlah ?? 0;
    computedItemsSum += itemAmount;

    rows.push({
      rowIndex: i,
      sourceSheet: meta.selectedSheet,
      sourcePage,
      kind: "item",
      kode: kodeVal || (noVal && uraianCell ? noVal : undefined),
      uraian: label,
      satuan: normalizedSatuan || undefined,
      volume: volume ?? undefined,
      hargaSatuan: hargaSatuan ?? undefined,
      jumlah: effectiveJumlah ?? undefined,
      paketHint: paketCell || currentPaketHint,
      rawCells,
      arithmeticValid,
      arithmeticDiff,
      parseConfidence: hasKnownUnit && volume !== null && hargaSatuan !== null ? 0.98 : 0.85,
      warnings: rowWarnings.length > 0 ? rowWarnings : undefined,
    });
  }

  computedItemsSum = Math.round(computedItemsSum * 100) / 100;

  // Derive declaredTotals cleanly without mixing section subtotals and document subtotals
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
  let declaredSubtotal: number | undefined;
  if (explicitDocSubtotal) {
    declaredSubtotal = explicitDocSubtotal.amount;
  } else if (allSubtotals.length === 1) {
    declaredSubtotal = allSubtotals[0].amount;
  }

  const overheadRows = summaries.filter((s) => s.kind === "overhead");
  const declaredOverhead =
    overheadRows.length > 0 ? overheadRows.reduce((acc, s) => acc + s.amount, 0) : undefined;

  const ppnRows = summaries.filter((s) => s.kind === "ppn");
  const declaredPpn = ppnRows.length > 0 ? ppnRows.reduce((acc, s) => acc + s.amount, 0) : undefined;

  const grandRows = summaries.filter((s) => s.kind === "grand_total");
  const nonRoundedGrand = grandRows.find((s) => !/\b(?:dibulatkan|pembulatan)\b/i.test(s.label));
  const declaredGrandTotal = nonRoundedGrand?.amount ?? grandRows[0]?.amount;

  // Compute subtotalPctDiff if a comparison base exists
  const subtotalBaseline =
    declaredSubtotal ??
    (declaredOverhead === undefined && declaredPpn === undefined ? declaredGrandTotal : undefined);
  let subtotalPctDiff: number | undefined;
  if (subtotalBaseline !== undefined && subtotalBaseline > 0 && computedItemsSum > 0) {
    subtotalPctDiff = Math.round((Math.abs(computedItemsSum - subtotalBaseline) / subtotalBaseline) * 10000) / 100;
    if (subtotalPctDiff > 1) {
      warnings.push(
        `Selisih jumlah item (${computedItemsSum.toLocaleString("id-ID")}) vs subtotal/total tercetak (${subtotalBaseline.toLocaleString("id-ID")}) sebesar ${subtotalPctDiff}%.`,
      );
    }
  }

  const metadata: Record<string, string> = {
    ...meta.metadata,
    arithmeticWarnings: String(arithmeticWarningCount),
    ...(subtotalPctDiff !== undefined ? { subtotalPctDiff: String(subtotalPctDiff) } : {}),
    ...(meta.requiresOcr ? { requiresOcr: "true" } : {}),
    ...(meta.parseMethod ? { parseMethod: meta.parseMethod } : {}),
  };

  return {
    id,
    fileName: meta.fileName,
    fileFormat,
    fileSizeBytes: meta.fileSizeBytes ?? 0,
    fileSha256,
    parsedAt,
    docType: meta.docType,
    sheetNames: meta.sheetNames,
    selectedSheet: meta.selectedSheet,
    pageCount: meta.pageCount,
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
