export type StudioBrand = 'froyek' | 'intero';

export interface StudioBrandOptions {
  envBrand?: string | null;
  hostname?: string | null;
}

/**
 * Menentukan brand aktif Studio 3D:
 * 1. `VITE_STUDIO_BRAND` bila di-set eksplisit `'intero'` atau `'froyek'`
 * 2. Hostname `intero.id` / `*.intero.id` -> `'intero'`
 * 3. Default -> `'froyek'`
 */
export function getStudioBrand(opts?: StudioBrandOptions): StudioBrand {
  const rawEnv =
    opts?.envBrand !== undefined
      ? opts.envBrand
      : (import.meta.env?.VITE_STUDIO_BRAND as string | undefined);
  const envBrand = String(rawEnv ?? '').trim().toLowerCase();
  if (envBrand === 'intero') return 'intero';
  if (envBrand === 'froyek') return 'froyek';

  const rawHost =
    opts?.hostname !== undefined
      ? opts.hostname
      : typeof window !== 'undefined' && window.location
        ? window.location.hostname
        : '';
  const host = String(rawHost ?? '').trim().toLowerCase();
  if (host === 'intero.id' || host.endsWith('.intero.id')) {
    return 'intero';
  }
  return 'froyek';
}

export function isFroyekStudioMode(opts?: StudioBrandOptions): boolean {
  return getStudioBrand(opts) === 'froyek';
}

export function getStudioStoragePrefix(opts?: StudioBrandOptions): string {
  return isFroyekStudioMode(opts) ? 'froyek_3d_' : 'intero_3d_';
}

export function getStudioAppName(opts?: StudioBrandOptions): string {
  return isFroyekStudioMode(opts) ? 'Froyek 3D Studio' : '3D Intero';
}

export function getStudioDocumentTitle(opts?: StudioBrandOptions): string {
  return isFroyekStudioMode(opts)
    ? 'Froyek 3D Studio'
    : '3D Intero — Desain Kitchen Set 3D';
}

export function isInteroAuthEnabled(opts?: StudioBrandOptions): boolean {
  return !isFroyekStudioMode(opts);
}

export function scopedStudioStorageKey(rawKey: string, opts?: StudioBrandOptions): string {
  const prefix = getStudioStoragePrefix(opts);
  const stripped = rawKey.replace(/^(?:froyek_3d_|intero_3d_|intero_)/, '');
  return `${prefix}${stripped}`;
}
