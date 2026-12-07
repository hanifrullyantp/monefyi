import { afterEach, describe, expect, it, vi } from 'vitest';
import { canAccessRab, isRabEnabled, isRabSuperAdmin } from './rab';

describe('lib/rab — fitur guard RAB', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('isRabEnabled default OFF (produksi) saat tidak ada env atau bernilai selain "true"', () => {
    expect(isRabEnabled()).toBe(false);

    for (const badVal of ['false', 'FALSE', '0', '1', '', 'yes', 'on']) {
      vi.stubEnv('VITE_RAB_ENABLED', badVal);
      vi.stubEnv('NEXT_PUBLIC_RAB_ENABLED', '');
      expect(isRabEnabled()).toBe(false);
    }

    vi.unstubAllEnvs();
    vi.stubEnv('NEXT_PUBLIC_RAB_ENABLED', 'false');
    expect(isRabEnabled()).toBe(false);

    vi.stubEnv('NEXT_PUBLIC_RAB_ENABLED', '1');
    expect(isRabEnabled()).toBe(false);
  });

  it('isRabEnabled hanya mengembalikan true bila env disetel tepat "true"', () => {
    vi.stubEnv('VITE_RAB_ENABLED', 'true');
    expect(isRabEnabled()).toBe(true);

    vi.unstubAllEnvs();
    vi.stubEnv('NEXT_PUBLIC_RAB_ENABLED', ' true ');
    expect(isRabEnabled()).toBe(true);
  });

  it('canAccessRab mengizinkan hanif terverifikasi meski isRabEnabled() false', () => {
    expect(canAccessRab('hanif.rullyant@gmail.com', true)).toBe(true);
    expect(canAccessRab('pelanggan@froyek.com', true)).toBe(false);
    expect(canAccessRab('hanif.rullyant@gmail.com', false)).toBe(false);
  });

  describe('isRabSuperAdmin (super admin hanya hanif.rullyant@gmail.com, terverifikasi)', () => {
    it('menerima hanif.rullyant@gmail.com yang terverifikasi', () => {
      expect(isRabSuperAdmin('hanif.rullyant@gmail.com', true)).toBe(true);
    });

    it('case-insensitive dan tolerate spasi', () => {
      expect(isRabSuperAdmin('  Hanif.Rullyant@Gmail.com ', true)).toBe(true);
    });

    it('tolak email bukan super admin meski terverifikasi', () => {
      expect(isRabSuperAdmin('pelanggan@froyek.com', true)).toBe(false);
    });

    it('tolak hanif jika email tidak terverifikasi', () => {
      expect(isRabSuperAdmin('hanif.rullyant@gmail.com', false)).toBe(false);
      expect(isRabSuperAdmin('hanif.rullyant@gmail.com', undefined)).toBe(false);
    });

    it('tolak email kosong', () => {
      expect(isRabSuperAdmin('', true)).toBe(false);
      expect(isRabSuperAdmin(null as unknown as string, true)).toBe(false);
      expect(isRabSuperAdmin(undefined, true)).toBe(false);
    });
  });
});
