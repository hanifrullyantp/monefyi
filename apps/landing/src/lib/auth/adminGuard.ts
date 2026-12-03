/**
 * Gerbang autentikasi untuk semua route Ads.
 * - Admin: header Authorization Bearer berisi access token Supabase. Token diverifikasi ke Supabase Auth,
 *   lalu email-nya harus ada di ADMIN_EMAILS.
 * - Cron/internal: header x-engine-secret harus sama dengan ENGINE_CRON_SECRET (hanya jika route mengizinkan).
 * Fail closed: jika konfigurasi tidak lengkap, akses ditolak.
 */

import { isAdminEmail } from "@/lib/config/admin";

export type EngineAuthResult =
  | { ok: true; via: "cron" | "admin"; email?: string }
  | { ok: false; status: number; error: string };

/**
 * Permintaan dari scheduler. Dua jalur sah, keduanya fail closed bila secret kosong:
 * - header x-engine-secret == ENGINE_CRON_SECRET (pg_cron, panggilan internal)
 * - Authorization: Bearer <CRON_SECRET> (Vercel Cron)
 */
export function isCronRequest(req: { headers: { get(name: string): string | null } }): boolean {
  const engineSecret = process.env.ENGINE_CRON_SECRET;
  if (engineSecret && req.headers.get("x-engine-secret") === engineSecret) return true;
  const vercelSecret = process.env.CRON_SECRET || engineSecret;
  const authz = req.headers.get("authorization") || "";
  if (vercelSecret && authz === `Bearer ${vercelSecret}`) return true;
  return false;
}

export async function requireEngineAuth(
  req: { headers: { get(name: string): string | null } },
  opts: { allowCron?: boolean } = {},
  fetchImpl: typeof fetch = fetch
): Promise<EngineAuthResult> {
  if (opts.allowCron && isCronRequest(req)) {
    return { ok: true, via: "cron" };
  }

  const authz = req.headers.get("authorization") || "";
  const token = authz.startsWith("Bearer ") ? authz.slice(7).trim() : "";
  if (!token) return { ok: false, status: 401, error: "Login admin diperlukan." };

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    return { ok: false, status: 500, error: "Konfigurasi Supabase belum lengkap di server." };
  }

  let userId = "";
  let email = "";
  try {
    const res = await fetchImpl(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
      cache: "no-store",
    } as RequestInit);
    if (!res.ok) return { ok: false, status: 401, error: "Sesi tidak valid atau sudah kedaluwarsa." };
    const user = await res.json();
    userId = String(user?.id || "").trim();
    email = String(user?.email || "").trim().toLowerCase();
  } catch {
    return { ok: false, status: 503, error: "Gagal memverifikasi sesi. Coba lagi." };
  }

  const admins = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  let isAllowed = !!email && (admins.includes(email) || isAdminEmail(email));

  if (!isAllowed && userId) {
    try {
      const profileRes = await fetchImpl(
        `${supabaseUrl.replace(/\/$/, "")}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=role`,
        {
          headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
          cache: "no-store",
        } as RequestInit,
      );
      if (profileRes.ok) {
        const rows = await profileRes.json().catch(() => []);
        const role = Array.isArray(rows) ? rows[0]?.role : rows?.role;
        const normRole = String(role || "").trim().toLowerCase();
        if (normRole === "admin" || normRole === "super_admin" || normRole === "platform_admin") {
          isAllowed = true;
        }
      }
    } catch {
      // Abaikan error lookup profile; tetap fail closed bila email tidak termasuk allowlist.
    }
  }

  if (!isAllowed) {
    return { ok: false, status: 403, error: "Akun ini tidak punya akses admin Ads." };
  }
  return { ok: true, via: "admin", email };
}
