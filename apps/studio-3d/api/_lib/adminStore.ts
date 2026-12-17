import { emptyStoredAdmin, parseStoredAdmin, type StoredAdmin } from '../../src/admin/superadmin';

const TABLE = 'studio_admin_settings';
const ROW_KEY = 'global';
const memory: { stored: StoredAdmin | null } = { stored: null };

function supabaseConfig(): { url: string; serviceKey: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !serviceKey) return null;
  return { url, serviceKey };
}

export function adminStorageConfigured(): boolean {
  return supabaseConfig() !== null;
}

export function adminTokenSecret(): string | null {
  const secret = process.env.JWT_SECRET || process.env.SUPERADMIN_JWT_SECRET || process.env.MCP_OAUTH_SECRET || '';
  return secret.length >= 16 ? secret : null;
}

export async function readStoredAdmin(): Promise<{ stored: StoredAdmin; persisted: boolean }> {
  const cfg = supabaseConfig();
  if (!cfg) return { stored: memory.stored ?? emptyStoredAdmin(), persisted: false };
  try {
    const res = await fetch(`${cfg.url}/rest/v1/${TABLE}?key=eq.${ROW_KEY}&select=value&limit=1`, {
      headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` },
      cache: 'no-store',
    });
    if (!res.ok) return { stored: memory.stored ?? emptyStoredAdmin(), persisted: false };
    const rows = await res.json() as { value?: unknown }[];
    const raw = Array.isArray(rows) && rows[0] ? rows[0].value : null;
    const stored = parseStoredAdmin(raw);
    memory.stored = stored;
    return { stored, persisted: true };
  } catch {
    return { stored: memory.stored ?? emptyStoredAdmin(), persisted: false };
  }
}

export async function writeStoredAdmin(stored: StoredAdmin): Promise<{ ok: boolean; error?: string }> {
  const cfg = supabaseConfig();
  if (!cfg) {
    return { ok: false, error: 'Penyimpanan pengaturan admin belum dikonfigurasi (SUPABASE_SERVICE_ROLE_KEY / tabel studio_admin_settings).' };
  }
  try {
    const res = await fetch(`${cfg.url}/rest/v1/${TABLE}`, {
      method: 'POST',
      headers: {
        apikey: cfg.serviceKey,
        Authorization: `Bearer ${cfg.serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify([{ key: ROW_KEY, value: stored, updated_at: new Date().toISOString() }]),
    });
    if (!res.ok) return { ok: false, error: `Gagal menyimpan pengaturan admin (HTTP ${res.status}).` };
    memory.stored = stored;
    return { ok: true };
  } catch {
    return { ok: false, error: 'Gagal menghubungi penyimpanan pengaturan admin.' };
  }
}
