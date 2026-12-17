import type { handleAiBody as HandleAiBodyFn, modelsFromEnv as ModelsFromEnvFn } from '../../src/ai/gateway';
import { resolveGateway } from '../../src/admin/superadmin';
// @ts-ignore Dibundel ke ESM oleh scripts/build-mcp-api.mjs saat build
import { handleAiBody, modelsFromEnv } from '../_bundles/server.mjs';
import { adminTokenSecret, readStoredAdmin } from '../_lib/adminStore';

export const config = { maxDuration: 30 };

const MAX_BODY_BYTES = 300_000;

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded && forwarded.trim()) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') || 'unknown';
}

export async function POST(request: Request): Promise<Response> {
  const length = Number(request.headers.get('content-length') || 0);
  if (length > MAX_BODY_BYTES) return json({ error: 'Permintaan terlalu besar.' }, 413);
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return json({ error: 'Permintaan terlalu besar.' }, 413);
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    return json({ error: 'JSON tidak valid.' }, 400);
  }

  const { stored, persisted } = await readStoredAdmin();
  const secret = adminTokenSecret();
  const overrides = persisted && secret ? resolveGateway(stored, { OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY, cipherSecret: secret }) : null;
  const envModels = (modelsFromEnv as typeof ModelsFromEnvFn)(process.env);
  const result = await (handleAiBody as typeof HandleAiBodyFn)(body, {
    apiKey: overrides?.apiKey ?? process.env.OPENROUTER_API_KEY ?? null,
    models: overrides?.models ?? envModels,
    killed: overrides?.killed ?? process.env.AI_KILL_SWITCH === '1',
    temperature: overrides?.temperature,
    maxTokens: overrides?.maxTokens,
    ip: clientIp(request),
    now: Date.now(),
  });
  if (result.log) {
    console.log(JSON.stringify({ source: 'ai_requests', ...result.log }));
  }
  return json(result.body, result.status);
}

export function GET(): Response {
  return json({ error: 'Metode tidak didukung.' }, 405);
}
