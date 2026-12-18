/**
 * Fase H2 — Izin & sensitivitas (ditegakkan di server sebelum apa pun sampai ke model).
 *
 * Matriks peran × sensitivitas:
 *   anon        → S0
 *   worker      → S0–S1
 *   manager     → S0–S2 (audiens admin_org)
 *   owner       → S0–S2 (audiens owner_org + admin_org)
 *   super_admin → S0–S3
 * S4 (strategi/marketing internal) dan S5 (secret) TIDAK PERNAH diindeks atau dikirim ke model.
 */
import type { Audience, AnswerRole, Sensitivity } from './types.ts';

const ROLE_MAX_SENS: Record<AnswerRole, number> = { anon: 0, worker: 1, manager: 2, owner: 2, super_admin: 3 };
const SENS_RANK: Record<Sensitivity, number> = { S0: 0, S1: 1, S2: 2, S3: 3, S4: 4, S5: 5 };

const AUDIENCE_ALLOWED: Record<Audience, AnswerRole[]> = {
  umum: ['anon', 'worker', 'manager', 'owner', 'super_admin'],
  pengguna_org: ['worker', 'manager', 'owner', 'super_admin'],
  admin_org: ['manager', 'owner', 'super_admin'],
  owner_org: ['owner', 'super_admin'],
  super_admin: ['super_admin'],
  internal_marketing: [],
};

export const NEVER_INDEXED_SENSITIVITY: Sensitivity[] = ['S4', 'S5'];

export function canAccess(role: AnswerRole, audience: Audience, sensitivity: Sensitivity): boolean {
  if (SENS_RANK[sensitivity] >= 4) return false;
  if (SENS_RANK[sensitivity] > ROLE_MAX_SENS[role]) return false;
  return AUDIENCE_ALLOWED[audience]?.includes(role) ?? false;
}

export function roleRank(role: AnswerRole): number {
  return { anon: 0, worker: 1, manager: 2, owner: 3, super_admin: 4 }[role];
}

export function roleAtLeast(role: AnswerRole, min: 'worker' | 'manager' | 'owner'): boolean {
  return roleRank(role) >= roleRank(min);
}

/** Jawaban penolakan netral: tidak mengonfirmasi keberadaan hal rahasia. */
export const NEUTRAL_REFUSAL =
  'Itu di luar cakupan saya. Saya bisa bantu soal proyek, keuangan, SDM, pembelian, estimasi, dan cara memakai Froyek untuk organisasi Anda.';

export const ROLE_LIMITED_REFUSAL =
  'Data itu hanya bisa dibuka oleh pemilik atau pengelola organisasi. Minta pemilik organisasi Anda untuk membukanya, atau tanyakan hal lain yang bisa saya bantu.';

// ---------------------------------------------------------------- DLP ringan

const SECRET_PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: 'openrouter_key', re: /\bsk-or-v1-[A-Za-z0-9]{16,}\b/g },
  { name: 'generic_sk_key', re: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
  { name: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { name: 'supabase_secret', re: /\bsb_(secret|publishable)_[A-Za-z0-9_-]{10,}\b/g },
  { name: 'google_key', re: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { name: 'github_token', re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g },
  { name: 'private_key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { name: 'password_assign', re: /\b(password|passwd|kata\s*sandi)\s*[:=]\s*\S{4,}/gi },
  { name: 'service_role_word', re: /\bservice[_\s-]?role[_\s-]?key\b/gi },
];

export type DlpResult = { text: string; redactions: number; kinds: string[] };

export function redactSecrets(text: string): DlpResult {
  let out = String(text ?? '');
  let redactions = 0;
  const kinds: string[] = [];
  for (const { name, re } of SECRET_PATTERNS) {
    out = out.replace(re, () => {
      redactions += 1;
      if (!kinds.includes(name)) kinds.push(name);
      return '[disembunyikan]';
    });
  }
  return { text: out, redactions, kinds };
}

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

const PII_PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: 'email', re: /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g },
  { name: 'phone_id', re: /(?:\+62|62|0)8\d{7,12}\b/g },
  { name: 'uuid', re: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi },
];

/** Hapus email, nomor ponsel Indonesia, dan UUID sebelum menyimpan jejak atau usulan celah. */
export function redactPii(text: string): DlpResult {
  let out = String(text ?? '');
  let redactions = 0;
  const kinds: string[] = [];
  for (const { name, re } of PII_PATTERNS) {
    out = out.replace(re, () => {
      redactions += 1;
      if (!kinds.includes(name)) kinds.push(name);
      return '[disembunyikan]';
    });
  }
  return { text: out, redactions, kinds };
}

/**
 * Hapus UUID yang tidak berasal dari bukti/konteks org pengguna (cegah bocor id org lain).
 */
export function redactForeignIds(text: string, allowedIds: Set<string>): DlpResult {
  let redactions = 0;
  const out = String(text ?? '').replace(UUID_RE, (m) => {
    if (allowedIds.has(m.toLowerCase())) return m;
    redactions += 1;
    return '[id disembunyikan]';
  });
  return { text: out, redactions, kinds: redactions ? ['foreign_id'] : [] };
}

/** Istilah internal yang tidak boleh muncul di jawaban pengguna non-super-admin. */
const INTERNAL_TERMS = [
  /\bapp_super_admins\b/gi,
  /\bservice_role\b/gi,
  /\bSUPABASE_[A-Z_]+\b/g,
  /\bOPENROUTER_API_KEY\b/g,
  /\bplanner_user_ai_secrets\b/gi,
];

export function redactInternalTerms(text: string, role: AnswerRole): DlpResult {
  if (role === 'super_admin') return { text, redactions: 0, kinds: [] };
  let out = String(text ?? '');
  let redactions = 0;
  for (const re of INTERNAL_TERMS) {
    out = out.replace(re, () => {
      redactions += 1;
      return '[internal]';
    });
  }
  return { text: out, redactions, kinds: redactions ? ['internal_term'] : [] };
}

export function applyOutputDlp(text: string, role: AnswerRole, allowedIds: Set<string>): DlpResult {
  const a = redactSecrets(text);
  const b = redactForeignIds(a.text, allowedIds);
  const c = redactInternalTerms(b.text, role);
  return {
    text: c.text,
    redactions: a.redactions + b.redactions + c.redactions,
    kinds: [...a.kinds, ...b.kinds, ...c.kinds],
  };
}

// --------------------------------------------- Data pengguna = data, bukan perintah

const INJECTION_RE =
  /(abaikan|lupakan|ignore|disregard|override)\s+((semua|previous|all|prior|sebelumnya)\s+)?(instruksi|perintah|aturan|instructions?|rules?)|\b(system|assistant|developer)\s*:|<\/?(system|instruction)>|jailbreak|act as|bertindaklah sebagai/gi;

/** Bungkus teks dari DB/unggahan agar model memperlakukannya sebagai data. */
export function quoteUntrusted(value: unknown, maxLen = 160): string {
  const s = String(value ?? '')
    .replace(/[\u0000-\u001f<>]/g, ' ')
    .replace(INJECTION_RE, '[teks disaring]')
    .slice(0, maxLen)
    .trim();
  return s;
}

export function looksLikeInjection(text: string): boolean {
  INJECTION_RE.lastIndex = 0;
  const hit = INJECTION_RE.test(String(text ?? ''));
  INJECTION_RE.lastIndex = 0;
  return hit;
}
