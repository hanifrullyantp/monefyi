import type { handleAdminHttp as HandleAdminFn, roleFromClaims as RoleFromClaimsFn } from '../../../src/admin/superadmin';
import { verifyAdminToken } from '../../../src/admin/adminToken';
// @ts-ignore Dibundel ke ESM oleh scripts/build-mcp-api.mjs saat build
import { handleAdminHttp, roleFromClaims } from '../../_bundles/server.mjs';
import { adminTokenSecret, readStoredAdmin, writeStoredAdmin } from '../../_lib/adminStore';

export const config = { maxDuration: 15 };

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

function bearer(request: Request): string | null {
  const auth = request.headers.get('authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  const cookie = request.headers.get('cookie') || '';
  for (const part of cookie.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === 'froyek_admin') return rest.join('=');
  }
  return null;
}

async function authenticate(request: Request): Promise<{ error: Response } | { role: ReturnType<typeof roleFromClaims>; actor: string; secret: string }> {
  const secret = adminTokenSecret();
  if (!secret) return { error: json({ error: 'Token admin belum dikonfigurasi.' }, 503) };
  const token = bearer(request);
  const claims = token ? verifyAdminToken(token, secret, Date.now()) : null;
  if (!claims) return { error: json({ error: 'Sesi admin tidak valid atau kedaluwarsa.' }, 401) };
  return { role: (roleFromClaims as typeof RoleFromClaimsFn)(claims), actor: claims.sub, secret };
}

async function handle(request: Request): Promise<Response> {
  const auth = await authenticate(request);
  if ('error' in auth) return auth.error;
  if (!('role' in auth)) return json({ error: 'Sesi admin tidak valid.' }, 401);
  let body: unknown;
  if (request.method === 'PUT') {
    try {
      body = await request.json();
    } catch {
      return json({ error: 'JSON tidak valid.' }, 400);
    }
  }
  const { stored } = await readStoredAdmin();
  const result = (handleAdminHttp as typeof HandleAdminFn)({
    method: request.method,
    role: auth.role,
    actor: auth.actor,
    body,
    stored,
    cipherSecret: auth.secret,
    now: new Date().toISOString(),
  });
  if (request.method === 'PUT' && result.status === 200) {
    const saved = await writeStoredAdmin(result.stored);
    if (!saved.ok) return json({ error: saved.error }, 503);
  }
  return json(result.body, result.status);
}

export const GET = handle;
export const PUT = handle;
