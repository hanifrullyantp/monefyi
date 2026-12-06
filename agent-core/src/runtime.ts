import { structuredError, type StructuredError } from '../../packages/domain/src/errors.ts';
import { orgToday } from '../../packages/domain/src/dates.ts';
import { routeCatatBiaya } from './sop.ts';

export type Autonomy = 'L0' | 'L1' | 'L2' | 'L3';
export type ModelTier = 'rendah' | 'menengah' | 'tinggi';
export type ActionStatus = 'draft' | 'approved' | 'rejected' | 'executed';
export type ActionRisk = 'read' | 'prepare' | 'commit' | 'critical';

/**
 * Daftar aksi yang TIDAK PERNAH otonom (Aturan Besi #4).
 * Wajib selalu berstatus 'draft' dan meminta persetujuan pemilik di level L0–L3 mana pun.
 */
export const NEVER_AUTONOMOUS_ACTIONS = [
  'dividen',
  'transfer_rekening_baru',
  'transfer_pihak_baru',
  'payroll_final',
  'refund',
  'kirim_harga_klien',
  'kirim_penawaran_klien',
  'ubah_data_master',
  'ubah_harga',
  'ubah_kebijakan',
  'hapus_data',
  'ubah_peran_anggota',
  'ubah_akses_anggota',
] as const;

export const EXTRA_HIGH_RISK_LOCKED_ACTIONS = [
  'bagi_dividen',
  'dividend',
  'dividend_project_cash',
  'dividend_business_cash',
  'dividend_project_offset',
  'tutup_proyek',
  'project_close',
  'tutup_periode',
  'period_close',
  'write_off',
  'pinjaman_antar_proyek',
  'interproject_loan',
  'pinjam_internal',
  'internal_loan',
  'prepare_internal_loan',
  'commit_internal_loan',
] as const;

const LOCKED_ACTION_SET = new Set<string>([
  ...NEVER_AUTONOMOUS_ACTIONS,
  ...EXTRA_HIGH_RISK_LOCKED_ACTIONS,
]);

export function canonicalizeActionKey(actionKey?: string | null): string {
  if (!actionKey) return '';
  return String(actionKey)
    .replace(/[\s\u00A0\u200B-\u200D\uFEFF]+/g, '')
    .toLowerCase();
}

export function isNeverAutonomousAction(actionKey?: string | null): boolean {
  const norm = canonicalizeActionKey(actionKey);
  if (!norm) return false;
  return LOCKED_ACTION_SET.has(norm);
}

export function resolveToolRiskAndAmount(
  sopId: string | null,
  toolName: string,
  payload: Record<string, unknown> = {},
): { risk: ActionRisk; amount: number | null; actionKey: string | null } {
  const normalizedTool = toolName.trim().toLowerCase();
  const rawActionKey = typeof payload.action_key === 'string' ? payload.action_key : null;
  const rawIntent = typeof payload.intent === 'string' ? payload.intent : null;

  if (isNeverAutonomousAction(normalizedTool)) {
    return { risk: 'critical', amount: extractNumericAmount(payload), actionKey: normalizedTool };
  }
  if (isNeverAutonomousAction(rawActionKey)) {
    return { risk: 'critical', amount: extractNumericAmount(payload), actionKey: rawActionKey!.trim().toLowerCase() };
  }
  if (isNeverAutonomousAction(rawIntent)) {
    return { risk: 'critical', amount: extractNumericAmount(payload), actionKey: rawIntent!.trim().toLowerCase() };
  }
  const explicitAction = rawActionKey ?? rawIntent;
  if (payload.is_new_party === true || payload.is_new_account === true) {
    return { risk: 'critical', amount: extractNumericAmount(payload), actionKey: 'transfer_pihak_baru' };
  }
  if (payload.is_final_payroll === true) {
    return { risk: 'critical', amount: extractNumericAmount(payload), actionKey: 'payroll_final' };
  }
  if (normalizedTool.startsWith('find_') || normalizedTool.startsWith('get_')) {
    return { risk: 'read', amount: null, actionKey: normalizedTool };
  }
  if (normalizedTool === 'commit_progress_update') {
    return { risk: 'commit', amount: 0, actionKey: sopId ?? normalizedTool };
  }
  if (normalizedTool.startsWith('commit_')) {
    return { risk: 'commit', amount: extractNumericAmount(payload), actionKey: sopId ?? normalizedTool };
  }
  if (normalizedTool.startsWith('prepare_') || normalizedTool === 'propose_notification') {
    return { risk: 'prepare', amount: extractNumericAmount(payload), actionKey: sopId ?? normalizedTool };
  }
  return { risk: 'prepare', amount: extractNumericAmount(payload), actionKey: sopId ?? normalizedTool };
}

function extractNumericAmount(payload: Record<string, unknown>): number | null {
  const raw = payload.amount ?? payload.total ?? payload.nominal;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return null;
}

const QUOTA: Record<string, { runs: number; tokens: number }> = {
  free: { runs: 10, tokens: 20_000 },
  starter: { runs: 30, tokens: 80_000 },
  pro: { runs: 100, tokens: 300_000 },
  pro_plus: { runs: 200, tokens: 600_000 },
  enterprise: { runs: 1000, tokens: 2_000_000 },
};

const RUN_LIMITS = { iterations: 8, tokens: 4_000, costIdr: 2_000 };

export function orgHour(timeZone = 'Asia/Jakarta', now = new Date()): number {
  const hour = new Intl.DateTimeFormat('en-US', { timeZone, hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(now)
    .find((part) => part.type === 'hour')?.value;
  return Number(hour ?? '0');
}

export function shouldDispatchMorning(timeZone: string, now: Date, sentDate: string | null): boolean {
  return orgHour(timeZone, now) === 7 && orgToday(timeZone, now) !== sentDate;
}

export function routeRequest(text: string, failures: number, risk: 'read' | 'prepare' | 'commit' | 'critical'): {
  sopId: string | null;
  confidence: number;
  tier: ModelTier;
  escalate: boolean;
} {
  const normalized = text.toLowerCase();
  let sopId: string | null = null;
  let confidence = 0.42;
  if (/bayar hutang|lunasi/.test(normalized)) {
    sopId = 'bayar_hutang_pihak';
    confidence = 0.86;
  } else if (routeCatatBiaya(text)) {
    sopId = 'catat_biaya';
    confidence = 0.9;
  } else if (/pinjam|transfer internal/.test(normalized)) {
    sopId = 'pinjam_internal';
    confidence = 0.84;
  } else if (/terima|pelunasan|dp klien/.test(normalized)) {
    sopId = 'terima_uang_klien';
    confidence = 0.8;
  } else if (/minta update progres|progres lapangan|belum update progres|cek progres tukang/.test(normalized)) {
    sopId = 'minta_update_progres_lapangan';
    confidence = 0.86;
  } else if (/progres|pekerjaan selesai/.test(normalized)) {
    sopId = 'update_progres_pekerjaan';
    confidence = 0.84;
  } else if (/laporan hari/.test(normalized)) {
    sopId = 'laporan_harian_proyek';
    confidence = 0.84;
  } else if (/berisiko|proyek telat/.test(normalized)) {
    sopId = 'tinjau_proyek_berisiko';
    confidence = 0.84;
  } else if (/rekonsiliasi|cocokkan kas/.test(normalized)) {
    sopId = 'rekonsiliasi_kas';
    confidence = 0.84;
  } else if (/dari template|duplikasi pola/.test(normalized)) {
    sopId = 'buat_proyek_dari_template';
    confidence = 0.84;
  }
  const escalate = failures >= 2 || confidence < 0.6 || risk === 'critical';
  const tier: ModelTier = escalate ? 'tinggi' : confidence >= 0.8 ? 'rendah' : 'menengah';
  return { sopId, confidence, tier, escalate };
}

export function admitRun(input: {
  killSwitch: boolean;
  planType: string;
  usedRuns: number;
  usedTokens: number;
  iteration: number;
  tokens: number;
  costIdr: number;
}): { ok: true } | { ok: false; error: StructuredError } {
  if (input.killSwitch) {
    return { ok: false, error: structuredError('kill_switch', 'Agen organisasi ini dimatikan pemilik.', []) };
  }
  const quota = QUOTA[input.planType] ?? QUOTA.free;
  if (input.usedRuns >= quota.runs) {
    return { ok: false, error: structuredError('kuota_run_habis', 'Kuota run hari ini habis.', []) };
  }
  if (input.usedTokens >= quota.tokens) {
    return { ok: false, error: structuredError('kuota_token_habis', 'Kuota token hari ini habis.', []) };
  }
  if (input.iteration > RUN_LIMITS.iterations) {
    return { ok: false, error: structuredError('batas_iterasi', 'Run ini sudah mencapai batas langkah.', []) };
  }
  if (input.tokens > RUN_LIMITS.tokens) {
    return { ok: false, error: structuredError('batas_token', 'Run ini sudah mencapai batas token.', []) };
  }
  if (input.costIdr > RUN_LIMITS.costIdr) {
    return { ok: false, error: structuredError('batas_biaya', 'Run ini sudah mencapai batas biaya.', []) };
  }
  return { ok: true };
}

export type DecideActionOptions = {
  actionKey?: string | null;
  dailyCapRupiah?: number | null;
  dailyUsedRupiah?: number;
};

export function decideActionStatus(
  autonomy: Autonomy,
  risk: ActionRisk,
  amount: number | null,
  approvalLimitRupiah: number,
  gatePassed = false,
  options: DecideActionOptions = {},
): ActionStatus {
  // Aturan Besi #4: aksi berisiko critical dan daftar tidak-pernah-otonom SELALU draft di level mana pun
  if (risk === 'critical' || isNeverAutonomousAction(options.actionKey)) {
    return 'draft';
  }
  // Operasi baca murni tidak mengubah state
  if (risk === 'read') {
    return 'executed';
  }
  // L0 dan L1 selalu membutuhkan persetujuan pemilik untuk aksi ubah/siapkan
  if (autonomy === 'L0' || autonomy === 'L1') {
    return 'draft';
  }
  // L2 & L3 wajib lulus gerbang evaluasi & memiliki nominal valid dalam plafon tunggal + harian
  if (!gatePassed || amount == null || !Number.isFinite(amount) || amount < 0) {
    return 'draft';
  }
  if (!Number.isFinite(approvalLimitRupiah) || approvalLimitRupiah < 0 || amount > approvalLimitRupiah) {
    return 'draft';
  }
  const dailyCap = options.dailyCapRupiah;
  if (dailyCap != null) {
    const dailyUsed = options.dailyUsedRupiah ?? 0;
    if (
      !Number.isFinite(dailyCap) ||
      dailyCap < 0 ||
      !Number.isFinite(dailyUsed) ||
      dailyUsed < 0 ||
      dailyUsed + amount > dailyCap
    ) {
      return 'draft';
    }
  }
  if (autonomy === 'L2') {
    return 'approved';
  }
  if (autonomy === 'L3') {
    return 'executed';
  }
  return 'draft';
}

export function explainAction(input: { sopId: string; sopStep: string; policyKey: string | null }): string {
  const policy = input.policyKey ? `Kebijakan ${input.policyKey}.` : 'Tanpa kebijakan khusus.';
  return `SOP ${input.sopId}, langkah ${input.sopStep}. ${policy}`;
}
