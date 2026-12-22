import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';

export type AutoImportEncoding = 'b64' | 'lz';

export interface AutoImportPayload {
  json: string;
  encoding: AutoImportEncoding;
}

export type StudioJsonKind = 'house_scene' | 'froyek_furniture' | 'kernel_scene' | 'project' | 'unknown';

const B64_HASH_PREFIX = '#froyek_b64=';
const LZ_HASH_PREFIX = '#froyek_lz=';

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(encoded: string): Uint8Array {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (encoded.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function encodeAutoImportB64(json: string): string {
  const bytes = new TextEncoder().encode(json);
  return `${B64_HASH_PREFIX}${bytesToBase64Url(bytes)}`;
}

export function encodeAutoImportLz(json: string): string {
  return `${LZ_HASH_PREFIX}${compressToEncodedURIComponent(json)}`;
}

export function decodeAutoImportHash(hash: string): AutoImportPayload | null {
  const h = hash.startsWith('#') ? hash : `#${hash}`;
  if (h.startsWith(B64_HASH_PREFIX)) {
    const encoded = h.slice(B64_HASH_PREFIX.length).trim();
    if (!encoded) return null;
    try {
      const bytes = base64UrlToBytes(decodeURIComponent(encoded));
      return { json: new TextDecoder('utf-8').decode(bytes), encoding: 'b64' };
    } catch {
      return null;
    }
  }
  if (h.startsWith(LZ_HASH_PREFIX)) {
    const encoded = h.slice(LZ_HASH_PREFIX.length).trim();
    if (!encoded) return null;
    try {
      const json = decompressFromEncodedURIComponent(encoded);
      return json ? { json, encoding: 'lz' } : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** URL satu-klik ke 3d.froyek.com yang langsung memuat JSON hasil generate (auto-import). */
export function buildAutoImportUrl(baseUrl: string, json: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/?import=auto${encodeAutoImportLz(json)}`;
}

export function isKernelScenePayload(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const rec = raw as Record<string, unknown>;
  if (rec.version === '2.0' && Array.isArray(rec.nodes)) return true;
  return Boolean(rec.scene && typeof rec.scene === 'object' && isKernelScenePayload(rec.scene));
}

export function isAutoImportLocation(search: string, hash: string): boolean {
  const params = new URLSearchParams(search);
  if (params.get('import') !== 'auto') return false;
  return decodeAutoImportHash(hash) !== null;
}

export function clearAutoImportHashEverywhere(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = `${window.location.pathname}${window.location.search}`;
    window.history.replaceState(null, '', url);
  } catch {
    /* history tidak tersedia (mis. iframe sandbox) */
  }
}

export function parseLooseJsonText(text: string): unknown {
  let s = text.trim();
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1).trim();
  const fence = s.match(/^```(?:json|JSON)?\s*([\s\S]*?)\s*```$/);
  if (fence) s = fence[1].trim();
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

export function detectStudioJsonKind(raw: unknown): StudioJsonKind {
  const parsed = typeof raw === 'string' ? parseLooseJsonText(raw) : raw;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 'unknown';
  const rec = parsed as Record<string, unknown>;
  if (isKernelScenePayload(rec)) return 'kernel_scene';
  const version = typeof rec.schemaVersion === 'string' ? rec.schemaVersion : '';
  if (version === 'HouseSceneV1' || (rec.site && Array.isArray(rec.rooms) && Array.isArray(rec.levels))) return 'house_scene';
  if (version === 'FroyekFurnitureV1' || version === 'FroyekFurnitureV2' || Array.isArray(rec.units)) return 'froyek_furniture';
  if (rec.kind === 'wizard') return 'unknown';
  if (Array.isArray(rec.cabinets) || Array.isArray(rec.items) || typeof rec.formatVersion === 'number' || rec.kind === 'froyek_project_doc' || rec.doc) return 'project';
  return 'unknown';
}
