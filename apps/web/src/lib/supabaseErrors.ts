import type { PostgrestError } from '@supabase/supabase-js';

/** Throw if Supabase mutation failed — avoids silent failures in UI. */
export function assertNoDbError(error: PostgrestError | null, fallback = 'Operasi database gagal'): void {
  if (error) throw new Error(error.message || fallback);
}

const RAW_EDGE_STATUS_RE = /Edge Function returned a non-2xx status code/i;

/** Map raw Edge Function invoke errors into safe, actionable Indonesian text (FND-003, FND-010). */
export function sanitizeEdgeInvokeError(raw: unknown, fallback: string): string {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return fallback;
  if (/User already belongs to an organization/i.test(text)) {
    return 'Akun atau sesi Anda saat ini sudah terhubung ke sebuah organisasi. Silakan buka aplikasi (/app) atau keluar lalu masuk dengan akun baru.';
  }
  if (/already registered|already exists/i.test(text)) {
    return 'Email atau organisasi ini sudah terdaftar. Silakan masuk (login) ke akun Anda.';
  }
  if (RAW_EDGE_STATUS_RE.test(text) || /Failed to send a request to the Edge Function/i.test(text)) {
    return fallback;
  }
  return text;
}

/** Extract JSON payload error from supabase.functions.invoke error context when present. */
export async function extractInvokeErrorMessage(error: unknown, fallback: string): Promise<string> {
  if (!error || typeof error !== 'object') return fallback;
  const errObj = error as { message?: unknown; context?: unknown };
  const ctx = errObj.context as
    | { clone?: () => { json?: () => Promise<unknown> }; json?: () => Promise<unknown> }
    | undefined;
  if (ctx) {
    try {
      const target = typeof ctx.clone === 'function' ? ctx.clone() : ctx;
      if (typeof target.json === 'function') {
        const parsed = (await target.json()) as Record<string, unknown> | null;
        if (parsed) {
          const msg =
            (typeof parsed.error === 'string' && parsed.error) ||
            (typeof parsed.fix_hint === 'string' && parsed.fix_hint) ||
            (typeof parsed.penjelasan === 'string' && parsed.penjelasan) ||
            (typeof parsed.message === 'string' && parsed.message);
          if (msg) return sanitizeEdgeInvokeError(msg, fallback);
        }
      }
    } catch {
      // Abaikan jika body error bukan JSON
    }
  }
  return sanitizeEdgeInvokeError(errObj.message, fallback);
}
