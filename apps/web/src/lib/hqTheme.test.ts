import { describe, expect, it } from 'vitest';
import {
  HQ_THEME_STORAGE_KEY,
  readInitialHqTheme,
  saveHqTheme,
} from './dashboard/hqTheme';

function mockStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe('Dashboard HQ Theme Default (Fase C3)', () => {
  it('default ke light saat storage kosong atau null', () => {
    expect(readInitialHqTheme(null)).toBe('light');
    expect(readInitialHqTheme(mockStorage())).toBe('light');
  });

  it('mengabaikan kunci legacy froyek.hq.theme=dark agar pengguna kembali ke light', () => {
    const store = mockStorage({ 'froyek.hq.theme': 'dark' });
    expect(readInitialHqTheme(store)).toBe('light');
  });

  it('mempertahankan pilihan dark jika tersimpan di kunci baru v2', () => {
    const store = mockStorage();
    saveHqTheme('dark', store);
    expect(store.getItem(HQ_THEME_STORAGE_KEY)).toBe('dark');
    expect(readInitialHqTheme(store)).toBe('dark');

    saveHqTheme('light', store);
    expect(readInitialHqTheme(store)).toBe('light');
  });
});
