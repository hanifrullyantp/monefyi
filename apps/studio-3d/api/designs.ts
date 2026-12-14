import type { IncomingMessage, ServerResponse } from 'node:http';
import type { getDefaultDesignStore as GetStoreFn } from '../src/mcp/designStore';
import type {
  authenticateBearerRequest as AuthFn,
  resolveBaseUrl as ResolveBaseUrlFn,
} from '../src/mcp/oauth21';
// @ts-ignore Dibundel ke ESM oleh scripts/build-mcp-api.mjs saat build
import { getDefaultDesignStore } from './_bundles/designs.mjs';
// @ts-ignore Dibundel ke ESM oleh scripts/build-mcp-api.mjs saat build
import { authenticateBearerRequest, resolveBaseUrl } from './_bundles/oauth.mjs';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const baseUrl = (resolveBaseUrl as typeof ResolveBaseUrlFn)(req);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method !== 'GET') {
    res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'method_not_allowed' }));
    return;
  }

  const auth = await (authenticateBearerRequest as typeof AuthFn)(req, baseUrl);
  if (!auth.ok) {
    res.writeHead(auth.status, {
      'Content-Type': 'application/json; charset=utf-8',
      'WWW-Authenticate': auth.wwwAuthenticate,
    });
    res.end(JSON.stringify({ error: 'unauthorized', error_description: auth.message }));
    return;
  }

  const url = new URL(req.url || '/', baseUrl);
  const designId = (url.searchParams.get('id') || '').trim();
  const store = (getDefaultDesignStore as typeof GetStoreFn)();

  if (designId) {
    const found = await store.getDesign(auth.user, designId);
    if (found.status === 'forbidden') {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'forbidden', message: 'Akses ditolak ke desain milik pengguna lain.' }));
      return;
    }
    if (found.status === 'not_found') {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'not_found', message: 'Desain tidak ditemukan.' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, design: found.record }));
    return;
  }

  const list = await store.listDesigns(auth.user, 25);
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ ok: true, designs: list }));
}
