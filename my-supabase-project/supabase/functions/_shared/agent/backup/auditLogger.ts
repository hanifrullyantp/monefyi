import { redactAuditPayload, sanitizeUntrustedAuditText } from './redaction.ts';

export interface ServerAuditInsertInput {
  orgId: string;
  aktor: 'pengguna' | 'ai' | 'sistem';
  aktorId?: string | null;
  aksi: string;
  entitas: string;
  entitasId?: string | null;
  nilaiSebelum?: Record<string, unknown> | null;
  nilaiSesudah?: Record<string, unknown> | null;
  sumber: 'ui' | 'chat' | 'plan' | 'job' | 'db_trigger';
  sesiId?: string | null;
  rencanaId?: string | null;
  hasil?: 'berhasil' | 'gagal' | 'ditolak' | 'dibatalkan';
  catatan?: string | null;
  merujukKe?: string | null;
}

export interface MinimalSupabaseInsertClient {
  from: (table: string) => {
    insert: (row: Record<string, unknown>) => {
      select?: (cols: string) => {
        maybeSingle?: () => Promise<{ data: Record<string, unknown> | null; error: unknown }>;
      };
    };
  };
}

export function buildAuditEventPayload(input: ServerAuditInsertInput): Record<string, unknown> {
  return {
    org_id: input.orgId,
    aktor: input.aktor,
    aktor_id: input.aktorId ?? null,
    aksi: input.aksi,
    entitas: input.entitas,
    entitas_id: input.entitasId ?? null,
    nilai_sebelum: input.nilaiSebelum ? redactAuditPayload(input.nilaiSebelum) : null,
    nilai_sesudah: input.nilaiSesudah ? redactAuditPayload(input.nilaiSesudah) : null,
    sumber: input.sumber,
    sesi_id: input.sesiId ?? null,
    rencana_id: input.rencanaId ?? null,
    hasil: input.hasil ?? 'berhasil',
    catatan: input.catatan ? sanitizeUntrustedAuditText(input.catatan, 240) : null,
    merujuk_ke: input.merujukKe ?? null,
  };
}

export async function logAuditEventServer(
  client: MinimalSupabaseInsertClient,
  input: ServerAuditInsertInput,
): Promise<{ id?: string; ok: boolean }> {
  try {
    const payload = buildAuditEventPayload(input);
    const q = client.from('audit_events').insert(payload);
    if (q.select) {
      const sel = q.select('id');
      if (sel.maybeSingle) {
        const { data, error } = await sel.maybeSingle();
        if (error) return { ok: false };
        return { ok: true, id: data?.id ? String(data.id) : undefined };
      }
    }
    await (q as unknown as Promise<unknown>);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
