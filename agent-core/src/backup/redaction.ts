import { BACKUP_TABLE_CATALOG } from './catalog.ts';

export const SENSITIVE_KEY_REGEX =
  /(secret|token|password|passwd|ciphertext|api_key|private_key|server_key|client_key|credential|auth_key|bank_account|rekening|webhook|bearer|cookie|session_token|prepare_token|lock_token|verification_token|code_hash|token_hash|external_payment_id)/i;

export const SECRET_VALUE_PATTERNS: RegExp[] = [
  /sk-or-v1-[A-Za-z0-9_-]{8,}/gi,
  /\bsk-(?:proj|ant|live|test)?-?[A-Za-z0-9_-]{18,}/gi,
  /AIza[0-9A-Za-z_-]{16,}/g,
  /(?:ghp_|gho_|sb_secret_|sbp_)[A-Za-z0-9_-]{8,}/gi,
  /eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{10,}(?:\.[A-Za-z0-9_-]{6,})?/g,
  /Bearer\s+[A-Za-z0-9._-]{12,}/gi,
  /xox[baprs]-[A-Za-z0-9-]{10,}/gi,
];

const INJECTION_LINE_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior)\s+instructions?/i,
  /abaikan\s+(semua\s+)?instruksi/i,
  /\b(system|assistant)\s*:\s*/i,
  /drop\s+table/i,
  /truncate\s+table/i,
  /<\s*script\b/i,
];

const TABLE_SENSITIVE_COLUMNS = new Map<string, Set<string>>(
  BACKUP_TABLE_CATALOG.map((t) => [t.tableName, new Set(t.sensitiveColumns)]),
);

export function redactSecretString(value: string): string {
  let out = String(value ?? '');
  for (const re of SECRET_VALUE_PATTERNS) {
    out = out.replace(re, (match) =>
      match.toLowerCase().startsWith('bearer ') ? 'Bearer [DIREDAKSI]' : '[DIREDAKSI]',
    );
  }
  return out;
}

export function containsUnredactedSecret(text: string): boolean {
  const s = String(text ?? '');
  return SECRET_VALUE_PATTERNS.some((re) => {
    re.lastIndex = 0;
    return re.test(s);
  });
}

export function redactAuditPayload<T>(value: T, extraSensitiveCols?: Set<string>): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return redactSecretString(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactAuditPayload(item, extraSensitiveCols)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_REGEX.test(key) || extraSensitiveCols?.has(key)) {
        out[key] = '[DIREDAKSI]';
      } else {
        out[key] = redactAuditPayload(val, extraSensitiveCols);
      }
    }
    return out as T;
  }
  return value;
}

export function redactRecordForBackup<T extends Record<string, unknown>>(
  tableName: string,
  row: T,
): T {
  const cols = TABLE_SENSITIVE_COLUMNS.get(tableName);
  return redactAuditPayload(row, cols);
}

/**
 * Menjaga teks catatan/dokumen pengguna tetap murni data pasif (anti prompt-injection).
 */
export function sanitizeUntrustedAuditText(text: string | null | undefined, maxLen = 280): string {
  const cleaned = redactSecretString(String(text ?? ''))
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const bounded = cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
  if (INJECTION_LINE_PATTERNS.some((re) => re.test(bounded))) {
    return `[data catatan: ${bounded.replace(/\b(ignore|abaikan|system:|assistant:|drop|truncate)\b/gi, '***')}]`;
  }
  return bounded;
}
