/**
 * Pure TypeScript RFC-4180 CSV/TSV parser with UTF-8 BOM stripping and
 * automatic delimiter detection (`;`, `,`, `\t`).
 * Zero external runtime dependencies.
 */

export type CsvDelimiter = ";" | "," | "\t";

const CANDIDATE_DELIMITERS: readonly CsvDelimiter[] = [";", ",", "\t"];

/**
 * Parse text with an explicit delimiter following RFC-4180 rules.
 */
function parseWithDelimiter(input: string, delimiter: CsvDelimiter, maxRows?: number): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const len = input.length;
  for (let i = 0; i < len; i++) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        const next = input[i + 1];
        if (next === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (field.length === 0) {
        inQuotes = true;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === delimiter) {
      row.push(field);
      field = "";
      continue;
    }

    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && input[i + 1] === "\n") {
        i++;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      if (maxRows !== undefined && rows.length >= maxRows) {
        return rows;
      }
      continue;
    }

    field += ch;
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function scoreDelimiterSample(sampleRows: string[][]): number {
  const nonEmpty = sampleRows.filter((r) => r.some((c) => c.trim().length > 0));
  if (nonEmpty.length === 0) return -1;

  const colCounts = nonEmpty.map((r) => r.length);
  const multiColRows = colCounts.filter((c) => c >= 2).length;
  if (multiColRows === 0) return 0;

  // Mode of column counts >= 2
  const freq = new Map<number, number>();
  for (const c of colCounts) {
    if (c >= 2) {
      freq.set(c, (freq.get(c) ?? 0) + 1);
    }
  }
  let bestModeCount = 0;
  let bestCols = 0;
  for (const [cols, count] of freq.entries()) {
    if (count > bestModeCount || (count === bestModeCount && cols > bestCols)) {
      bestModeCount = count;
      bestCols = cols;
    }
  }

  // Bonus if any row contains RAB header keywords in separate cells
  let headerBonus = 0;
  for (const r of nonEmpty) {
    const joined = r.map((c) => c.trim().toLowerCase());
    const matches = [
      joined.some((c) => /^(no\.?|nomor|kode)$/.test(c)),
      joined.some((c) => /\b(uraian|item|jenis pekerjaan|deskripsi)\b/.test(c)),
      joined.some((c) => /^(sat\.?|satuan|unit)$/.test(c)),
      joined.some((c) => /\b(vol\.?|volume|vulume|qty|kuantitas)\b/.test(c)),
      joined.some((c) => /\b(harga|jumlah|total)\b/.test(c)),
    ].filter(Boolean).length;
    if (matches >= 3) {
      headerBonus = 50;
      break;
    }
  }

  const consistency = bestModeCount / nonEmpty.length;
  return multiColRows * 4 + consistency * 20 + Math.min(bestCols, 8) + headerBonus;
}

/**
 * Auto-detect the most likely CSV delimiter (`;`, `,`, or `\t`).
 */
export function detectCsvDelimiter(text: string): CsvDelimiter {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const sample = clean.slice(0, 16384);

  let bestDelimiter: CsvDelimiter = ";";
  let bestScore = -1;

  for (const delimiter of CANDIDATE_DELIMITERS) {
    const parsed = parseWithDelimiter(sample, delimiter, 25);
    const score = scoreDelimiterSample(parsed);
    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delimiter;
    }
  }

  return bestScore > 0 ? bestDelimiter : ",";
}

/**
 * Parse a CSV/TSV string into a 2D array of cell strings (RFC-4180 compliant).
 * Handles UTF-8 BOM, auto-detects `;`, `,`, or `\t`, double-quoted fields,
 * escaped quotes `""`, and embedded newlines inside quotes.
 */
export function parseCsvGrid(text: string, delimiter?: CsvDelimiter): string[][] {
  if (!text) return [];
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  if (!clean.trim()) return [];

  const chosen = delimiter ?? detectCsvDelimiter(clean);
  const rows = parseWithDelimiter(clean, chosen);

  // Drop trailing completely empty rows
  while (rows.length > 0 && rows[rows.length - 1].every((c) => c === "")) {
    rows.pop();
  }

  return rows;
}
