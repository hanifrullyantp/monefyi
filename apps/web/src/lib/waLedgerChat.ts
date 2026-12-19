import { parseCostText, parseFundSourceSpec } from './costParser';
import {
  normalizeTukangUnits,
  parseMultiplicationAmount,
  parsePlainWaAmount,
  parseSpokenMoney,
} from '@agent-core/understanding/tukangNormalizer';

export interface NamedProject {
  id: string;
  name: string;
}

export interface WaLedgerSplit {
  source: string;
  amount: number;
  projectId?: string;
  projectName?: string;
}

export interface WaLedgerEntry {
  date: string;
  direction: 'out' | 'in';
  amount: number;
  description: string;
  fundSource?: string;
  fundSourceProjectId?: string;
  fundSourceProjectName?: string;
  splits?: WaLedgerSplit[];
  targetProjectId?: string;
  targetProjectName?: string;
  needsReview: boolean;
}

export interface WaLedgerSummary {
  entries: WaLedgerEntry[];
  totalOut: number;
  totalIn: number;
  count: number;
  reviewCount: number;
  byTarget: Array<{ projectId?: string; projectName?: string; total: number; count: number }>;
  byFundSource: Array<{ source: string; projectId?: string; projectName?: string; total: number }>;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function containsPhrase(haystack: string, phrase: string): boolean {
  const p = normalizeName(phrase);
  if (!p) return false;
  return new RegExp(`(?:^|\\s)${escapeRegex(p)}(?:\\s|$)`).test(haystack);
}

/**
 * Cocokkan nama proyek (nama penuh atau kata kunci bermakna) di dalam teks.
 * "periode kerjaan Dewi" → proyek "Dewi"; "Rita Grand Paris" → proyek itu.
 */
export function matchProjectByName(
  text: string,
  projects: readonly NamedProject[]
): NamedProject | null {
  const haystack = normalizeName(text);
  if (!haystack || projects.length === 0) return null;

  let best: NamedProject | null = null;
  let bestLen = 0;

  for (const project of projects) {
    const full = normalizeName(project.name);
    if (!full) continue;
    if (containsPhrase(haystack, full) && full.length > bestLen) {
      best = project;
      bestLen = full.length;
      continue;
    }
    const tokens = full.split(' ').filter((t) => t.length >= 3);
    for (const token of tokens) {
      if (containsPhrase(haystack, token) && token.length > bestLen) {
        best = project;
        bestLen = token.length;
      }
    }
  }
  return best;
}

export function looksLikeWhatsAppLedger(text: string): boolean {
  const raw = String(text ?? '');
  if (!/\b(?:duit|uang)\s+(?:keluar|masuk)\b/i.test(raw)) return false;
  if (!raw.includes('\n')) return false;
  return parseCostText(raw).length > 0;
}

/**
 * Baca pesan WhatsApp "Duit keluar / Duit masuk" menjadi daftar realisasi:
 * - proyek tujuan = nama proyek yang disebut di keterangan (mis. "kerjaan Dewi"),
 *   bila tidak ada, pakai proyek sumber dana di tanda kurung;
 * - sumber dana = isi tanda kurung "(Fina)" → uang proyek Fina;
 * - tanda kurung berisi nominal "(Dewi 225 & kanopi aloevera 150)" → alokasi per sumber.
 */
export function parseWhatsAppLedger(
  text: string,
  projects: readonly NamedProject[]
): WaLedgerSummary | null {
  const lines = parseCostText(text);
  if (lines.length === 0) return null;

  const entries: WaLedgerEntry[] = lines.map((line) => {
    const description = line.item.trim();
    const target = matchProjectByName(description, projects);
    const fundProject = line.fundSource ? matchProjectByName(line.fundSource, projects) : null;
    const targetProject = target ?? fundProject;

    const splits = line.fundSourceSplits?.map((s) => {
      const p = matchProjectByName(s.source, projects);
      return {
        source: s.source,
        amount: s.amount,
        projectId: p?.id,
        projectName: p?.name,
      };
    });

    const fundSourceName = splits && splits.length > 1 ? undefined : line.fundSource;
    return {
      date: line.date,
      direction: line.direction ?? 'out',
      amount: line.total,
      description,
      fundSource: fundSourceName,
      fundSourceProjectId: splits && splits.length > 1 ? undefined : fundProject?.id,
      fundSourceProjectName: splits && splits.length > 1 ? undefined : fundProject?.name,
      splits,
      targetProjectId: targetProject?.id,
      targetProjectName: targetProject?.name,
      needsReview: Boolean(line.needsReview) || !targetProject,
    };
  });

  let totalOut = 0;
  let totalIn = 0;
  const targetMap = new Map<string, { projectId?: string; projectName?: string; total: number; count: number }>();
  const fundMap = new Map<string, { source: string; projectId?: string; projectName?: string; total: number }>();

  const addTarget = (projectId: string | undefined, projectName: string | undefined, amount: number) => {
    const key = projectId ?? `tanpa-proyek:${projectName ?? ''}`;
    const cur = targetMap.get(key) ?? { projectId, projectName, total: 0, count: 0 };
    cur.total += amount;
    cur.count += 1;
    targetMap.set(key, cur);
  };
  const addFund = (source: string, projectId: string | undefined, projectName: string | undefined, amount: number) => {
    const key = normalizeName(source || projectName || '');
    if (!key) return;
    const cur = fundMap.get(key) ?? { source, projectId, projectName, total: 0 };
    cur.total += amount;
    fundMap.set(key, cur);
  };

  for (const e of entries) {
    if (e.direction === 'in') {
      totalIn += e.amount;
    } else {
      totalOut += e.amount;
    }
    if (e.direction === 'out') {
      if (e.splits && e.splits.length > 1) {
        for (const s of e.splits) {
          addFund(s.source, s.projectId, s.projectName, s.amount);
          addTarget(
            s.projectId ?? e.targetProjectId,
            s.projectName ?? e.targetProjectName,
            s.amount
          );
        }
      } else {
        addTarget(e.targetProjectId, e.targetProjectName, e.amount);
        if (e.fundSource) {
          addFund(e.fundSource, e.fundSourceProjectId, e.fundSourceProjectName, e.amount);
        }
      }
    }
  }

  return {
    entries,
    totalOut,
    totalIn,
    count: entries.length,
    reviewCount: entries.filter((e) => e.needsReview).length,
    byTarget: Array.from(targetMap.values()).sort((a, b) => b.total - a.total),
    byFundSource: Array.from(fundMap.values()).sort((a, b) => b.total - a.total),
  };
}

export interface WaLedgerRealization {
  date: string;
  direction: 'out' | 'in';
  amount: number;
  description: string;
  projectId?: string;
  projectName?: string;
  fundSource?: string;
}

/** Pecah entri ledger menjadi baris realisasi per proyek (alokasi tanda kurung ikut dipecah). */
export function flattenLedgerToRealizations(ledger: WaLedgerSummary): WaLedgerRealization[] {
  const out: WaLedgerRealization[] = [];
  for (const e of ledger.entries) {
    if (e.splits && e.splits.length > 1) {
      for (const s of e.splits) {
        out.push({
          date: e.date,
          direction: e.direction,
          amount: s.amount,
          description: `${e.description} (dana ${s.source})`,
          projectId: s.projectId ?? e.targetProjectId,
          projectName: s.projectName ?? e.targetProjectName,
          fundSource: s.source,
        });
      }
    } else {
      out.push({
        date: e.date,
        direction: e.direction,
        amount: e.amount,
        description: e.description,
        projectId: e.targetProjectId,
        projectName: e.targetProjectName,
        fundSource: e.fundSource,
      });
    }
  }
  return out;
}

export interface WaShorthandResult {
  amount: number;
  direction: 'out' | 'in';
  description: string;
  targetProject: NamedProject | null;
  fundSource?: string;
  fundSourceProject: NamedProject | null;
  needsReview: boolean;
  paymentMethod?: string;
  vendorDebtVendor?: string;
}

function parseShorthandAmount(text: string): number | null {
  const lower = String(text ?? '').toLowerCase();
  // AUD-007/011: pola perkalian "10 sak @66rb" / "6 hr x 150rb" / "10 sak satunya 65rb" → total, bukan harga satuan.
  const mult = parseMultiplicationAmount(lower);
  if (mult !== null) return mult;
  // Uang lisan & slang lapangan (setengah juta, cepek lima puluh, gopek, lima puluh ribu).
  const spoken = parseSpokenMoney(lower);
  const jt = lower.match(/(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(?:juta|jt)\b/);
  if (jt) {
    const n = Number(jt[1].replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 1_000_000) : null;
  }
  const rb = lower.match(/(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(?:ribu|rb|k)\b/);
  if (rb) {
    const n = Number(rb[1].replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 1_000) : null;
  }
  const rp = lower.match(/rp\.?\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,})/);
  if (rp) {
    const n = Number(rp[1].replace(/[.,]/g, ''));
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  }
  // Token 4+ digit yang merupakan bagian tanggal (19/12/2026) / dimensi (4000 mm) / kode (kode 1505) tidak dianggap nominal.
  const plain = parsePlainWaAmount(lower);
  if (plain !== null) return plain;
  if (spoken !== null) return spoken;
  return null;
}

const PAY_METHOD_RE =
  /^(?:tf|transfer|bayar\s+(?:pakai|via|lewat)|via|pakai|dari\s+(?:rek|akun))?\s*(bca|mandiri|bri|bni|cimb|niaga|permata|tunai|cash|qris|gopay|ovo|dana|shopeepay|e-wallet)\b/i;
const VENDOR_DEBT_RE = /^(?:bon|tempo|utang|hutang)\s+(?:tb\.?|toko|ke)?\s*(.*)$/i;

function parseParenKind(raw: string): {
  kind: 'fund' | 'payment' | 'vendor_debt';
  paymentMethod?: string;
  vendorName?: string;
} {
  const clean = raw.trim();
  if (VENDOR_DEBT_RE.test(clean)) {
    const m = clean.match(VENDOR_DEBT_RE);
    return { kind: 'vendor_debt', vendorName: (m?.[1] || clean).trim() || 'vendor' };
  }
  if (PAY_METHOD_RE.test(clean)) {
    return { kind: 'payment', paymentMethod: clean };
  }
  return { kind: 'fund' };
}

export interface WaShorthandDraft {
  amount: number | null;
  direction: 'out' | 'in';
  description: string;
  targetProject: NamedProject | null;
  fundSource?: string;
  fundSourceProject: NamedProject | null;
  needsReview: boolean;
  hasExpenseVerb: boolean;
  paymentMethod?: string;
  vendorDebtVendor?: string;
}

const EXPENSE_VERB_RE =
  /\b(beli|belanja|bayar|catat|pesan|order|transfer|tf|keluar|keluarkan|spend|pakai|ambil|service|servis|perbaiki|pasang|upah|gaji|sewa|isi|tambah|reimburse|ganti)\b/i;

/**
 * Pola singkat satu baris ala WhatsApp, toleran nominal kosong:
 * "Dewi beli semen 500rb (fina)" → proyek Dewi, dana Fina.
 * "belanja engsel untuk project lisa dari project verita" → proyek Lisa, dana Verita, nominal belum ada.
 */
const MATERIAL_QTY_RE =
  /(?:^|\s)[a-z][a-z\s]{2,28}\b\d+(?:[.,]\d+)?\s*(?:sak|btg|batang|lbr|lembar|kg|m2|m3|m|rit|hari|hr|pj|lonjor|keping|kaleng|dus|pack|liter|lt|mm|cm|unit|buah|bh|set|roll)\b/i;

export function parseWaShorthandDraft(
  text: string,
  projects: readonly NamedProject[]
): WaShorthandDraft | null {
  const clean = normalizeTukangUnits(String(text ?? '').trim());
  if (!clean || /[?]$/.test(clean)) return null;
  if (/^(apa|apakah|bagaimana|gimana|berapa|kapan|siapa|dimana|di mana|kenapa|cara)\b/i.test(clean)) {
    return null;
  }
  if (/\b(?:duit|uang)\s+(?:keluar|masuk)\b/i.test(clean)) return null;
  if (clean.includes('\n')) return null;

  // Klausa "dari X" (sumber dana) dan "untuk Y" (proyek tujuan) bisa muncul dalam urutan apa pun
  // ("engsel untuk project lisa dari project verita" maupun "engsel dari dana verita untuk project lisa").
  // Coba kedua urutan dan pakai hasil yang paling banyak mengenai proyek yang valid.
  const tryOrder = (
    dariFirst: boolean
  ): { fundRaw?: string; body: string; explicitTarget: NamedProject | null } => {
    let work = clean;
    let fund: string | undefined;
    let target: NamedProject | null = null;
    const parseDari = () => {
      const dariExplicit = work.match(/^(.*?)\s+\bdari\s+(?:project|proyek|proj\.?)\s+(.+?)\s*$/i);
      if (dariExplicit) {
        fund = dariExplicit[2].trim();
        work = dariExplicit[1].trim();
        return;
      }
      const dariPlain = work.match(/^(.*?)\s+\bdari\s+(.+?)\s*$/i);
      if (dariPlain && matchProjectByName(dariPlain[2], projects)) {
        fund = dariPlain[2].trim();
        work = dariPlain[1].trim();
      }
    };
    const parseUntuk = () => {
      // AUD-012: preposisi lapangan "untuk|utk|buat|bwt|di|ke|pada" + nama proyek.
      const untukExplicit = work.match(
        /^(.*?)\s+\b(?:untuk|utk|buat|bwt|di|ke|pada)\s+(?:project|proyek|proj\.?)\s+(.+?)\s*$/i,
      );
      if (untukExplicit) {
        const matched = matchProjectByName(untukExplicit[2], projects);
        if (matched) {
          target = matched;
          work = untukExplicit[1].trim();
          return;
        }
      }
      const untukPlain = work.match(/^(.*?)\s+\b(?:untuk|utk|buat|bwt|di|ke|pada)\s+(.+?)\s*$/i);
      if (untukPlain) {
        const matched = matchProjectByName(untukPlain[2], projects);
        if (matched) {
          target = matched;
          work = untukPlain[1].trim();
        }
      }
    };
    if (dariFirst) {
      parseDari();
      parseUntuk();
    } else {
      parseUntuk();
      parseDari();
    }
    return { fundRaw: fund, body: work, explicitTarget: target };
  };

  const paren = clean.match(/\(([^()]+)\)\s*$/);
  const parenInner = paren ? paren[1].trim() : undefined;
  // AUD-012: isi kurung bisa metode bayar (tf BCA / tunai) atau hutang vendor (bon TB ...) — bukan sumber dana talangan proyek.
  const parenKind = parenInner ? parseParenKind(parenInner) : null;
  let paymentMethod: string | undefined;
  let vendorDebtVendor: string | undefined;
  let parenFund: string | undefined;
  if (parenKind) {
    if (parenKind.kind === 'fund') parenFund = parenInner;
    else if (parenKind.kind === 'payment') paymentMethod = parenKind.paymentMethod;
    else vendorDebtVendor = parenKind.vendorName;
  }
  const scoreOf = (r: { fundRaw?: string; explicitTarget: NamedProject | null }): number =>
    (r.explicitTarget ? 1 : 0) + (r.fundRaw && matchProjectByName(r.fundRaw, projects) ? 1 : 0);
  let fundRaw: string | undefined;
  let body: string;
  let explicitTarget: NamedProject | null;
  if (parenInner) {
    // "(Fina)" di akhir sumber dana; kurung metode bayar/vendor debt tidak memotong klausa.
    const inner = tryOrder(true);
    fundRaw = parenFund;
    body = inner.body;
    explicitTarget = inner.explicitTarget;
  } else {
    const orderA = tryOrder(true);
    const orderB = tryOrder(false);
    const chosen = scoreOf(orderB) > scoreOf(orderA) ? orderB : orderA;
    fundRaw = chosen.fundRaw;
    body = chosen.body;
    explicitTarget = chosen.explicitTarget;
  }

  const amount = parseShorthandAmount(body);
  const targetProject = explicitTarget ?? matchProjectByName(body, projects);
  const fundSourceProject = fundRaw ? matchProjectByName(fundRaw, projects) : null;
  const hasExpenseVerb = EXPENSE_VERB_RE.test(clean);
  // AUD-012: material + qty + satuan tanpa kata kerja eksplisit ("semen 10 sak 650rb") tetap dikenali
  // bila proyek aktif tersedia di konteks layar (pemanggil mengisi targetProject dari halaman aktif).
  const hasMaterialQty = MATERIAL_QTY_RE.test(clean);
  if (!targetProject && !fundSourceProject && !hasExpenseVerb && !hasMaterialQty) return null;

  const spec = fundRaw && amount ? parseFundSourceSpec(fundRaw, amount) : {};
  const direction: 'out' | 'in' = /\b(terima|masuk|diterima|pendapatan|pemasukan|dp)\b/i.test(body)
    ? 'in'
    : 'out';

  return {
    amount,
    direction,
    description: body,
    targetProject: targetProject ?? fundSourceProject,
    fundSource: fundRaw,
    fundSourceProject,
    needsReview: Boolean(spec.needsReview),
    hasExpenseVerb,
    paymentMethod,
    vendorDebtVendor,
  };
}

/**
 * Pola singkat satu baris ala WhatsApp:
 * "Dewi beli semen 500rb (fina)" → realisasi proyek Dewi, sumber dana proyek Fina.
 */
export function parseWaShorthand(
  text: string,
  projects: readonly NamedProject[]
): WaShorthandResult | null {
  const draft = parseWaShorthandDraft(text, projects);
  if (!draft || !draft.amount) return null;
  return {
    amount: draft.amount,
    direction: draft.direction,
    description: draft.description,
    targetProject: draft.targetProject,
    fundSource: draft.fundSource,
    fundSourceProject: draft.fundSourceProject,
    needsReview: draft.needsReview,
    paymentMethod: draft.paymentMethod,
    vendorDebtVendor: draft.vendorDebtVendor,
  };
}
