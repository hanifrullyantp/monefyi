import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AdminRole } from './superadmin';

export interface AdminTokenClaims {
  sub: string;
  role: AdminRole;
  iat: number;
  exp: number;
}

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function sign(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function signAdminToken(input: { username: string; role: AdminRole; secret: string; nowMs: number; ttlMs?: number }): string {
  if (input.secret.length < 16) throw new Error('Secret token admin minimal 16 karakter.');
  const iat = Math.floor(input.nowMs / 1000);
  const exp = iat + Math.floor((input.ttlMs ?? 12 * 60 * 60 * 1000) / 1000);
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({ sub: input.username, role: input.role, iat, exp }));
  const body = `${header}.${payload}`;
  return `${body}.${sign(body, input.secret)}`;
}

export function verifyAdminToken(token: string, secret: string, nowMs: number): AdminTokenClaims | null {
  if (!token || secret.length < 16) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expected = sign(`${header}.${payload}`, secret);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  let claims: AdminTokenClaims;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Partial<AdminTokenClaims>;
    if (typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') return null;
    claims = { sub: parsed.sub, role: (parsed.role as AdminRole) ?? 'user', iat: Number(parsed.iat) || 0, exp: parsed.exp };
  } catch {
    return null;
  }
  if (claims.exp * 1000 <= nowMs) return null;
  return claims;
}
