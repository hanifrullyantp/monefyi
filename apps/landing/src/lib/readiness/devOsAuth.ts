import { NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import { getSupabaseAnonServerClient } from "@/lib/supabase/server";

export const DEV_OS_FIXED_ORIGINS = [
  "https://froyek.com",
  "https://app.froyek.com",
  "https://estimator.froyek.com",
  "https://www.froyek.com",
  "http://localhost:5173",
  "http://localhost:3000",
] as const;

export function getDevOsAllowedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const configured = (env.DEV_OS_WEB_ORIGINS ?? "")
    .split(",")
    .map(value => value.trim())
    .filter(value => value && value !== "*");
  return [...DEV_OS_FIXED_ORIGINS, ...configured];
}

function headersFor(req: Request) {
  const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
  const origin = req.headers.get("origin");
  const allowedOrigins = getDevOsAllowedOrigins();
  if (origin && allowedOrigins.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  }
  return headers;
}

export function devOsJson(req: Request, data: object, status = 200) {
  return NextResponse.json(data, { status, headers: headersFor(req) });
}

export function devOsOptions(req: Request) {
  return new NextResponse(null, { status: 204, headers: headersFor(req) });
}

export async function requireDevOsAdmin(req: Request) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) return { response: devOsJson(req, { ok: false, error: auth.error }, auth.status) };
  if (!auth.accessToken) return { response: devOsJson(req, { ok: false, error: "Login admin diperlukan." }, 401) };
  const client = getSupabaseAnonServerClient(auth.accessToken);
  if (!client) return { response: devOsUnavailable(req) };
  const { data, error } = await client.rpc("is_super_admin");
  if (error) return { response: devOsUnavailable(req) };
  if (data !== true) return { response: devOsJson(req, { ok: false, error: "Akses Super Admin diperlukan." }, 403) };
  return { client };
}

export function devOsUnavailable(req: Request) {
  return devOsJson(req, { ok: false, error: "Data Developer OS belum tersedia dari Supabase." }, 503);
}
