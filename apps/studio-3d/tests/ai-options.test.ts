import { describe, expect, it, beforeEach } from 'vitest';
import { createEmptyProjectDoc } from '../src/projectdoc/schema';
import { clearAiSlots, handleAiBody, modelsFromEnv } from '../src/ai/gateway';

const baseBody = {
  utterance: 'bantu tata dapur yang nyaman',
  doc: createEmptyProjectDoc({ now: '2026-01-01T00:00:00.000Z' }),
  selectedIds: [],
};

beforeEach(() => clearAiSlots());

describe('opsi gateway AI dari admin', () => {
  it('meneruskan temperature dan maxTokens ke OpenRouter', async () => {
    let sent: Record<string, unknown> = {};
    const fetchImpl: typeof fetch = async (_url, init) => {
      sent = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ message: 'Siap.', commands: [] }) } }] }), { status: 200 });
    };
    const res = await handleAiBody(baseBody, {
      apiKey: 'uji',
      models: modelsFromEnv({}),
      fetchImpl,
      temperature: 0.2,
      maxTokens: 256,
      ip: 'uji-opsi',
      now: 1_000,
    });
    expect(res.status).toBe(200);
    expect(sent.temperature).toBe(0.2);
    expect(sent.max_tokens).toBe(256);
  });

  it('kill switch admin mencegah panggilan model', async () => {
    let called = false;
    const res = await handleAiBody(baseBody, {
      apiKey: 'uji',
      models: modelsFromEnv({}),
      fetchImpl: (async () => { called = true; throw new Error('tidak boleh fetch'); }) as typeof fetch,
      killed: true,
      ip: 'uji-kill',
      now: 1_000,
    });
    expect(called).toBe(false);
    expect(res.status).toBe(200);
    expect(String((res.body as { message?: string }).message ?? '')).toMatch(/dimatikan/i);
  });
});
