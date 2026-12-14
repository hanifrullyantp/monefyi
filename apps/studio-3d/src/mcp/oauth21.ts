import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { McpAuthUser } from './designStore';

export const MCP_SUPPORTED_SCOPES = ['design:read', 'design:write'] as const;

const EPHEMERAL_DEV_SECRET = randomBytes(32).toString('hex');
const consumedAuthCodes = new Set<string>();

function getSigningSecret(): string | null {
  if (process.env.MCP_OAUTH_SECRET && process.env.MCP_OAUTH_SECRET.length >= 24) {
    return process.env.MCP_OAUTH_SECRET;
  }
  if (process.env.VERCEL_ENV === 'production') {
    return null;
  }
  return EPHEMERAL_DEV_SECRET;
}

function base64UrlEncode(buf: Buffer | string): string {
  const b = typeof buf === 'string' ? Buffer.from(buf, 'utf8') : buf;
  return b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64');
}

export function computePkceS256Challenge(codeVerifier: string): string {
  const digest = createHash('sha256').update(codeVerifier, 'ascii').digest();
  return base64UrlEncode(digest);
}

function signStatelessPayload(payload: Record<string, unknown>, secret: string): string {
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = base64UrlEncode(createHmac('sha256', secret).update(body).digest());
  return `${body}.${sig}`;
}

function verifyStatelessPayload<T extends Record<string, unknown>>(token: string, secret: string): T | null {
  const dot = token.indexOf('.');
  if (dot <= 0 || token.indexOf('.', dot + 1) !== -1) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expectedSig = base64UrlEncode(createHmac('sha256', secret).update(body).digest());
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(body).toString('utf8')) as T & { exp?: number };
    if (typeof parsed.exp === 'number' && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function resolveBaseUrl(req: IncomingMessage): string {
  if (process.env.MCP_PUBLIC_BASE_URL) {
    return process.env.MCP_PUBLIC_BASE_URL.replace(/\/+$/, '');
  }
  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  const hostHeader =
    (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() ||
    req.headers.host ||
    'localhost:4173';
  const isLocal = hostHeader.startsWith('localhost') || hostHeader.startsWith('127.0.0.1');
  const proto = protoHeader || (isLocal ? 'http' : 'https');
  return `${proto}://${hostHeader}`;
}

/** RFC 9728 — OAuth 2.0 Protected Resource Metadata */
export function getProtectedResourceMetadata(baseUrl: string) {
  const clean = baseUrl.replace(/\/+$/, '');
  return {
    resource: `${clean}/mcp`,
    authorization_servers: [clean],
    bearer_methods_supported: ['header'],
    scopes_supported: [...MCP_SUPPORTED_SCOPES],
    resource_documentation: `${clean}/docs/MCP.md`,
  };
}

/** RFC 8414 — OAuth 2.1 Authorization Server Metadata (PKCE S256 mandatory) */
export function getAuthorizationServerMetadata(baseUrl: string) {
  const clean = baseUrl.replace(/\/+$/, '');
  return {
    issuer: clean,
    authorization_endpoint: `${clean}/api/oauth?action=authorize`,
    token_endpoint: `${clean}/api/oauth?action=token`,
    registration_endpoint: `${clean}/api/oauth?action=register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: [...MCP_SUPPORTED_SCOPES],
  };
}

export function buildWwwAuthenticateHeader(baseUrl: string, error?: string, description?: string): string {
  const clean = baseUrl.replace(/\/+$/, '');
  const parts = [
    'Bearer realm="froyek-3d-mcp"',
    `resource_metadata="${clean}/.well-known/oauth-protected-resource"`,
    'scope="design:read design:write"',
  ];
  if (error) parts.push(`error="${error}"`);
  if (description) parts.push(`error_description="${description.replace(/"/g, "'")}"`);
  return parts.join(', ');
}

function isAllowedRedirectUri(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.protocol === 'https:') return true;
    if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return true;
    return false;
  } catch {
    return false;
  }
}

export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly maxRequests = 60,
    private readonly windowMs = 60_000,
  ) {}

  check(key: string, now = Date.now()): { allowed: boolean; remaining: number; retryAfterSec: number } {
    const cutoff = now - this.windowMs;
    const arr = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);
    if (arr.length >= this.maxRequests) {
      const oldest = arr[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.hits.set(key, arr);
      return { allowed: false, remaining: 0, retryAfterSec };
    }
    arr.push(now);
    this.hits.set(key, arr);
    return { allowed: true, remaining: this.maxRequests - arr.length, retryAfterSec: 0 };
  }
}

export const defaultMcpRateLimiter = new SlidingWindowRateLimiter(60, 60_000);

interface SignedAccessTokenClaims extends Record<string, unknown> {
  kind: 'mcp_access_token';
  sub: string;
  email?: string;
  scopes: string[];
  aud: string;
  supabaseAccessToken?: string;
  exp: number;
}

interface SignedRefreshTokenClaims extends Record<string, unknown> {
  kind: 'mcp_refresh_token';
  sub: string;
  email?: string;
  scopes: string[];
  clientId: string;
  aud: string;
  exp: number;
}

interface SignedAuthCodeClaims extends Record<string, unknown> {
  kind: 'mcp_auth_code';
  jti: string;
  sub: string;
  email?: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: string[];
  aud: string;
  supabaseAccessToken?: string;
  exp: number;
}

interface SignedClientClaims extends Record<string, unknown> {
  kind: 'mcp_client';
  redirectUris: string[];
  clientName: string;
}

export function issueTestAccessToken(
  user: { userId: string; email?: string; scopes?: string[] },
  baseUrl: string,
): string {
  const secret = getSigningSecret();
  if (!secret) throw new Error('MCP_OAUTH_SECRET belum dikonfigurasi.');
  return signStatelessPayload(
    {
      kind: 'mcp_access_token',
      sub: user.userId,
      email: user.email,
      scopes: user.scopes ?? [...MCP_SUPPORTED_SCOPES],
      aud: `${baseUrl.replace(/\/+$/, '')}/mcp`,
      exp: Date.now() + 3600_000,
    } satisfies SignedAccessTokenClaims,
    secret,
  );
}

export async function authenticateBearerRequest(
  req: IncomingMessage,
  baseUrl: string,
): Promise<
  | { ok: true; user: McpAuthUser }
  | { ok: false; status: 401 | 403; wwwAuthenticate: string; message: string }
> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    return {
      ok: false,
      status: 401,
      wwwAuthenticate: buildWwwAuthenticateHeader(baseUrl),
      message: 'Autentikasi OAuth 2.1 diperlukan (header Authorization: Bearer <token> tidak ditemukan).',
    };
  }
  const rawToken = authHeader.slice(7).trim();
  if (!rawToken) {
    return {
      ok: false,
      status: 401,
      wwwAuthenticate: buildWwwAuthenticateHeader(baseUrl, 'invalid_token', 'Bearer token kosong'),
      message: 'Bearer token kosong.',
    };
  }

  // 1. Cek token OAuth 2.1 yang ditandatangani oleh Authorization Server Froyek 3D MCP
  const secret = getSigningSecret();
  if (secret) {
    const claims = verifyStatelessPayload<SignedAccessTokenClaims>(rawToken, secret);
    if (claims && claims.kind === 'mcp_access_token' && typeof claims.sub === 'string' && claims.sub.length > 0) {
      const expectedAud = `${baseUrl.replace(/\/+$/, '')}/mcp`;
      if (claims.aud && claims.aud !== expectedAud) {
        return {
          ok: false,
          status: 401,
          wwwAuthenticate: buildWwwAuthenticateHeader(baseUrl, 'invalid_token', 'Audience token tidak cocok'),
          message: 'Audience token tidak cocok dengan resource MCP ini.',
        };
      }
      return {
        ok: true,
        user: {
          userId: claims.sub,
          email: claims.email,
          scopes: Array.isArray(claims.scopes) ? claims.scopes : [...MCP_SUPPORTED_SCOPES],
          supabaseAccessToken: claims.supabaseAccessToken,
        },
      };
    }
  }

  // 2. Verifikasi langsung terhadap Supabase Auth JWT (jika pengguna/klien memakai sesi Supabase Froyek)
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
  if (supabaseUrl && supabaseAnonKey) {
    try {
      const userRes = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/user`, {
        method: 'GET',
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${rawToken}`,
        },
      });
      if (userRes.ok) {
        const supaUser = (await userRes.json()) as { id?: string; email?: string };
        if (supaUser?.id) {
          return {
            ok: true,
            user: {
              userId: supaUser.id,
              email: supaUser.email,
              scopes: [...MCP_SUPPORTED_SCOPES],
              supabaseAccessToken: rawToken,
            },
          };
        }
      }
    } catch {
      // Jatuh ke penolakan 401 di bawah
    }
  }

  return {
    ok: false,
    status: 401,
    wwwAuthenticate: buildWwwAuthenticateHeader(baseUrl, 'invalid_token', 'Token tidak valid atau kedaluwarsa'),
    message: 'Token OAuth 2.1 tidak valid atau sudah kedaluwarsa.',
  };
}

async function readRawBody(req: IncomingMessage, maxBytes = 64 * 1024): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    total += buf.length;
    if (total > maxBytes) throw new Error('PAYLOAD_TOO_LARGE');
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function sendJson(res: ServerResponse, status: number, body: unknown, extraHeaders?: Record<string, string>) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Handler HTTP OAuth 2.1 untuk:
 * - `/.well-known/oauth-protected-resource`
 * - `/.well-known/oauth-authorization-server`
 * - `/api/oauth?action=register` (RFC 7591 Dynamic Client Registration)
 * - `/api/oauth?action=authorize` (OAuth 2.1 Authorization Code + PKCE S256)
 * - `/api/oauth?action=token` (Token Exchange PKCE S256 + Refresh Token)
 */
export async function handleOAuthHttpRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const baseUrl = resolveBaseUrl(req);
  const url = new URL(req.url || '/', baseUrl);

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, MCP-Protocol-Version');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const wellKnown = url.searchParams.get('wellKnown');
  if (
    wellKnown === 'resource' ||
    url.pathname === '/.well-known/oauth-protected-resource' ||
    url.pathname === '/.well-known/oauth-protected-resource/mcp'
  ) {
    sendJson(res, 200, getProtectedResourceMetadata(baseUrl));
    return;
  }
  if (wellKnown === 'authz' || url.pathname === '/.well-known/oauth-authorization-server') {
    sendJson(res, 200, getAuthorizationServerMetadata(baseUrl));
    return;
  }

  const secret = getSigningSecret();
  if (!secret) {
    sendJson(res, 503, {
      error: 'server_error',
      error_description: 'MCP_OAUTH_SECRET wajib dikonfigurasi di environment produksi.',
    });
    return;
  }

  const action = url.searchParams.get('action') || '';

  // 1. Dynamic Client Registration (RFC 7591)
  if (action === 'register' && req.method === 'POST') {
    let parsed: { redirect_uris?: string[]; client_name?: string };
    try {
      parsed = JSON.parse(await readRawBody(req)) as { redirect_uris?: string[]; client_name?: string };
    } catch {
      sendJson(res, 400, { error: 'invalid_client_metadata', error_description: 'JSON body tidak valid.' });
      return;
    }
    const redirectUris = Array.isArray(parsed.redirect_uris) ? parsed.redirect_uris : [];
    if (!redirectUris.length || !redirectUris.every(isAllowedRedirectUri)) {
      sendJson(res, 400, {
        error: 'invalid_redirect_uri',
        error_description: 'redirect_uris wajib menggunakan https:// (atau http://localhost untuk pengembangan).',
      });
      return;
    }
    const clientName = (parsed.client_name || 'AI MCP Client').slice(0, 80);
    const clientId = `f3d_${signStatelessPayload(
      { kind: 'mcp_client', redirectUris, clientName } satisfies SignedClientClaims,
      secret,
    )}`;
    sendJson(res, 201, {
      client_id: clientId,
      client_name: clientName,
      redirect_uris: redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
    return;
  }

  // 2. Authorization Endpoint (PKCE S256 wajib)
  if (action === 'authorize' && (req.method === 'GET' || req.method === 'POST')) {
    let params = url.searchParams;
    let formBody = new URLSearchParams();
    if (req.method === 'POST') {
      const raw = await readRawBody(req);
      formBody = new URLSearchParams(raw);
    }
    const getParam = (k: string) => formBody.get(k) ?? params.get(k) ?? '';

    const responseType = getParam('response_type');
    const clientId = getParam('client_id');
    const redirectUri = getParam('redirect_uri');
    const codeChallenge = getParam('code_challenge');
    const codeChallengeMethod = getParam('code_challenge_method');
    const state = getParam('state');
    const scopeRaw = getParam('scope') || 'design:read design:write';
    const resource = getParam('resource') || `${baseUrl}/mcp`;

    if (responseType !== 'code') {
      sendJson(res, 400, { error: 'unsupported_response_type', error_description: 'OAuth 2.1 hanya mendukung response_type=code.' });
      return;
    }
    if (!redirectUri || !isAllowedRedirectUri(redirectUri)) {
      sendJson(res, 400, { error: 'invalid_request', error_description: 'redirect_uri tidak valid.' });
      return;
    }
    if (clientId.startsWith('f3d_')) {
      const clientClaims = verifyStatelessPayload<SignedClientClaims>(clientId.slice(4), secret);
      if (!clientClaims || !clientClaims.redirectUris.includes(redirectUri)) {
        sendJson(res, 400, { error: 'invalid_client', error_description: 'client_id atau redirect_uri tidak terdaftar.' });
        return;
      }
    } else if (!clientId) {
      sendJson(res, 400, { error: 'invalid_request', error_description: 'client_id wajib diisi.' });
      return;
    }
    if (!codeChallenge || codeChallengeMethod !== 'S256') {
      sendJson(res, 400, {
        error: 'invalid_request',
        error_description: 'OAuth 2.1 mewajibkan PKCE dengan code_challenge dan code_challenge_method=S256.',
      });
      return;
    }

    const scopes = scopeRaw
      .split(/\s+/)
      .filter((s): s is (typeof MCP_SUPPORTED_SCOPES)[number] =>
        (MCP_SUPPORTED_SCOPES as readonly string[]).includes(s),
      );
    const grantedScopes = scopes.length ? scopes : [...MCP_SUPPORTED_SCOPES];

    // Mode pengujian lokal terotomasi (NON-PRODUKSI saja)
    const allowDevLogin = process.env.MCP_ALLOW_DEV_LOGIN === '1' && process.env.VERCEL_ENV !== 'production';
    const devUser = getParam('dev_user_id');
    if (allowDevLogin && devUser) {
      const code = signStatelessPayload(
        {
          kind: 'mcp_auth_code',
          jti: randomBytes(12).toString('hex'),
          sub: devUser,
          email: `${devUser}@local.froyek.test`,
          clientId,
          redirectUri,
          codeChallenge,
          scopes: grantedScopes,
          aud: resource,
          exp: Date.now() + 5 * 60_000,
        } satisfies SignedAuthCodeClaims,
        secret,
      );
      const target = new URL(redirectUri);
      target.searchParams.set('code', code);
      if (state) target.searchParams.set('state', state);
      res.writeHead(302, { Location: target.toString(), 'Cache-Control': 'no-store' });
      res.end();
      return;
    }

    if (req.method === 'POST') {
      const email = getParam('email').trim();
      const password = getParam('password');
      const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
      const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
      if (!supabaseUrl || !supabaseAnonKey) {
        sendJson(res, 503, { error: 'server_error', error_description: 'Layanan autentikasi Supabase belum dikonfigurasi.' });
        return;
      }
      const authRes = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          apikey: supabaseAnonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });
      if (!authRes.ok) {
        res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<p>Email atau kata sandi Froyek tidak valid. Silakan kembali dan coba lagi.</p>');
        return;
      }
      const session = (await authRes.json()) as { access_token: string; user?: { id: string; email?: string } };
      if (!session.user?.id) {
        sendJson(res, 401, { error: 'access_denied', error_description: 'Gagal memuat identitas pengguna.' });
        return;
      }
      const code = signStatelessPayload(
        {
          kind: 'mcp_auth_code',
          jti: randomBytes(12).toString('hex'),
          sub: session.user.id,
          email: session.user.email,
          clientId,
          redirectUri,
          codeChallenge,
          scopes: grantedScopes,
          aud: resource,
          supabaseAccessToken: session.access_token,
          exp: Date.now() + 5 * 60_000,
        } satisfies SignedAuthCodeClaims,
        secret,
      );
      const target = new URL(redirectUri);
      target.searchParams.set('code', code);
      if (state) target.searchParams.set('state', state);
      res.writeHead(302, { Location: target.toString(), 'Cache-Control': 'no-store' });
      res.end();
      return;
    }

    // GET: Tampilkan halaman persetujuan & login Froyek 3D Studio OAuth 2.1
    const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Masuk ke Froyek 3D Studio MCP</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #F3F5F7; color: #111827; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 16px; }
    .card { background: #fff; border: 1px solid #E5E7EB; border-radius: 16px; max-width: 400px; width: 100%; padding: 24px; box-shadow: 0 10px 25px rgba(0,0,0,0.06); }
    h1 { font-size: 18px; margin: 0 0 8px; }
    p { font-size: 13px; color: #4B5563; line-height: 1.5; margin: 0 0 16px; }
    label { display: block; font-size: 12px; font-weight: 600; margin-bottom: 4px; }
    input { width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid #D1D5DB; border-radius: 10px; margin-bottom: 12px; font-size: 14px; }
    button { width: 100%; padding: 11px; border: 0; border-radius: 10px; background: #0D9488; color: #fff; font-weight: 700; font-size: 14px; cursor: pointer; }
    .scope { background: #F0FDFA; border: 1px solid #CCFBF1; border-radius: 10px; padding: 10px 12px; font-size: 12px; color: #0F766E; margin-bottom: 16px; }
  </style>
</head>
<body>
  <form class="card" method="POST" action="/api/oauth?action=authorize">
    <h1>Hubungkan AI ke Froyek 3D Studio</h1>
    <p>Masuk dengan akun Froyek Anda. AI hanya dapat membuat dan mengelola desain rumah milik akun Anda sendiri.</p>
    <div class="scope">Izin diminta: <b>${escapeHtml(grantedScopes.join(', '))}</b></div>
    <input type="hidden" name="response_type" value="code" />
    <input type="hidden" name="client_id" value="${escapeHtml(clientId)}" />
    <input type="hidden" name="redirect_uri" value="${escapeHtml(redirectUri)}" />
    <input type="hidden" name="code_challenge" value="${escapeHtml(codeChallenge)}" />
    <input type="hidden" name="code_challenge_method" value="S256" />
    <input type="hidden" name="state" value="${escapeHtml(state)}" />
    <input type="hidden" name="scope" value="${escapeHtml(grantedScopes.join(' '))}" />
    <input type="hidden" name="resource" value="${escapeHtml(resource)}" />
    <label for="email">Email Akun Froyek</label>
    <input id="email" name="email" type="email" required autocomplete="email" placeholder="nama@email.com" />
    <label for="password">Kata Sandi</label>
    <input id="password" name="password" type="password" required autocomplete="current-password" />
    <button type="submit">Izinkan &amp; Hubungkan</button>
  </form>
</body>
</html>`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
    return;
  }

  // 3. Token Endpoint (Authorization Code + PKCE S256 & Refresh Token)
  if (action === 'token' && req.method === 'POST') {
    const raw = await readRawBody(req);
    const contentType = req.headers['content-type'] || '';
    const params = contentType.includes('application/json')
      ? new URLSearchParams(JSON.parse(raw) as Record<string, string>)
      : new URLSearchParams(raw);

    const grantType = params.get('grant_type');
    if (grantType === 'authorization_code') {
      const code = params.get('code') || '';
      const codeVerifier = params.get('code_verifier') || '';
      const redirectUri = params.get('redirect_uri') || '';
      const clientId = params.get('client_id') || '';

      const claims = verifyStatelessPayload<SignedAuthCodeClaims>(code, secret);
      if (!claims || claims.kind !== 'mcp_auth_code') {
        sendJson(res, 400, { error: 'invalid_grant', error_description: 'Authorization code tidak valid atau kedaluwarsa.' });
        return;
      }
      if (consumedAuthCodes.has(claims.jti)) {
        sendJson(res, 400, { error: 'invalid_grant', error_description: 'Authorization code sudah pernah digunakan.' });
        return;
      }
      if (claims.clientId !== clientId || claims.redirectUri !== redirectUri) {
        sendJson(res, 400, { error: 'invalid_grant', error_description: 'client_id atau redirect_uri tidak cocok.' });
        return;
      }
      if (!codeVerifier || codeVerifier.length < 43 || codeVerifier.length > 128) {
        sendJson(res, 400, { error: 'invalid_grant', error_description: 'code_verifier PKCE wajib panjang 43-128 karakter.' });
        return;
      }
      const computedChallenge = computePkceS256Challenge(codeVerifier);
      const aBuf = Buffer.from(computedChallenge, 'utf8');
      const bBuf = Buffer.from(claims.codeChallenge, 'utf8');
      if (aBuf.length !== bBuf.length || !timingSafeEqual(aBuf, bBuf)) {
        sendJson(res, 400, { error: 'invalid_grant', error_description: 'Verifikasi PKCE S256 gagal.' });
        return;
      }

      consumedAuthCodes.add(claims.jti);
      const accessToken = signStatelessPayload(
        {
          kind: 'mcp_access_token',
          sub: claims.sub,
          email: claims.email,
          scopes: claims.scopes,
          aud: `${baseUrl}/mcp`,
          supabaseAccessToken: claims.supabaseAccessToken,
          exp: Date.now() + 3600_000,
        } satisfies SignedAccessTokenClaims,
        secret,
      );
      const refreshToken = signStatelessPayload(
        {
          kind: 'mcp_refresh_token',
          sub: claims.sub,
          email: claims.email,
          scopes: claims.scopes,
          clientId: claims.clientId,
          aud: `${baseUrl}/mcp`,
          exp: Date.now() + 30 * 24 * 3600_000,
        } satisfies SignedRefreshTokenClaims,
        secret,
      );
      sendJson(res, 200, {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: 3600,
        refresh_token: refreshToken,
        scope: claims.scopes.join(' '),
      });
      return;
    }

    if (grantType === 'refresh_token') {
      const refreshRaw = params.get('refresh_token') || '';
      const claims = verifyStatelessPayload<SignedRefreshTokenClaims>(refreshRaw, secret);
      if (!claims || claims.kind !== 'mcp_refresh_token') {
        sendJson(res, 400, { error: 'invalid_grant', error_description: 'refresh_token tidak valid atau kedaluwarsa.' });
        return;
      }
      const accessToken = signStatelessPayload(
        {
          kind: 'mcp_access_token',
          sub: claims.sub,
          email: claims.email,
          scopes: claims.scopes,
          aud: `${baseUrl}/mcp`,
          exp: Date.now() + 3600_000,
        } satisfies SignedAccessTokenClaims,
        secret,
      );
      sendJson(res, 200, {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: 3600,
        scope: claims.scopes.join(' '),
      });
      return;
    }

    sendJson(res, 400, { error: 'unsupported_grant_type', error_description: 'Hanya mendukung authorization_code dan refresh_token.' });
    return;
  }

  sendJson(res, 404, { error: 'not_found', error_description: 'Endpoint OAuth tidak ditemukan.' });
}

