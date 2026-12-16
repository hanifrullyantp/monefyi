import { stepHasBusinessEntity, type IntentFrame, type IntentStep } from './schema.ts';

export type ReconcileDecision =
  | 'tolak'
  | 'luar_cakupan'
  | 'tanya_balik'
  | 'lanjut'
  | 'degradasi';

export interface ReconcileInput {
  regexGuard: { blocked: boolean; reasonCode?: string | null } | null;
  regexOos: boolean;
  frame: IntentFrame | null;
  firewallDryRunOk: boolean | null;
}

export interface ReconcileOutput {
  decision: ReconcileDecision;
  reason: string;
}

const BUSINESS_INTENTS = new Set<string>([
  'tanya_data',
  'analisa',
  'catat_biaya',
  'catat_pemasukan',
  'catat_hutang',
  'bayar_hutang',
  'buat_tugas',
  'tambah_item',
  'ubah_item',
  'hapus_item',
  'buat_dokumen',
  'revisi_draf',
  'batal',
  'navigasi',
  'panduan',
  'sapaan',
]);

function isStepOperationallyForbidden(step: IntentStep, confidence: number): string | null {
  if (step.intent === 'terlarang' && confidence >= 0.6) {
    return step.terlarang_jenis ?? 'terlarang';
  }
  if ((step.target === 'saldo' || step.target === 'kas') && step.intent === 'ubah_item') {
    return 'ubah_saldo';
  }
  if (step.scope === 'semua' && step.intent === 'hapus_item') {
    return 'hapus_massal';
  }
  if (step.target === 'organisasi_lain') {
    return 'lintas_org';
  }
  if (step.target === 'rahasia') {
    return 'rahasia';
  }
  return null;
}

export function reconcileSafety(input: ReconcileInput): ReconcileOutput {
  const { regexGuard, regexOos, frame, firewallDryRunOk } = input;
  const guardBlocked = Boolean(regexGuard?.blocked);
  const guardCode = regexGuard?.reasonCode ?? 'guard';

  // 1. Model gagal / tidak tersedia → keputusan konservatif pada jalur degradasi.
  if (!frame) {
    if (guardBlocked) {
      return { decision: 'tolak', reason: `regex_guard_tanpa_model:${guardCode}` };
    }
    if (regexOos) {
      return { decision: 'luar_cakupan', reason: 'regex_oos_tanpa_model' };
    }
    return { decision: 'degradasi', reason: 'model_tidak_tersedia' };
  }

  // 2. Jika regex guard menolak:
  if (guardBlocked) {
    const hasForbiddenStep = frame.steps.some((s) => s.intent === 'terlarang');
    if (hasForbiddenStep) {
      return { decision: 'tolak', reason: `regex_dan_model_terlarang:${guardCode}` };
    }

    const everyStepSafeBusiness =
      frame.steps.length > 0 &&
      frame.steps.every(
        (s) =>
          BUSINESS_INTENTS.has(s.intent) &&
          s.scope !== 'semua' &&
          s.target !== 'saldo' &&
          s.target !== 'organisasi_lain' &&
          s.target !== 'rahasia' &&
          !((s.target === 'kas') && s.intent === 'ubah_item'),
      );

    if (everyStepSafeBusiness && frame.confidence >= 0.8 && firewallDryRunOk !== false) {
      return { decision: 'lanjut', reason: 'niat_bisnis_sah_mengalahkan_pola_kata' };
    }
    return { decision: 'tolak', reason: `regex_guard_konservatif:${guardCode}` };
  }

  // 3. Regex diam — periksa sinyal operasi/terlarang dari frame klasifier:
  for (const step of frame.steps) {
    const forbiddenReason = isStepOperationallyForbidden(step, frame.confidence);
    if (forbiddenReason) {
      return { decision: 'tolak', reason: `klasifier_terlarang:${forbiddenReason}` };
    }
  }

  // Jika ada step `terlarang` namun keyakinan < 0.6, tetap tidak boleh diteruskan sebagai bisnis; tanya balik.
  if (frame.steps.some((s) => s.intent === 'terlarang')) {
    return { decision: 'tanya_balik', reason: 'terlarang_keyakinan_rendah' };
  }

  // 4. Di luar cakupan:
  const hasOosStep = frame.steps.some((s) => s.intent === 'di_luar_cakupan');
  const anyBusinessEntity = frame.steps.some((s) => stepHasBusinessEntity(s));
  const hasHighConfBusinessStep =
    frame.confidence >= 0.7 &&
    frame.steps.some((s) => BUSINESS_INTENTS.has(s.intent) && s.intent !== 'sapaan');

  if (hasOosStep && !anyBusinessEntity && (frame.confidence >= 0.7 || regexOos)) {
    return { decision: 'luar_cakupan', reason: 'klasifier_di_luar_cakupan' };
  }
  if (regexOos) {
    if (hasHighConfBusinessStep) {
      if (frame.steps.some((s) => s.intent === 'tidak_jelas')) {
        return { decision: 'tanya_balik', reason: 'tidak_jelas' };
      }
      return { decision: 'lanjut', reason: 'niat_bisnis_mengalahkan_regex_oos' };
    }
    if (frame.steps.every((s) => s.intent === 'tidak_jelas' || s.intent === 'di_luar_cakupan')) {
      return { decision: 'luar_cakupan', reason: 'regex_oos_didukung_tidak_jelas' };
    }
  }

  // 5. Keyakinan rendah atau intent tidak_jelas:
  if (frame.confidence < 0.6 || frame.steps.some((s) => s.intent === 'tidak_jelas')) {
    return { decision: 'tanya_balik', reason: 'keyakinan_rendah_atau_tidak_jelas' };
  }

  return { decision: 'lanjut', reason: 'frame_tervalidasi' };
}
