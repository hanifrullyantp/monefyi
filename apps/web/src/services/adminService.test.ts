import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: { getUser: vi.fn() },
    from: vi.fn(),
    functions: { invoke: vi.fn() },
  },
}));

import { isPlatformAdmin } from './adminService';

describe('isPlatformAdmin', () => {
  it('menerima role admin, super_admin, dan platform_admin', () => {
    expect(isPlatformAdmin('admin')).toBe(true);
    expect(isPlatformAdmin('super_admin')).toBe(true);
    expect(isPlatformAdmin('platform_admin')).toBe(true);
    expect(isPlatformAdmin('SUPER_ADMIN')).toBe(true);
  });

  it('menerima hanif.rullyant@gmail.com meski platformRole belum tersinkron', () => {
    expect(isPlatformAdmin('user', 'hanif.rullyant@gmail.com')).toBe(true);
    expect(isPlatformAdmin('', '  Hanif.Rullyant@Gmail.com ')).toBe(true);
  });

  it('menolak user biasa tanpa role admin', () => {
    expect(isPlatformAdmin('user', 'pelanggan@froyek.com')).toBe(false);
    expect(isPlatformAdmin('', undefined)).toBe(false);
  });
});
