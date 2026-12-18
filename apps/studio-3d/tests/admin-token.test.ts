import { describe, expect, it } from 'vitest';
import { signAdminToken, verifyAdminToken } from '../src/admin/adminToken';

const SECRET = 'test-secret-0123456789abcdef';

describe('token admin', () => {
  it('menandatangani dan memverifikasi token yang valid', () => {
    const now = 1_800_000_000_000;
    const token = signAdminToken({ username: 'superadmin', role: 'superadmin', secret: SECRET, nowMs: now });
    const claims = verifyAdminToken(token, SECRET, now + 1000);
    expect(claims).toMatchObject({ sub: 'superadmin', role: 'superadmin' });
  });

  it('menolak token kedaluwarsa', () => {
    const now = 1_800_000_000_000;
    const token = signAdminToken({ username: 'superadmin', role: 'superadmin', secret: SECRET, nowMs: now, ttlMs: 1000 });
    expect(verifyAdminToken(token, SECRET, now + 2000)).toBeNull();
  });

  it('menolak signature atau secret yang salah', () => {
    const now = 1_800_000_000_000;
    const token = signAdminToken({ username: 'superadmin', role: 'superadmin', secret: SECRET, nowMs: now });
    expect(verifyAdminToken(`${token}x`, SECRET, now)).toBeNull();
    expect(verifyAdminToken(token, 'another-secret-0123456789', now)).toBeNull();
    expect(verifyAdminToken('bukan.token.valid', SECRET, now)).toBeNull();
  });

  it('menolak secret pendek', () => {
    expect(() => signAdminToken({ username: 'a', role: 'superadmin', secret: 'pendek', nowMs: 1 })).toThrow();
    expect(verifyAdminToken('a.b.c', 'pendek', 1)).toBeNull();
  });
});
