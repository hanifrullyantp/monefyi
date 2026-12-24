export type EstimatorIntent = 'quick_quote' | 'design_first' | 'revise_existing' | 'full_rab';

export type IntentCandidate = { estimationId: string; label: string };

export interface IntentContext {
  candidates?: readonly IntentCandidate[];
  hasExistingDeal?: boolean;
}

export interface IntentDecision {
  intent: EstimatorIntent;
  confidence: number;
  reason: string;
  missing: string[];
  candidates: IntentCandidate[];
}

const REVISION_RE = /\b(?:ubah|ganti|revisi|revisi(?:kan)?|update|edit|perbaiki|tambahkan|hapus)\b[\s\S]*\b(?:penawaran|estimasi|estimator|quotation|rab|bu|pak|mbak|mas)\b|\b(?:penawaran|estimasi|estimator|quotation|rab)\b[\s\S]*\b(?:ubah|ganti|revisi|update|edit)\b/i;
const RAB_RE = /\b(?:rab|rencana\s+anggaran|hitung|kalkulasi)\b[\s\S]*\b(?:rumah|bangunan|lantai|m[²2]|meter persegi)\b|\b(?:rumah|bangunan)\b[\s\S]*\b(?:rab|rencana\s+anggaran)\b/i;
const DESIGN_RE = /\b(?:desain|design|rancang|buatkan|buat)\b[\s\S]*\b(?:dapur|kitchen|kabinet|wardrobe|lemari|rumah|ruang|minimalis|layout|denah)\b/i;
const QUOTE_RE = /\b(?:penawaran|quotation|estimasi|estimator|harga|quote|kitchen\s*set|kabinet|wardrobe|lemari)\b/i;

function clean(text: string): string {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

/** Routes command text without inventing an organization, deal, or identifier. */
export function routeEstimatorIntent(text: string, ctx: IntentContext = {}): IntentDecision {
  const input = clean(text);
  const candidates = [...(ctx.candidates ?? [])];
  const missing: string[] = [];

  let intent: EstimatorIntent = 'quick_quote';
  let confidence = 0.5;
  let reason = 'Permintaan tampak seperti penawaran cepat.';

  if (REVISION_RE.test(input)) {
    intent = 'revise_existing';
    confidence = 0.92;
    reason = 'Perintah menyebut perubahan pada penawaran atau estimasi yang sudah ada.';
    if (candidates.length === 0 && !ctx.hasExistingDeal) missing.push('estimasi yang akan direvisi');
  } else if (RAB_RE.test(input)) {
    intent = 'full_rab';
    confidence = 0.92;
    reason = 'Perintah meminta perhitungan RAB bangunan.';
  } else if (DESIGN_RE.test(input)) {
    intent = 'design_first';
    confidence = 0.88;
    reason = 'Perintah meminta desain atau rancangan sebelum penawaran.';
  } else if (QUOTE_RE.test(input)) {
    intent = 'quick_quote';
    confidence = 0.78;
    reason = 'Perintah menyebut penawaran atau item estimator.';
  } else {
    confidence = 0.35;
    reason = 'Belum ada sinyal intent estimator yang cukup kuat.';
    missing.push('tujuan: desain, RAB, revisi estimasi, atau penawaran');
  }

  const needsChoice = confidence < 0.6 || (intent === 'revise_existing' && candidates.length > 1);
  return {
    intent,
    confidence: needsChoice ? Math.min(confidence, 0.59) : confidence,
    reason: needsChoice ? `${reason} Pilih estimasi yang dimaksud.` : reason,
    missing,
    candidates,
  };
}
