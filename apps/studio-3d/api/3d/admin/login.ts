import type { checkSuperadminLogin as CheckLoginFn } from '../../../src/admin/superadmin';
import { signAdminToken } from '../../../src/admin/adminToken';
// @ts-ignore Dibundel ke ESM oleh scripts/build-mcp-api.mjs saat build
import { checkSuperadminLogin } from '../../_bundles/server.mjs';
import { adminTokenSecret } from '../../_lib/adminStore';

export const config = { maxDuration: 15 };

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
}

export async function POST(request: Request): Promise<Response> {
  const expectPassword = process.env.SUPERADMIN_PASSWORD || '';
  if (!expectPassword) return json({ error: 'Panel admin belum dikonfigurasi (SUPERADMIN_PASSWORD belum diatur).' }, 503);
  const secret = adminTokenSecret();
  if (!secret) return json({ error: 'Token admin belum dikonfigurasi (JWT_SECRET / MCP_OAUTH_SECRET).' }, 503);

  let body: Record<string, unknown> = {};
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return json({ error: 'JSON tidak valid.' }, 400);
  }
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const otp = typeof body.otp === 'string' ? body.otp : '';
  const decision = (checkSuperadminLogin as typeof CheckLoginFn)({
    username,
    password,
    otp,
    expectUser: process.env.SUPERADMIN_USERNAME || 'superadmin',
    expectPassword,
    otpSecret: process.env.SUPERADMIN_OTP_SECRET || null,
    nowMs: Date.now(),
  });
  if (!decision.ok) return json({ error: decision.error }, 401);

  const token = signAdminToken({ username, role: 'superadmin', secret, nowMs: Date.now() });
  const secure = process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production';
  const cookie = `froyek_admin=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200${secure ? '; Secure' : ''}`;
  return json({ ok: true, role: 'superadmin' }, 200, { 'Set-Cookie': cookie });
}

export function GET(): Response {
  return json({ error: 'Metode tidak didukung.' }, 405);
}
