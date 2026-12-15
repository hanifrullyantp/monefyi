import {
  findMatchingProjectWithMeta,
  stripHonorific,
  type ProjectRefItem,
} from '@agent-core/realization';
import {
  calcItemRow,
  emptyItem,
  hppFromSellingAndMargin,
  marginFromSelling,
  normalizeEstimationItem,
  roundIdr,
} from '../estimatorCalc';
import type { EstimationItemDraft, PricelistCategory } from '../../types/estimator';
import type { ChatEntityRef } from './chatBlocks';
import type { PageContextDescriptor } from './pageContextRegistry';

export interface ParsedEstimatorComponentLine {
  label: string;
  amount: number;
}

export interface ParsedEstimatorChatResult {
  headerText: string;
  targetHint: string | null;
  explicitNewListRequested: boolean;
  items: EstimationItemDraft[];
  totalSelling: number;
  totalHpp: number;
  totalProfit: number;
  unparsedLines: string[];
}

export interface EstimatorProjectCandidate {
  id: string;
  name: string;
  client_name?: string | null;
  location?: string | null;
  status?: string | null;
  source_estimation_id?: string | null;
}

export interface EstimatorExistingEstimation {
  id: string;
  code?: string | null;
  title?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_address?: string | null;
  project_id?: string | null;
  converted_project_id?: string | null;
  status?: string | null;
}

export interface ResolvedEstimatorTarget {
  mode: 'append_existing' | 'create_new';
  existingEstimation: EstimatorExistingEstimation | null;
  candidateEstimations: EstimatorExistingEstimation[];
  projectId: string | null;
  projectName: string | null;
  customerName: string | null;
  customerPhone: string | null;
  customerAddress: string | null;
  matchedVia: 'ref' | 'context' | 'name' | 'alias' | 'owner' | 'location' | 'estimation' | 'fuzzy' | null;
  existingEstimationsCount: number;
  suggestedTitle: string;
  ambiguousProjects: EstimatorProjectCandidate[];
}

const AMOUNT_TOKEN_RE = /(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(juta|jt|ribu|rb|k)?\b/i;

const UNIT_PATTERN =
  /\b(m2|m²|m3|m³|ls|unit|set|pcs|bh|buah|titik|btg|batang|lbr|lembar|hari|hr|pkt|paket|kg|sak|m)\b/i;

const PURE_COMPONENT_HEAD_RE =
  /^(?:barang|material|bahan|upah|jasa|tenaga|ongkos|alat)\b\s*[:\-]\s*(?:rp\.?\s*)?\d/i;

export const EXPLICIT_NEW_ESTIMATION_DOC_RE =
  /\b(?:buat(?:kan)?|bikin(?:kan)?|siapkan)\s+(?:dokumen\s+|file\s+)?(?:estimator|estimasi|penawaran|rab|sph|quotation)\s+baru\b|\bdaftar\s+estimator\s+baru\b/i;

const EXPLICIT_ESTIMATOR_CMD_RE =
  /\b(?:masukkan|masukin|input|tambah(?:kan|in)?|buat(?:kan)?|bikin(?:kan)?|siapkan|isi(?:kan)?(?!\s*(?:nya|item|pekerjaan|dari|daftar)\b))\b[\s\S]{0,90}\b(?:estimator|estimasi|penawaran|rab|sph|quotation)\b|^(?:tolong\s+|coba\s+|bantu\s+|mohon\s+)?(?:di\s+|ke\s+|pada\s+)?estimator\b/i;

const READ_QUESTION_RE =
  /^(?:(?:tolong|coba|bantu|mohon)\s+)?(?:berapa|brp|siapa|kapan|apakah|bagaimana|gimana|cara|apa|kenapa|cek|lihat|tampilkan|daftar|baca(?:kan)?|sebut(?:kan)?|perlihatkan|tunjukkan|absen(?:in|kan)?|untuk\s+)\b/i;

export function parseRupiahToken(raw: string): number {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return 0;

  const jt = s.match(/(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(?:juta|jt)\b/);
  if (jt) {
    const val = Number(jt[1].replace(',', '.'));
    return Number.isFinite(val) && val > 0 ? Math.round(val * 1_000_000) : 0;
  }

  const rb = s.match(/(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(?:ribu|rb|k)\b/);
  if (rb) {
    const val = Number(rb[1].replace(',', '.'));
    return Number.isFinite(val) && val > 0 ? Math.round(val * 1_000) : 0;
  }

  const grouped = s.match(/(?:rp\.?\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{1,3}(?:,\d{3})+|\d+)/);
  if (!grouped) return 0;

  let numStr = grouped[1];
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(numStr)) {
    numStr = numStr.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+$/.test(numStr)) {
    numStr = numStr.replace(/,/g, '');
  } else {
    numStr = numStr.replace(',', '.');
  }
  const n = Number(numStr);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function formatRupiahCompact(amount: number): string {
  return `Rp ${Math.round(Math.max(0, amount)).toLocaleString('id-ID')}`;
}

const NON_ESTIMATOR_DOMAIN_CMD_RE =
  /\b(?:rap|rencana\s+anggaran\s+proyek|realisasi|pengeluaran|catat\s+biaya|beli\s+|bayar\s+|pemasukan|terima\s+(?:dp|termin|uang|pelunasan)|hutang|piutang|pricelist|katalog\s+harga|tahapan\s+pekerjaan|work\s*item|gantt|update\s+progres|buat\s+proyek\s+baru|tambah(?:kan)?\s+tugas|ingatkan\s+saya)\b/i;

const ESTIMATOR_ITEM_EDIT_OR_REMOVE_RE =
  /^(?:tolong\s+|coba\s+)?(?:hapus(?:kan)?|ubah|ganti|revisi|update)\s+(?:item\s+|baris\s+|harga\s+|nilai\s+)/i;

/**
 * Menentukan apakah prompt chat pemilik merupakan perintah pembuatan/penambahan daftar Estimator.
 */
export function isEstimatorCreationPrompt(
  rawText: string,
  pageContext?: PageContextDescriptor | null,
): boolean {
  const clean = String(rawText ?? '').trim();
  if (!clean) return false;
  if (READ_QUESTION_RE.test(clean) && !/\n/.test(clean)) return false;
  if (ESTIMATOR_ITEM_EDIT_OR_REMOVE_RE.test(clean)) return false;
  if (
    /\b(?:todo(?:\s+list)?|tugas|task|pengingat|reminder|follow\s*up)\b/i.test(clean) &&
    !/\b(?:item|pekerjaan)\s*:/i.test(clean) &&
    !/\n/.test(clean)
  ) {
    return false;
  }
  if (EXPLICIT_ESTIMATOR_CMD_RE.test(clean)) return true;

  if (pageContext?.domain === 'estimator' && !NON_ESTIMATOR_DOMAIN_CMD_RE.test(clean)) {
    const parsed = parseEstimatorChatPrompt(clean);
    if (parsed.items.length > 0) return true;
  }
  return false;
}

/**
 * Mem-parse sub-baris rincian komponen, misalnya:
 * - "Barang: Rp450.000 + Upah: Rp250.000"
 * - "Housing: Rp39.000 + Bohlam: Rp20.000 + Upah: Rp35.000"
 * - "Selang regulator: Rp80.000 + Upah: Rp100.000"
 */
export function parseComponentBreakdownLine(line: string): ParsedEstimatorComponentLine[] | null {
  const trimmed = line.replace(/^[-–•*]\s*/, '').trim();
  if (!trimmed) return null;

  const plusParts = trimmed.split(/\s*\+\s*/).filter(Boolean);
  if (plusParts.length >= 2) {
    const parsedParts: ParsedEstimatorComponentLine[] = [];
    for (const part of plusParts) {
      const m = part.match(/^([A-Za-zÀ-ÿ0-9/().,&\-\s]{2,48}?)\s*[:\-–]?\s*(?:rp\.?\s*)(\d[\d.,]*(?:\s*(?:jt|juta|rb|ribu|k))?)\s*$/i)
        || part.match(/^([A-Za-zÀ-ÿ/().,&\-\s]{2,48}?)\s+(\d{1,3}(?:\.\d{3})+|\d+(?:[.,]\d+)?\s*(?:jt|juta|rb|ribu|k))\s*$/i);
      if (!m) return null;
      const label = m[1].replace(/[:\-–]+$/, '').trim();
      const amount = parseRupiahToken(m[2]);
      if (!label || amount <= 0) return null;
      parsedParts.push({ label, amount });
    }
    return parsedParts.length >= 2 ? parsedParts : null;
  }

  if (PURE_COMPONENT_HEAD_RE.test(trimmed)) {
    const m = trimmed.match(/^([A-Za-zÀ-ÿ\s]{2,32}?)\s*[:\-]\s*(.+)$/);
    if (m) {
      const amount = parseRupiahToken(m[2]);
      if (amount > 0) {
        return [{ label: m[1].trim(), amount }];
      }
    }
  }

  return null;
}

function inferCategoryFromBreakdown(
  itemName: string,
  parts: ParsedEstimatorComponentLine[],
): PricelistCategory {
  const joined = `${itemName} ${parts.map((p) => p.label).join(' ')}`.toLowerCase();
  const hasUpah = /\b(upah|jasa|tenaga|ongkos|servis|pasang|ganti|buat|nambah)\b/.test(joined);
  const hasMaterial = /\b(barang|material|bahan|housing|bohlam|selang|regulator|fan|sink|stop\s*kontak)\b/.test(joined);
  if (hasUpah && hasMaterial) return 'borongan';
  if (hasUpah && parts.length > 0 && parts.every((p) => /\b(upah|jasa|tenaga|ongkos)\b/i.test(p.label))) {
    return 'upah';
  }
  return 'material';
}

function extractHeaderTargetHint(headerLines: string[]): string | null {
  const header = headerLines.join(' ').trim();
  if (!header) return null;

  // Hilangkan perintah depan & kata estimator/daftar/proyek untuk menyisakan petunjuk proyek/owner
  const patterns: RegExp[] = [
    /\b(?:estimator|estimasi|penawaran|rab|sph|quotation)\s+(?:untuk\s+|pada\s+|di\s+|ke\s+)?(?:proyek|project|owner|klien)\s+(.+)$/i,
    /\b(?:estimator|estimasi|penawaran|rab|sph|quotation)\s+(?:untuk\s+|pada\s+|di\s+|ke\s+)(.+)$/i,
    /\b(?:proyek|project|owner|klien)\s+(.+)$/i,
  ];
  for (const re of patterns) {
    const m = header.match(re);
    if (m && m[1]) {
      const cleaned = m[1]
        .replace(/[@#:]/g, ' ')
        .replace(/\b(baru|daftar baru|item baru|tambahan|please|tolong|dong|ya)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned.length >= 2) return cleaned;
    }
  }
  return null;
}

function extractMainItemLine(line: string): {
  name: string;
  qty: number;
  unit: string;
  totalAmount: number;
} | null {
  const stripped = line.replace(/^\s*(?:\d+[.)]|[-–•*])\s*/, '').trim();
  if (!stripped) return null;

  // Pola 1: "Nama pekerjaan: Rp 700.000" atau "Nama pekerjaan - Rp700.000" atau "Nama pekerjaan Rp700.000"
  const trailingMatch =
    stripped.match(/^(.+?)\s*:\s*(?:rp\.?\s*)([\d.,]+(?:\s*(?:jt|juta|rb|ribu|k))?)\s*$/i) ||
    stripped.match(/^(.+?)\s+(?:rp\.?\s*)([\d.,]+(?:\s*(?:jt|juta|rb|ribu|k))?)\s*$/i) ||
    stripped.match(/^(.+?)\s*[-–]\s*(?:rp\.?\s*)?(\d{1,3}(?:\.\d{3})+|\d+(?:[.,]\d+)?\s*(?:jt|juta|rb|ribu|k))\s*$/i);

  if (!trailingMatch) return null;

  let rawName = trailingMatch[1].trim().replace(/[:\-–\s]+$/, '').trim();
  const totalAmount = parseRupiahToken(trailingMatch[2]);
  if (!rawName || totalAmount <= 0) return null;

  // Opsional qty & satuan di awal atau akhir nama item, mis. "2 unit ..." atau "... (2 pcs)"
  let qty = 1;
  let unit = 'ls';

  const prefixQty = rawName.match(/^(\d+(?:[.,]\d+)?)\s*(m2|m²|m3|m³|ls|unit|set|pcs|bh|buah|titik|btg|batang|lbr|lembar|hari|hr|pkt|paket|kg|sak|m)\s+(.+)$/i);
  if (prefixQty) {
    const q = parseFloat(prefixQty[1].replace(',', '.'));
    if (Number.isFinite(q) && q > 0) {
      qty = q;
      unit = prefixQty[2].toLowerCase().replace('m²', 'm2').replace('m³', 'm3');
      rawName = prefixQty[3].trim();
    }
  } else {
    const unitHint = rawName.match(UNIT_PATTERN);
    if (unitHint && /\d/.test(rawName)) {
      const qtyBeforeUnit = rawName.match(/(\d+(?:[.,]\d+)?)\s*(m2|m²|m3|m³|ls|unit|set|pcs|bh|buah|titik|btg|batang|lbr|lembar|hari|hr|pkt|paket|kg|sak|m)\b/i);
      if (qtyBeforeUnit) {
        const q = parseFloat(qtyBeforeUnit[1].replace(',', '.'));
        if (Number.isFinite(q) && q > 0) {
          qty = q;
          unit = qtyBeforeUnit[2].toLowerCase().replace('m²', 'm2').replace('m³', 'm3');
        }
      }
    }
  }

  return { name: rawName, qty, unit, totalAmount };
}

/**
 * Mengurai prompt multi-baris Estimator beserta sub-baris rincian komponen (Material + Upah, dll.)
 * dengan hasil angka presisi menggunakan kalkulator resmi estimatorCalc.ts.
 */
export function parseEstimatorChatPrompt(rawText: string): ParsedEstimatorChatResult {
  const lines = String(rawText ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const headerLines: string[] = [];
  const unparsedLines: string[] = [];
  const parsedDrafts: Array<{
    name: string;
    qty: number;
    unit: string;
    totalAmount: number;
    components: ParsedEstimatorComponentLine[];
  }> = [];

  for (const line of lines) {
    const maybeComp = parsedDrafts.length > 0 ? parseComponentBreakdownLine(line) : null;
    if (maybeComp) {
      const prev = parsedDrafts[parsedDrafts.length - 1];
      prev.components.push(...maybeComp);
      continue;
    }

    const maybeMain = extractMainItemLine(line);
    if (maybeMain && (!EXPLICIT_ESTIMATOR_CMD_RE.test(line) || AMOUNT_TOKEN_RE.test(line))) {
      parsedDrafts.push({ ...maybeMain, components: [] });
      continue;
    }

    if (parsedDrafts.length === 0) {
      headerLines.push(line);
    } else {
      unparsedLines.push(line);
    }
  }

  const items: EstimationItemDraft[] = parsedDrafts.map((entry, idx) => {
    const base = emptyItem(idx);
    const qty = entry.qty > 0 ? entry.qty : 1;
    const sellingPerUnit = roundIdr(entry.totalAmount / qty);
    const compSum = entry.components.reduce((s, c) => s + c.amount, 0);
    const notes = entry.components.length
      ? entry.components.map((c) => `${c.label}: ${formatRupiahCompact(c.amount)}`).join(' + ')
      : '';
    const category = inferCategoryFromBreakdown(entry.name, entry.components);

    let marginPct = 0;
    let hppPerUnit = sellingPerUnit;
    if (compSum > 0 && compSum < entry.totalAmount) {
      const rawHppUnit = roundIdr(compSum / qty);
      marginPct = marginFromSelling(rawHppUnit, sellingPerUnit);
      hppPerUnit = hppFromSellingAndMargin(sellingPerUnit, marginPct);
    }

    const draft: EstimationItemDraft = {
      ...base,
      name: entry.name,
      category,
      unit: entry.unit,
      qty,
      hpp_per_unit: hppPerUnit,
      margin_pct: marginPct,
      selling_price_per_unit: sellingPerUnit,
      notes,
      sort_order: idx,
    };
    const computed = calcItemRow(draft, 'margin');
    return normalizeEstimationItem({ ...draft, ...computed });
  });

  const totalSelling = items.reduce((s, i) => s + (Number(i.total_selling) || 0), 0);
  const totalHpp = items.reduce((s, i) => s + (Number(i.total_hpp) || 0), 0);
  const totalProfit = items.reduce((s, i) => s + (Number(i.total_profit) || 0), 0);
  const headerText = headerLines.join(' ').trim();
  const targetHint = extractHeaderTargetHint(headerLines);

  return {
    headerText,
    targetHint,
    explicitNewListRequested: EXPLICIT_ESTIMATOR_CMD_RE.test(rawText),
    items,
    totalSelling,
    totalHpp,
    totalProfit,
    unparsedLines,
  };
}

function estimationMatchesHint(est: EstimatorExistingEstimation, hint: string): boolean {
  const lower = hint.trim().toLowerCase();
  const core = stripHonorific(lower).toLowerCase() || lower;
  if (!core) return false;
  const title = String(est.title ?? '').trim().toLowerCase();
  const cust = String(est.customer_name ?? '').trim().toLowerCase();
  const custCore = stripHonorific(cust).toLowerCase();
  const addr = String(est.customer_address ?? '').trim().toLowerCase();
  const code = String(est.code ?? '').trim().toLowerCase();
  return (
    title === lower ||
    title.includes(core) ||
    cust === lower ||
    custCore === core ||
    (core.length >= 3 && custCore.split(/\s+/).includes(core)) ||
    (core.length >= 3 && addr.includes(core)) ||
    code === lower
  );
}

/**
 * Mencocokkan target proyek & nama owner (mis. menyebut "verita" -> proyek "Kc Karet" / Owner "Verita")
 * lintas tabel planner_projects & planner_estimations.
 */
export function resolveEstimatorTargetProjectAndOwner(params: {
  targetHint: string | null;
  rawText: string;
  refs?: readonly ChatEntityRef[];
  pageContext?: PageContextDescriptor | null;
  projects: readonly EstimatorProjectCandidate[];
  estimations: readonly EstimatorExistingEstimation[];
}): ResolvedEstimatorTarget {
  const { targetHint, rawText, refs = [], pageContext, projects, estimations } = params;
  const projRefs: ProjectRefItem[] = projects.map((p) => ({
    id: p.id,
    name: p.name,
    client_name: p.client_name ?? null,
    location: p.location ?? null,
    status: p.status ?? null,
  }));

  let matchedProj: EstimatorProjectCandidate | null = null;
  let matchedEst: EstimatorExistingEstimation | null = null;
  let matchedVia: ResolvedEstimatorTarget['matchedVia'] = null;
  let ambiguousProjects: EstimatorProjectCandidate[] = [];

  // 1. Cek @mention eksplisit lebih dulu
  const projMention = refs.find((r) => r.tipe === 'proyek');
  const estMention = refs.find((r) => r.tipe === 'estimasi');
  if (projMention) {
    matchedProj = projects.find((p) => p.id === projMention.id) ?? null;
    if (matchedProj) matchedVia = 'ref';
  }
  if (!matchedProj && estMention) {
    matchedEst = estimations.find((e) => e.id === estMention.id) ?? null;
    if (matchedEst) {
      matchedVia = 'ref';
      const pid = matchedEst.converted_project_id || matchedEst.project_id;
      if (pid) matchedProj = projects.find((p) => p.id === pid) ?? null;
    }
  } else if (estMention) {
    matchedEst = estimations.find((e) => e.id === estMention.id) ?? null;
  }

  // 2. Pencocokan teks targetHint / header terhadap projects & estimations
  const hintCandidate = targetHint || rawText.split(/\r?\n/)[0] || '';
  if (!matchedProj && !matchedEst && hintCandidate) {
    const hit = findMatchingProjectWithMeta(hintCandidate, projRefs);
    if (hit.project) {
      matchedProj = projects.find((p) => p.id === hit.project!.id) ?? null;
      matchedVia = hit.matchedVia ?? 'owner';
    } else if (hit.ambiguousCandidates.length > 1) {
      const ids = new Set(hit.ambiguousCandidates.map((c) => c.id));
      ambiguousProjects = projects.filter((p) => ids.has(p.id));
    }

    if (!matchedProj && !ambiguousProjects.length) {
      const estHits = estimations.filter((e) => estimationMatchesHint(e, hintCandidate));
      if (estHits.length >= 1) {
        matchedEst = estHits[0];
        matchedVia = 'estimation';
        const pid = matchedEst.converted_project_id || matchedEst.project_id;
        if (pid) matchedProj = projects.find((p) => p.id === pid) ?? null;
      }
    }
  }

  // 2b. Bila sedang membuka Estimator detail dan targetHint kosong atau cocok dengan estimasi terbuka, pakai estimasi itu
  if (!matchedEst && pageContext?.routeKey === 'estimator_detail' && pageContext.entityId) {
    const activeEst = estimations.find((e) => e.id === pageContext.entityId) ?? {
      id: pageContext.entityId,
      title: pageContext.entityName ?? null,
      customer_name: pageContext.customerName ?? null,
      project_id: pageContext.linkedProjectId ?? null,
      converted_project_id: pageContext.linkedProjectId ?? null,
      status: null,
    };
    const activeHints = [activeEst.title, activeEst.customer_name, matchedProj?.name]
      .filter(Boolean)
      .map((s) => stripHonorific(String(s)).toLowerCase());
    const hintCore = stripHonorific(targetHint || '').toLowerCase();
    const matchesOpen =
      !targetHint ||
      activeHints.some((h) => h && (h.includes(hintCore) || hintCore.includes(h)));
    if (matchesOpen) {
      matchedEst = activeEst;
      if (!matchedVia) matchedVia = 'context';
      const pid = pageContext.linkedProjectId || activeEst.converted_project_id || activeEst.project_id;
      if (!matchedProj && pid) matchedProj = projects.find((p) => p.id === pid) ?? null;
    }
  }

  // 3. Fallback ke konteks halaman aktif bila tidak ada hint spesifik di teks
  if (!matchedProj && !matchedEst && !targetHint && pageContext) {
    if (pageContext.entityType === 'proyek' && pageContext.entityId) {
      matchedProj = projects.find((p) => p.id === pageContext.entityId) ?? null;
      if (matchedProj) matchedVia = 'context';
    } else if (pageContext.entityType === 'estimasi' && pageContext.entityId) {
      matchedEst = estimations.find((e) => e.id === pageContext.entityId) ?? null;
      const pid = pageContext.linkedProjectId || matchedEst?.converted_project_id || matchedEst?.project_id;
      if (pid) matchedProj = projects.find((p) => p.id === pid) ?? null;
      if (matchedProj || matchedEst) matchedVia = 'context';
    }
  }

  // 4. Hubungkan silang proyek <-> estimasi yang sudah ada dan pilih estimasi utama lebih dulu
  const rawRelated = estimations.filter((e) => {
    if (matchedEst && e.id === matchedEst.id) return true;
    if (matchedProj) {
      if (e.project_id === matchedProj.id || e.converted_project_id === matchedProj.id) return true;
      if (matchedProj.source_estimation_id && e.id === matchedProj.source_estimation_id) return true;
      const pOwner = stripHonorific(matchedProj.client_name ?? '').toLowerCase();
      const eOwner = stripHonorific(e.customer_name ?? '').toLowerCase();
      const projFirstToken = matchedProj.name.toLowerCase().split(/\s+/)[0] || '';
      if (pOwner.length >= 3 && pOwner === eOwner && (!projFirstToken || e.title?.toLowerCase().includes(projFirstToken))) {
        return true;
      }
    }
    return false;
  });

  const nonRejected = rawRelated.filter((e) => e.status !== 'rejected');
  const poolToScore = nonRejected.length > 0 ? nonRejected : rawRelated;

  const scoreEst = (e: EstimatorExistingEstimation): number => {
    let score = 0;
    if (matchedEst && e.id === matchedEst.id) score += 80;
    if (matchedProj?.source_estimation_id && e.id === matchedProj.source_estimation_id) score += 100;
    if (matchedProj && (e.converted_project_id === matchedProj.id || e.project_id === matchedProj.id)) score += 60;
    if (!/pekerjaan\s+tambahan/i.test(e.title ?? '')) score += 30;
    if (matchedProj?.name && e.title?.trim().toLowerCase() === matchedProj.name.trim().toLowerCase()) score += 20;
    return score;
  };

  const candidateEstimations = [...poolToScore].sort((a, b) => scoreEst(b) - scoreEst(a));
  if (!matchedEst && candidateEstimations.length > 0) {
    matchedEst = candidateEstimations[0];
  } else if (
    matchedEst &&
    candidateEstimations.length > 0 &&
    !estMention &&
    pageContext?.entityId !== matchedEst.id &&
    scoreEst(candidateEstimations[0]) > scoreEst(matchedEst)
  ) {
    matchedEst = candidateEstimations[0];
  }

  const projectId = matchedProj?.id ?? matchedEst?.converted_project_id ?? matchedEst?.project_id ?? null;
  const projectName = matchedProj?.name ?? matchedEst?.title ?? null;
  const customerName =
    (matchedProj?.client_name || matchedEst?.customer_name || pageContext?.customerName || '').trim() || null;
  const customerPhone = matchedEst?.customer_phone?.trim() || null;
  const customerAddress = (matchedEst?.customer_address || matchedProj?.location || '').trim() || null;

  const explicitNewDoc = EXPLICIT_NEW_ESTIMATION_DOC_RE.test(rawText);
  const existingEstimation = matchedEst;
  const mode: ResolvedEstimatorTarget['mode'] =
    existingEstimation && !explicitNewDoc ? 'append_existing' : 'create_new';

  const baseTitle =
    projectName ||
    (customerName ? `Pekerjaan ${customerName}` : null) ||
    (targetHint ? targetHint : 'Estimasi Penawaran Baru');

  const existingCount = candidateEstimations.length;
  const suggestedTitle =
    mode === 'append_existing' && existingEstimation?.title
      ? existingEstimation.title
      : baseTitle;

  return {
    mode,
    existingEstimation,
    candidateEstimations,
    projectId,
    projectName,
    customerName,
    customerPhone,
    customerAddress,
    matchedVia,
    existingEstimationsCount: existingCount,
    suggestedTitle,
    ambiguousProjects,
  };
}
