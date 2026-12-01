import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveSupabaseEnv } from "./env";

const FALLBACK_SUPABASE_URL = "https://zzwqfmdyncxbolestkqp.supabase.co";

/**
 * Ekstrak Bearer token dari header Authorization pada request HTTP.
 */
export function extractBearerToken(
  req?: { headers: { get(name: string): string | null } } | null,
): string | null {
  if (!req?.headers) return null;
  const authHeader =
    req.headers.get("authorization") || req.headers.get("Authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim() || "";
  return token || null;
}

/**
 * Buat Supabase client untuk server route.
 * - Jika SUPABASE_SERVICE_ROLE_KEY tersedia, gunakan service role (bypass RLS).
 * - Jika tidak ada, gunakan anon key + Authorization Bearer user agar policy RLS
 *   seperti public.is_platform_admin() dapat memverifikasi admin yang sedang login.
 */
export function getSupabaseServerClient(
  accessToken?: string | null,
): SupabaseClient | null {
  const { url: resolvedUrl, anonKey } = resolveSupabaseEnv();
  const supabaseUrl = resolvedUrl || FALLBACK_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";

  if (serviceRoleKey) {
    return createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }

  if (!anonKey) {
    return null;
  }

  const cleanToken = accessToken?.trim() || "";
  return createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    ...(cleanToken
      ? {
          global: {
            headers: {
              Authorization: `Bearer ${cleanToken}`,
            },
          },
        }
      : {}),
  });
}

