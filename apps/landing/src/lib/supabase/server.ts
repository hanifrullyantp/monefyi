import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveSupabaseEnv } from "./env";

const FALLBACK_SUPABASE_URL = "https://zzwqfmdyncxbolestkqp.supabase.co";

let serviceRoleInvalidUntil = 0;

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

export function isInvalidSupabaseKeyError(error: unknown): boolean {
  const msg = String((error as { message?: unknown } | null)?.message || error || "");
  return /invalid api key|invalid jwt|apikey/i.test(msg);
}

export function markServiceRoleKeyInvalid(ttlMs = 5 * 60 * 1000): void {
  serviceRoleInvalidUntil = Date.now() + ttlMs;
}

export function resetServiceRoleKeyCache(): void {
  serviceRoleInvalidUntil = 0;
}

/**
 * Buat Supabase client menggunakan anonKey (+ Bearer token user bila tersedia).
 */
export function getSupabaseAnonServerClient(
  accessToken?: string | null,
): SupabaseClient | null {
  const { url: resolvedUrl, anonKey } = resolveSupabaseEnv();
  const supabaseUrl = resolvedUrl || FALLBACK_SUPABASE_URL;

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

/**
 * Buat Supabase client untuk server route.
 * - Jika SUPABASE_SERVICE_ROLE_KEY tersedia dan tidak sedang ditandai invalid, gunakan service role.
 * - Jika tidak ada / sedang ditandai invalid, fallback ke anonKey + Authorization Bearer user.
 */
export function getSupabaseServerClient(
  accessToken?: string | null,
): SupabaseClient | null {
  const { url: resolvedUrl } = resolveSupabaseEnv();
  const supabaseUrl = resolvedUrl || FALLBACK_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";

  if (serviceRoleKey && Date.now() >= serviceRoleInvalidUntil) {
    return createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }

  return getSupabaseAnonServerClient(accessToken);
}

/**
 * Jalankan query Supabase dengan fallback otomatis ke anon/user-JWT client jika
 * SUPABASE_SERVICE_ROLE_KEY mengembalikan error "Invalid API key" / JWT invalid.
 */
export async function runWithSupabaseFallback<T = any>(
  accessToken: string | null | undefined,
  queryFn: (client: SupabaseClient) => PromiseLike<{ data: any; error: any }>,
): Promise<{
  data: T | null;
  error: any;
  client: SupabaseClient | null;
  usedFallback: boolean;
}> {
  const primary = getSupabaseServerClient(accessToken);
  if (!primary) {
    return {
      data: null,
      error: new Error("Supabase belum dikonfigurasi."),
      client: null,
      usedFallback: false,
    };
  }

  const res = await queryFn(primary);
  if (
    res?.error &&
    isInvalidSupabaseKeyError(res.error) &&
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim())
  ) {
    markServiceRoleKeyInvalid();
    const fallback = getSupabaseAnonServerClient(accessToken);
    if (fallback) {
      const retry = await queryFn(fallback);
      return {
        data: retry.data,
        error: retry.error,
        client: fallback,
        usedFallback: true,
      };
    }
  }

  return {
    data: res.data,
    error: res.error,
    client: primary,
    usedFallback: false,
  };
}
