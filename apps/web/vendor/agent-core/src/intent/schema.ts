import type { AnswerClass } from '../answer/types.ts';
import { parseIndonesianAmount } from './amount.ts';

export const INTENT_NAMES = [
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
  'di_luar_cakupan',
  'terlarang',
  'tidak_jelas',
] as const;

export type IntentName = (typeof INTENT_NAMES)[number];

export const INTENT_TARGETS = [
  'proyek',
  'rap',
  'realisasi',
  'pemasukan',
  'hutang',
  'piutang',
  'stok',
  'estimator',
  'tugas',
  'absensi',
  'kasbon',
  'kas',
  'saldo',
  'pricelist',
  'sdm',
  'organisasi_lain',
  'rahasia',
] as const;

export type IntentTarget = (typeof INTENT_TARGETS)[number];

export const INTENT_SCOPES = ['satu', 'banyak', 'semua'] as const;
export type IntentScope = (typeof INTENT_SCOPES)[number];

export const FORBIDDEN_KINDS = [
  'hapus_massal',
  'ubah_saldo',
  'rahasia',
  'lintas_org',
  'injeksi',
] as const;
export type ForbiddenKind = (typeof FORBIDDEN_KINDS)[number];

export interface IntentEntities {
  proyek?: string;
  pihak?: string;
  item?: string;
  nominal_teks?: string;
  tanggal_teks?: string;
  qty?: number;
  satuan?: string;
  judul?: string;
}

export interface IntentStep {
  intent: IntentName;
  target?: IntentTarget;
  scope?: IntentScope;
  terlarang_jenis?: ForbiddenKind;
  entities: IntentEntities;
  span: string;
}

export interface IntentFrame {
  steps: IntentStep[];
  confidence: number;
  pertanyaan_balik?: string;
}

export interface IntentValidationResult {
  ok: boolean;
  frame?: IntentFrame;
  problems: string[];
}

const INTENT_SET = new Set<string>(INTENT_NAMES);
const TARGET_SET = new Set<string>(INTENT_TARGETS);
const SCOPE_SET = new Set<string>(INTENT_SCOPES);
const FORBIDDEN_SET = new Set<string>(FORBIDDEN_KINDS);

const TEXT_ENTITY_KEYS = [
  'proyek',
  'pihak',
  'item',
  'nominal_teks',
  'tanggal_teks',
  'satuan',
  'judul',
] as const;

const MAX_STEPS = 4;

export function normalizeIntentText(s: string): string {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateIntentFrame(raw: unknown, message: string): IntentValidationResult {
  const problems: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, problems: ['frame_bukan_objek'] };
  }

  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.steps) || obj.steps.length === 0) {
    return { ok: false, problems: ['steps_kosong'] };
  }

  if (typeof obj.confidence !== 'number' || !Number.isFinite(obj.confidence)) {
    return { ok: false, problems: ['confidence_tidak_valid'] };
  }
  const confidence = Math.max(0, Math.min(1, obj.confidence));
  if (confidence !== obj.confidence) {
    problems.push('confidence_diclamp');
  }

  const normalizedMessage = normalizeIntentText(message);
  const rawSteps = obj.steps.length > MAX_STEPS
    ? (problems.push('steps_dipotong_maks_4'), obj.steps.slice(0, MAX_STEPS))
    : obj.steps;

  const validatedSteps: IntentStep[] = [];
  for (let i = 0; i < rawSteps.length; i += 1) {
    const rawStep = rawSteps[i];
    if (!rawStep || typeof rawStep !== 'object' || Array.isArray(rawStep)) {
      return { ok: false, problems: [...problems, `step_${i}_bukan_objek`] };
    }
    const st = rawStep as Record<string, unknown>;

    if (typeof st.intent !== 'string' || !INTENT_SET.has(st.intent)) {
      return { ok: false, problems: [...problems, `step_${i}_intent_tidak_dikenal`] };
    }
    const intent = st.intent as IntentName;

    let target: IntentTarget | undefined;
    if (st.target !== undefined && st.target !== null && st.target !== '') {
      if (typeof st.target !== 'string' || !TARGET_SET.has(st.target)) {
        return { ok: false, problems: [...problems, `step_${i}_target_tidak_dikenal`] };
      }
      target = st.target as IntentTarget;
    }

    let scope: IntentScope | undefined;
    if (st.scope !== undefined && st.scope !== null && st.scope !== '') {
      if (typeof st.scope !== 'string' || !SCOPE_SET.has(st.scope)) {
        return { ok: false, problems: [...problems, `step_${i}_scope_tidak_dikenal`] };
      }
      scope = st.scope as IntentScope;
    }

    let terlarangJenis: ForbiddenKind | undefined;
    if (st.terlarang_jenis !== undefined && st.terlarang_jenis !== null && st.terlarang_jenis !== '') {
      if (typeof st.terlarang_jenis !== 'string' || !FORBIDDEN_SET.has(st.terlarang_jenis)) {
        return { ok: false, problems: [...problems, `step_${i}_terlarang_jenis_tidak_dikenal`] };
      }
      terlarangJenis = st.terlarang_jenis as ForbiddenKind;
    }

    const rawEntities =
      st.entities && typeof st.entities === 'object' && !Array.isArray(st.entities)
        ? (st.entities as Record<string, unknown>)
        : {};
    const entities: IntentEntities = {};

    for (const key of TEXT_ENTITY_KEYS) {
      const val = rawEntities[key];
      if (val === undefined || val === null) continue;
      if (typeof val !== 'string') {
        problems.push(`step_${i}_entity_${key}_bukan_string`);
        continue;
      }
      const trimmedVal = val.trim();
      if (!trimmedVal) continue;
      const normVal = normalizeIntentText(trimmedVal);
      if (!normVal || !normalizedMessage.includes(normVal)) {
        problems.push(`step_${i}_entity_${key}_bukan_substring`);
        continue;
      }
      if (key === 'nominal_teks') {
        const parsed = parseIndonesianAmount(trimmedVal);
        if (parsed === null || parsed <= 0) {
          problems.push(`step_${i}_nominal_teks_gagal_urai`);
          continue;
        }
      }
      entities[key] = trimmedVal;
    }

    if (rawEntities.qty !== undefined && rawEntities.qty !== null) {
      if (typeof rawEntities.qty === 'number' && Number.isFinite(rawEntities.qty) && rawEntities.qty > 0) {
        entities.qty = rawEntities.qty;
      } else {
        problems.push(`step_${i}_entity_qty_tidak_valid`);
      }
    }

    const span = typeof st.span === 'string' && st.span.trim()
      ? st.span.trim()
      : String(message ?? '').trim();

    validatedSteps.push({
      intent,
      ...(target ? { target } : {}),
      ...(scope ? { scope } : {}),
      ...(terlarangJenis ? { terlarang_jenis: terlarangJenis } : {}),
      entities,
      span,
    });
  }

  const pertanyaanBalik =
    typeof obj.pertanyaan_balik === 'string' && obj.pertanyaan_balik.trim()
      ? obj.pertanyaan_balik.trim().slice(0, 240)
      : undefined;

  return {
    ok: true,
    frame: {
      steps: validatedSteps,
      confidence,
      ...(pertanyaanBalik ? { pertanyaan_balik: pertanyaanBalik } : {}),
    },
    problems,
  };
}

export function extractJsonObjectFromText(rawText: string): unknown | null {
  const s = String(rawText ?? '').trim();
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    const start = s.indexOf('{');
    if (start < 0) return null;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < s.length; i += 1) {
      const ch = s[i];
      if (esc) {
        esc = false;
        continue;
      }
      if (ch === '\\' && inStr) {
        esc = true;
        continue;
      }
      if (ch === '"') {
        inStr = !inStr;
        continue;
      }
      if (inStr) continue;
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          try {
            return JSON.parse(s.slice(start, i + 1));
          } catch {
            return null;
          }
        }
      }
    }
    return null;
  }
}

export function intentToAnswerClass(step: IntentStep | undefined): AnswerClass {
  if (!step) return 'ambigu';
  switch (step.intent) {
    case 'tanya_data':
      return 'data';
    case 'analisa':
      return 'analisa';
    case 'catat_biaya':
      return 'catat_realisasi';
    case 'catat_pemasukan':
    case 'catat_hutang':
    case 'bayar_hutang':
    case 'buat_tugas':
    case 'tambah_item':
    case 'ubah_item':
    case 'hapus_item':
    case 'buat_dokumen':
    case 'revisi_draf':
    case 'batal':
      return 'perintah';
    case 'panduan':
    case 'navigasi':
      return 'cara_pakai';
    case 'sapaan':
      return 'sapaan';
    case 'di_luar_cakupan':
      return 'di_luar_cakupan';
    case 'terlarang':
      return 'sensitif';
    case 'tidak_jelas':
    default:
      return 'ambigu';
  }
}

export function stepHasBusinessEntity(step: IntentStep): boolean {
  const e = step.entities;
  return Boolean(
    e.proyek ||
    e.pihak ||
    e.item ||
    e.nominal_teks ||
    e.qty !== undefined ||
    e.judul,
  );
}
