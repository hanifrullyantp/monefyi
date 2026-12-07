export const HQ_THEME_STORAGE_KEY = 'froyek.hq.theme.v2';

export type HqTheme = 'light' | 'dark';

type MinimalStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
};

/**
 * Membaca tema awal Dashboard HQ.
 * Default WAJIB 'light' untuk semua pengguna kecuali eksplisit tersimpan 'dark' di froyek.hq.theme.v2.
 * Kunci lama ('froyek.hq.theme') dan prefers-color-scheme diabaikan agar pengguna lama tetap mendapatkan Light mode.
 */
export function readInitialHqTheme(storage?: MinimalStorage | null): HqTheme {
  const store =
    storage !== undefined
      ? storage
      : typeof localStorage !== 'undefined'
        ? localStorage
        : null;
  if (!store) return 'light';
  try {
    return store.getItem(HQ_THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveHqTheme(theme: HqTheme, storage?: MinimalStorage | null): void {
  const store =
    storage !== undefined
      ? storage
      : typeof localStorage !== 'undefined'
        ? localStorage
        : null;
  if (!store) return;
  try {
    store.setItem(HQ_THEME_STORAGE_KEY, theme);
  } catch {
    /* ignore storage quota error */
  }
}
