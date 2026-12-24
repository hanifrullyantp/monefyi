import { parseEstimatorChatPrompt } from '../../lib/chat/estimatorChatParser';
import { calcItemRow, emptyItem, normalizeEstimationItem } from '../../lib/estimatorCalc';
import { createEstimation, generateEstimationCode, newEstimationDraft } from '../estimatorService';
import { loadPricelistItems } from '../pricelistService';
import { loadOrCreateDeal } from './dealMemoryService';
import { routeEstimatorIntent, type EstimatorIntent, type IntentDecision } from './estimatorIntentRouter';
import type { Estimation, EstimationFormDraft, PricelistItem } from '../../types/estimator';

export type ManagerBrief = {
  text: string;
  intent: EstimatorIntent;
  decision: IntentDecision;
  dimensions: { widthM?: number; depthM?: number; heightM?: number };
  fixtures: string[];
  tier?: 1 | 2;
  fields: string[];
};

const DIM_RE = /(?:p(?:anjang)?|lebar|width|tinggi|depth|kedalaman|h)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(m|cm|mm)?/gi;
const NUMBER_M_RE = /(\d+(?:[.,]\d+)?)\s*(m|meter|cm|mm)\b/gi;
const FIXTURE_WORDS = ['sink', 'kompor', 'hood', 'kulkas', 'laci', 'rak', 'tv', 'meja', 'pintu', 'jendela', 'toilet', 'wastafel'];

function numberInMeters(value: string, unit?: string): number {
  const n = Number(value.replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (unit?.toLowerCase() === 'cm') return n / 100;
  if (unit?.toLowerCase() === 'mm') return n / 1000;
  return n;
}

function normalizedText(text: string): string {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

export function extractManagerBrief(text: string): ManagerBrief {
  const clean = normalizedText(text);
  const decision = routeEstimatorIntent(clean);
  const dimensions: ManagerBrief['dimensions'] = {};
  const keyed = [...clean.matchAll(DIM_RE)];
  for (const match of keyed) {
    const key = match[0].toLowerCase();
    const value = numberInMeters(match[1], match[2]);
    if (/tinggi|height|\bh\b/.test(key)) dimensions.heightM = value;
    else if (/lebar|width|depth|kedalaman/.test(key)) dimensions.depthM = value;
    else dimensions.widthM = value;
  }
  if (dimensions.widthM == null) {
    const first = [...clean.matchAll(NUMBER_M_RE)][0];
    if (first) dimensions.widthM = numberInMeters(first[1], first[2]);
  }
  if (dimensions.depthM == null && /bentuk\s+l|l-shape/.test(clean.toLowerCase())) {
    const measurements = [...clean.matchAll(NUMBER_M_RE)];
    if (measurements[1]) dimensions.depthM = numberInMeters(measurements[1][1], measurements[1][2]);
  }
  if (dimensions.depthM == null) {
    const side = clean.match(/sisi\s+kedua\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(m|cm|mm)?/i);
    if (side) dimensions.depthM = numberInMeters(side[1], side[2]);
  }
  const lower = clean.toLowerCase();
  const fixtures = FIXTURE_WORDS.filter(word => lower.includes(word));
  const tier = /dua\s+(?:susun|tingkat)|2\s*(?:susun|tingkat)|double\s*stack/.test(lower) ? 2 : /satu\s+(?:susun|tingkat)|1\s*(?:susun|tingkat)/.test(lower) ? 1 : undefined;
  const fields: string[] = [];
  if (decision.intent === 'revise_existing') fields.push(...(decision.missing.length ? ['estimasiId'] : []));
  if (decision.intent === 'quick_quote' || decision.intent === 'design_first') {
    if (!dimensions.widthM) fields.push('panjang');
    if (lower.includes('l ') || /bentuk\s+l|l-shape/.test(lower)) {
      if (!dimensions.depthM) fields.push('sisi kedua');
    }
    if (!tier && /kabinet|lemari|wardrobe|kitchen|dapur/.test(lower)) fields.push('susun');
    if (!fixtures.length && /dapur|kitchen|lemari|wardrobe/.test(lower)) fields.push('fixture utama');
  }
  if (decision.intent === 'full_rab' && !dimensions.widthM) fields.push('luas bangunan');
  return { text: clean, intent: decision.intent, decision, dimensions, fixtures, tier, fields: [...new Set(fields)] };
}

function pricedItemsForBrief(brief: ManagerBrief, items: PricelistItem[]) {
  const terms = brief.text.toLowerCase().split(/\s+/).filter(term => term.length > 2);
  const matches = items.filter(item => {
    const haystack = `${item.name} ${item.product ?? ''} ${item.category ?? ''}`.toLowerCase();
    return terms.some(term => haystack.includes(term)) || (brief.fixtures.length > 0 && brief.fixtures.some(f => haystack.includes(f)));
  }).slice(0, 8);
  const qty = Math.max(1, brief.dimensions.widthM ?? 1);
  return matches.map((item, index) => {
    const base = {
    ...emptyItem(index),
    pricelist_item_id: item.id,
    name: item.name,
    category: item.category ?? 'material',
    unit: item.unit || 'pcs',
    qty,
    hpp_per_unit: Number(item.base_cost),
    margin_pct: Number(item.default_margin_pct),
    selling_price_per_unit: Number(item.selling_price),
    notes: `Pricelist organisasi: ${item.product ?? item.category ?? 'item'}`,
    };
    return normalizeEstimationItem({ ...base, ...calcItemRow(base, 'margin') });
  });
}

export async function createManagerEstimation(params: {
  orgId: string;
  userId: string;
  brief: ManagerBrief;
  customerName?: string;
  client?: { loadPricelistItems?: typeof loadPricelistItems; generateCode?: typeof generateEstimationCode; createEstimation?: typeof createEstimation; loadOrCreateDeal?: typeof loadOrCreateDeal };
}): Promise<{ estimation: Estimation; dealId: string }> {
  const services = params.client ?? {};
  const parserResult = parseEstimatorChatPrompt(params.brief.text);
  const catalog = await (services.loadPricelistItems ?? loadPricelistItems)(params.orgId);
  const pricedItems = parserResult.items.length > 0 ? parserResult.items : pricedItemsForBrief(params.brief, catalog);
  const code = await (services.generateCode ?? generateEstimationCode)(params.orgId);
  const draft: EstimationFormDraft = { ...newEstimationDraft(code), title: params.brief.text || 'Estimasi Manager', customer_name: params.customerName ?? '', items: pricedItems };
  const estimation = await (services.createEstimation ?? createEstimation)(params.orgId, params.userId, draft);
  const deal = await (services.loadOrCreateDeal ?? loadOrCreateDeal)(params.orgId, estimation.id, { queryText: params.brief.text });
  return { estimation, dealId: deal.envelope.dealId };
}
