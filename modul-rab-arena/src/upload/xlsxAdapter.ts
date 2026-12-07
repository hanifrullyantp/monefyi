/**
 * XLSX parsing adapter wrapper with intelligent RAB sheet scoring.
 * Zero external runtime dependencies: actual workbook decoding is injected
 * via the `XlsxAdapter` interface.
 */

import { sha256BytesHex } from "./sha256";
import { classifySummaryKind, detectHeaderRow, extractRabFromGrid } from "./tableExtractor";
import type { CorpusDocType, ParsedRabDocument, XlsxAdapter } from "./types";
import { isKnownUnitToken, parseIndonesianNumber } from "./units";

export interface ParseXlsxOptions {
  docType?: CorpusDocType;
  fileSha256?: string;
  parsedAt?: string;
}

/**
 * Score a worksheet's likelihood of being the primary BoQ / RAB sheet.
 */
export function scoreRabSheet(sheetName: string, rows: string[][]): number {
  const cleanName = sheetName.trim().toLowerCase();
  let score = 0;

  if (/\b(?:rab|boq|bill\s*of\s*quantities|rencana\s*anggaran)\b/i.test(cleanName)) {
    score += 25;
  } else if (/\banggaran\b/i.test(cleanName)) {
    score += 15;
  } else if (/\brekap(?:itulasi)?\b/i.test(cleanName)) {
    score += 5;
  }

  if (
    /\b(?:ahsp|analisa|analisis|koefisien|harga\s*dasar|harga\s*satuan|upah|bahan|cover|petunjuk|readme)\b/i.test(
      cleanName,
    ) &&
    !/\b(?:rab|boq)\b/i.test(cleanName)
  ) {
    score -= 15;
  }

  const header = detectHeaderRow(rows);
  if (header) {
    score += header.score;
  }

  let itemLikeCount = 0;
  let summaryLikeCount = 0;
  const scanLimit = Math.min(rows.length, 300);

  for (let i = header ? header.dataStartRowIndex : 0; i < scanLimit; i++) {
    const r = rows[i];
    if (!r || r.length === 0) continue;

    let unitHits = 0;
    let numHits = 0;
    let textHits = 0;
    for (const cell of r) {
      const t = (cell ?? "").trim();
      if (!t) continue;
      if (isKnownUnitToken(t)) unitHits++;
      else if (parseIndonesianNumber(t) !== null) numHits++;
      else if (/[a-zA-Z]{3,}/.test(t)) textHits++;
    }

    if (textHits >= 1 && unitHits >= 1 && numHits >= 2) {
      itemLikeCount++;
    } else if (textHits >= 1 && numHits === 1) {
      const joined = r.map((c) => (c ?? "").trim()).filter(Boolean).join(" ");
      if (classifySummaryKind(joined, { hasAmount: true })) {
        summaryLikeCount++;
      }
    }
  }

  score += Math.min(itemLikeCount, 40) * 2;
  score += Math.min(summaryLikeCount, 5) * 3;
  return score;
}

/**
 * Parse an XLSX workbook buffer using an injected `XlsxAdapter`.
 * Automatically selects the highest-scoring RAB worksheet among `sheetNames`.
 */
export async function parseXlsxBuffer(
  buffer: ArrayBuffer | Uint8Array,
  xlsxAdapter: XlsxAdapter,
  fileName: string,
  options?: ParseXlsxOptions,
): Promise<ParsedRabDocument> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const fileSizeBytes = bytes.byteLength;
  const fileSha256 = options?.fileSha256 ?? sha256BytesHex(bytes);

  const sheets = await xlsxAdapter.readSheets(buffer);
  if (!sheets || sheets.length === 0) {
    return extractRabFromGrid([], {
      fileName,
      fileFormat: "xlsx",
      fileSizeBytes,
      fileSha256,
      docType: options?.docType,
      sheetNames: [],
      parsedAt: options?.parsedAt,
      warnings: ["Workbook XLSX tidak memiliki worksheet yang dapat dibaca."],
      metadata: { xlsxAdapter: xlsxAdapter.name },
    });
  }

  let bestSheet = sheets[0];
  let bestScore = scoreRabSheet(bestSheet.name, bestSheet.rows);

  for (let i = 1; i < sheets.length; i++) {
    const candidate = sheets[i];
    const s = scoreRabSheet(candidate.name, candidate.rows);
    if (s > bestScore) {
      bestScore = s;
      bestSheet = candidate;
    }
  }

  const sheetNames = sheets.map((s) => s.name);

  return extractRabFromGrid(bestSheet.rows, {
    fileName,
    fileFormat: "xlsx",
    fileSizeBytes,
    fileSha256,
    docType: options?.docType,
    sheetNames,
    selectedSheet: bestSheet.name,
    parsedAt: options?.parsedAt,
    metadata: {
      xlsxAdapter: xlsxAdapter.name,
      selectedSheetScore: String(bestScore),
    },
  });
}
