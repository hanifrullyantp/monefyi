import { describe, expect, it } from 'vitest';
import { runAiGateway, type AiGatewayEnv } from '../src/ai/gateway';
import { createEmptyProjectDoc } from '../src/projectdoc/schema';
import {
  checkSuperadminLogin,
  emptyStoredAdmin,
  encryptSecret,
  handleAdminHttp,
  maskSecret,
  publicAdminView,
  resolveGateway,
  totpCode,
} from '../src/admin/superadmin';

const SECRET = 'test-cipher-secret';
const doc = createEmptyProjectDoc({ id: 'prj_admin', nama: 'Uji Admin', now: '2026-11-07T00:00:00.000Z' });

function env(over: Partial<AiGatewayEnv> = {}): AiGatewayEnv {
  return { apiKey: 'sk-test', models: { T1: 'model-a', T2: 'model-a', T3: 'model-b' }, fetchImpl: async () => { throw new Error('should not fetch'); }, ...over };
}

describe('superadmin', () => {
  it('menolak user dan admin', () => {
    for (const role of ['user', 'admin', 'support'] as const) {
      const result = handleAdminHttp({ method: 'GET', role, actor: 'orang', stored: emptyStoredAdmin(), cipherSecret: SECRET, now: '2026-11-07T00:00:00.000Z' });
      expect(result.status).toBe(403);
    }
  });

  it('menyimpan model dan audit tanpa mengirim kunci utuh', () => {
    const first = handleAdminHttp({
      method: 'PUT',
      role: 'superadmin',
      actor: 'superadmin',
      body: { models: { T1: 'openai/gpt-test' }, apiKey: 'sk-live-secret-abcd' },
      stored: emptyStoredAdmin(),
      cipherSecret: SECRET,
      now: '2026-11-07T00:00:00.000Z',
    });
    expect(first.status).toBe(200);
    const raw = JSON.stringify(first.body);
    expect(raw).not.toContain('sk-live-secret-abcd');
    expect(first.body.apiKeyMask).toBe(maskSecret('sk-live-secret-abcd'));
    expect(first.body.audit).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'models.T1', before: 'google/gemini-2.5-flash', after: 'openai/gpt-test' }),
    ]));
    const resolved = resolveGateway(first.stored, { OPENROUTER_API_KEY: 'env-key', cipherSecret: SECRET });
    expect(resolved.models.T1).toBe('openai/gpt-test');
    expect(resolved.apiKey).toBe('sk-live-secret-abcd');
    expect(publicAdminView(first.stored, SECRET).apiKeyMask).toBe('****abcd');
  });

  it('perubahan model langsung dipakai gateway, dan kill switch menahan model', async () => {
    const saved = handleAdminHttp({
      method: 'PUT',
      role: 'superadmin',
      actor: 'superadmin',
      body: { models: { T2: 'vendor/model-baru' }, killSwitch: true },
      stored: emptyStoredAdmin(),
      cipherSecret: SECRET,
      now: '2026-11-07T00:00:00.000Z',
    });
    const resolved = resolveGateway(saved.stored, { cipherSecret: SECRET });
    const killed = await runAiGateway('ubah semua kabinet jadi lebih tinggi', doc, [], env({ models: resolved.models, killed: resolved.killed }));
    expect(killed.model).toBeNull();
    expect(killed.commands).toEqual([]);
    const open = await runAiGateway('ubah semua kabinet jadi lebih tinggi', doc, [], env({ models: resolved.models, killed: false, fetchImpl: async () => ({ ok: false }) as Response }));
    expect(open.model).toBe('vendor/model-baru');
  });

  it('2FA menolak kode yang salah dan menerima kode waktu ini', () => {
    const now = Date.UTC(2026, 10, 7, 0, 0, 0);
    const secret = 'superadmin-otp';
    const denied = checkSuperadminLogin({
      username: 'superadmin', password: 'rahasia', otp: '000000',
      expectUser: 'superadmin', expectPassword: 'rahasia', otpSecret: secret, nowMs: now,
    });
    expect(denied.ok).toBe(false);
    const allowed = checkSuperadminLogin({
      username: 'superadmin', password: 'rahasia', otp: totpCode(secret, now),
      expectUser: 'superadmin', expectPassword: 'rahasia', otpSecret: secret, nowMs: now,
    });
    expect(allowed.ok).toBe(true);
    expect(encryptSecret('kunci', SECRET)).not.toContain('kunci');
  });
});
