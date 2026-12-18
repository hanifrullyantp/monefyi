import { normalizeAmount } from './estimatorParser';
import {
  parseCategory,
  parseQuantityUnit,
  extractProjectKeywords,
  pickPrimaryProjectKeyword,
} from './batchProjectKeywords';

export interface FundSourceSplit {
  source: string;
  amount: number;
}

export interface ParsedCostLine {
  id: string;
  date: string;
  total: number;
  item: string;
  supplier?: string;
  confidence: number;
  quantity?: number;
  unit?: string;
  unitPrice?: number;
  category?: string;
  notes?: string;
  rawText?: string;
  mentionedProject?: string;
  projectHintConfidence?: number;
  isMultiProject?: boolean;
  direction?: 'out' | 'in';
  /** Sumber dana dari tanda kurung, mis. "(Fina)" berarti pakai uang proyek Fina. */
  fundSource?: string;
  /** Pembagian nominal ke beberapa sumber dana, mis. "(Dewi 225 & kanopi aloevera 150)". */
  fundSourceSplits?: FundSourceSplit[];
  /** True bila pembagian sumber dana perlu dikonfirmasi pengguna. */
  needsReview?: boolean;
}

let lineIdCounter = 0;

function nextLineId(): string {
  lineIdCounter += 1;
  return `cost-line-${Date.now()}-${lineIdCounter}`;
}

const WA_META_RE = /^\[[\d:,/\s]+\]/;
const DATE_HEADER_RE = /^(?:[A-Za-zÀ-ÿ'''`´]+,?\s+)?(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s*$/i;
const COST_LINE_ALT_RE = /^([\d][\d.,]*)\s+(.+)$/;
const SECTION_HEADER_RE = /^(?:duit|uang)\s+(keluar|masuk)\s*:?\s*$/i;
const COST_LINE_RE = /^[-–]\s*([\d][\d.,]*)\s+(.+)$/;

function parseDottedAmount(raw: string): number {
  const cleaned = raw.trim().replace(/\./g, '').replace(/,/g, '.');
  const n = parseFloat(cleaned.replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function toIsoDate(day: number, month: number, yearRaw: number): string {
  let year = yearRaw;
  if (year < 100) year += 2000;
  const d = String(day).padStart(2, '0');
  const m = String(month).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function extractSupplier(text: string): { item: string; supplier?: string } {
  const m = text.match(/\(([^)]+)\)\s*$/);
  if (!m) return { item: text.trim() };
  return {
    item: text.slice(0, m.index).trim(),
    supplier: m[1].trim(),
  };
}

const FUND_SPLIT_RE = /\s*(?:&|\/|,|\bdan\b)\s*/i;
const FUND_AMOUNT_RE = /^(.*?)[\s:]+(\d[\d.,]*)\s*(rb|k|ribu)?$/i;

function isPowerOfTen(n: number): boolean {
  return n > 1 && /^10+$/.test(String(n));
}

/**
 * Interpretasi isi tanda kurung sebagai sumber dana.
 * - "(Fina)" → satu sumber dana tanpa pembagian.
 * - "(Dewi 225 & kanopi aloevera 150)" → alokasi nominal (angka WA biasanya ribuan,
 *   divalidasi dengan total baris: 225+150=375 cocok dengan total 375.000).
 * - "(Lisa/MIu)" → beberapa sumber tanpa nominal → dibagi rata + needsReview.
 */
export function parseFundSourceSpec(
  raw: string,
  total: number
): { fundSource?: string; splits?: FundSourceSplit[]; needsReview?: boolean } {
  const clean = String(raw ?? '').trim();
  if (!clean) return {};
  const parts = clean
    .split(FUND_SPLIT_RE)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return {};

  const withAmounts = parts.map((p) => {
    const m = p.match(FUND_AMOUNT_RE);
    if (!m) return { name: p, amount: null as number | null };
    const amount = parseDottedAmount(m[2]);
    return { name: m[1].trim() || p, amount: amount > 0 ? amount : null };
  });

  if (withAmounts.length === 1 && withAmounts[0].amount === null) {
    return { fundSource: withAmounts[0].name };
  }

  if (withAmounts.every((p) => p.amount !== null)) {
    const sum = withAmounts.reduce((acc, p) => acc + (p.amount ?? 0), 0);
    // Singkatan WA menulis alokasi tanpa satuan (mis. "180 & 540" utk 720.000):
    // unit disimpulkan dari rasio total terhadap jumlah alokasi bila rasio itu
    // kelipatan 10 bulat (10, 100, 1.000, 1.000.000, ...).
    let scale = 1;
    let needsReview = false;
    if (total > 0 && sum > 0) {
      if (sum !== total) {
        const ratio = total / sum;
        if (Number.isInteger(ratio) && isPowerOfTen(ratio)) {
          scale = ratio;
        } else {
          needsReview = true;
        }
      }
    } else if (total <= 0) {
      needsReview = true;
    }
    const splits = withAmounts.map((p) => ({
      source: p.name,
      amount: (p.amount ?? 0) * scale,
    }));
    const single = splits.length === 1 ? splits[0] : null;
    return {
      fundSource: single ? single.source : clean,
      splits: splits.length > 1 ? splits : undefined,
      needsReview,
    };
  }

  // Beberapa sumber tanpa nominal → bagi rata.
  const totalNum = total > 0 ? total : 0;
  const even = Math.floor(totalNum / parts.length);
  const splits = parts.map((source, idx) => ({
    source,
    amount: idx === 0 ? totalNum - even * (parts.length - 1) : even,
  }));
  return { fundSource: clean, splits: parts.length > 1 ? splits : undefined, needsReview: true };
}

function parseKSegments(text: string): Array<{ amount: number; desc: string }> {
  const segments = text.split(/,\s*/);
  const results: Array<{ amount: number; desc: string }> = [];
  for (const seg of segments) {
    const m = seg.trim().match(/^(\d+(?:[.,]\d+)?)\s*K\s*(.*)$/i);
    if (m) {
      results.push({
        amount: normalizeAmount(`${m[1]}k`),
        desc: m[2].trim(),
      });
    }
  }
  return results;
}

function enrichParsedLine(
  line: Omit<ParsedCostLine, 'id' | 'category' | 'rawText'> & { id?: string },
  rawBody?: string,
): ParsedCostLine {
  const rawText = rawBody || line.item;
  const category = parseCategory(rawText);
  const { quantity, unit } = parseQuantityUnit(rawText);
  let unitPrice: number | undefined;
  if (quantity && line.total > 0) {
    unitPrice = Math.round(line.total / quantity);
  }
  const primary = pickPrimaryProjectKeyword(rawText);
  return {
    ...line,
    id: line.id || nextLineId(),
    rawText,
    category,
    quantity,
    unit,
    unitPrice,
    mentionedProject: primary?.keyword,
    projectHintConfidence: primary?.confidence,
  };
}

function parseCostLineBody(body: string, date: string): ParsedCostLine[] {
  const colonIdx = body.indexOf(':');
  if (colonIdx > 0) {
    const afterColon = body.slice(colonIdx + 1).trim();
    const { item: afterText, supplier: sharedSupplier } = extractSupplier(afterColon);
    const kParts = parseKSegments(afterText || afterColon);
    if (kParts.length >= 2) {
      const prefix = body.slice(0, colonIdx).trim();
      const keywords = kParts.map(p =>
        pickPrimaryProjectKeyword(p.desc)?.keyword,
      ).filter(Boolean);
      const isMultiProject =
        keywords.length >= 2 &&
        new Set(keywords).size > 1;

      return kParts.map(part => enrichParsedLine({
        date,
        total: part.amount,
        item: part.desc ? `${prefix} — ${part.desc}` : prefix,
        supplier: sharedSupplier,
        confidence: 0.92,
        isMultiProject,
      }, body));
    }
  }

  const { item, supplier } = extractSupplier(body);
  return [enrichParsedLine({
    date,
    total: 0,
    item,
    supplier,
    confidence: 0.85,
  }, body)];
}

function normalizeCostInput(text: string): string {
  let t = text.replace(/\r\n/g, '\n').trim();
  if (!t.includes('\n') && /\s-\s*\d/.test(t)) {
    t = t.replace(/\s+-\s+(?=\d)/g, '\n- ');
  }
  return t;
}

/** Parse WhatsApp-style multi-line expense lists (Duit keluar). */
export function parseCostText(text: string): ParsedCostLine[] {
  const lines = normalizeCostInput(text).split(/\n/);
  let currentDate = new Date().toISOString().slice(0, 10);
  let currentDirection: 'out' | 'in' = 'out';
  const results: ParsedCostLine[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (WA_META_RE.test(line)) continue;

    const dateMatch = line.match(DATE_HEADER_RE);
    if (dateMatch) {
      currentDate = toIsoDate(
        Number(dateMatch[1]),
        Number(dateMatch[2]),
        Number(dateMatch[3]),
      );
      continue;
    }

    const sectionMatch = line.match(SECTION_HEADER_RE);
    if (sectionMatch) {
      currentDirection = sectionMatch[1].toLowerCase() === 'masuk' ? 'in' : 'out';
      continue;
    }

    const costMatch = line.match(COST_LINE_RE) || line.match(COST_LINE_ALT_RE);
    if (!costMatch) continue;

    const amount = parseDottedAmount(costMatch[1]);
    const body = costMatch[2].trim();
    if (!amount || amount <= 0) continue;

    const parsed = parseCostLineBody(body, currentDate);
    if (parsed.length === 1 && parsed[0].total === 0) {
      parsed[0].total = amount;
      if (parsed[0].quantity && parsed[0].quantity > 0) {
        parsed[0].unitPrice = Math.round(amount / parsed[0].quantity);
      }
    }
    for (const p of parsed) {
      p.direction = currentDirection;
      const spec = parseFundSourceSpec(p.supplier ?? '', p.total);
      p.fundSource = spec.fundSource;
      p.fundSourceSplits = spec.splits;
      p.needsReview = spec.needsReview || p.needsReview;
      results.push(p);
    }
  }

  return results;
}

/** Re-run project hints after user recontextualizes line text. */
export function recontextualizeCostLine(
  line: ParsedCostLine,
  newText: string,
): ParsedCostLine {
  const primary = pickPrimaryProjectKeyword(newText);
  const { quantity, unit } = parseQuantityUnit(newText);
  return {
    ...line,
    item: newText,
    rawText: newText,
    category: parseCategory(newText),
    quantity,
    unit,
    unitPrice: quantity && line.total ? Math.round(line.total / quantity) : line.unitPrice,
    mentionedProject: primary?.keyword,
    projectHintConfidence: primary?.confidence,
    isMultiProject: extractProjectKeywords(newText).length > 1,
  };
}
