import { supabase } from '../../lib/supabase';

export type CounterpartyKind = 'karyawan' | 'proyek' | 'pelanggan' | 'vendor' | 'pemilik' | 'pihak_luar';

export interface CounterpartyOption {
  id: string;
  orgId: string;
  displayName: string;
  kind: CounterpartyKind;
  sourceTable: string | null;
  sourceId: string | null;
  needsReview: boolean;
}

const VALID_KINDS = new Set<CounterpartyKind>([
  'karyawan',
  'proyek',
  'pelanggan',
  'vendor',
  'pemilik',
  'pihak_luar',
]);

export function normalizeCounterpartyKind(raw?: string | null): CounterpartyKind {
  const k = String(raw || '').trim().toLowerCase();
  if (VALID_KINDS.has(k as CounterpartyKind)) return k as CounterpartyKind;
  if (k === 'project') return 'proyek';
  if (k === 'employee' || k === 'worker' || k === 'orang') return 'karyawan';
  if (k === 'owner') return 'pemilik';
  if (k === 'client') return 'pelanggan';
  if (k === 'supplier') return 'vendor';
  return 'pihak_luar';
}

export function counterpartyKindLabel(kind: CounterpartyKind): string {
  switch (kind) {
    case 'karyawan': return 'Karyawan';
    case 'proyek': return 'Proyek';
    case 'pelanggan': return 'Pelanggan';
    case 'vendor': return 'Vendor / Supplier';
    case 'pemilik': return 'Pemilik';
    default: return 'Pihak Luar';
  }
}

export async function ensureCounterpartyFromSource(input: {
  orgId: string;
  displayName: string;
  kind: CounterpartyKind;
  sourceTable?: string | null;
  sourceId?: string | null;
  needsReview?: boolean;
}): Promise<CounterpartyOption> {
  const cleanName = input.displayName.trim();
  if (!cleanName) throw new Error('Nama subjek/counterparty wajib diisi.');
  const norm = cleanName.toLowerCase().replace(/\s+/g, ' ');

  const { data: rpcId, error: rpcErr } = await supabase.rpc('planner_upsert_party', {
    p_org_id: input.orgId,
    p_display_name: cleanName,
    p_kind: input.kind,
    p_source_table: input.sourceTable ?? null,
    p_source_id: input.sourceId ?? null,
    p_needs_review: Boolean(input.needsReview),
  });

  if (!rpcErr && rpcId) {
    return {
      id: String(rpcId),
      orgId: input.orgId,
      displayName: cleanName,
      kind: input.kind,
      sourceTable: input.sourceTable ?? null,
      sourceId: input.sourceId ?? null,
      needsReview: Boolean(input.needsReview),
    };
  }

  // Fallback direct lookup/insert when RPC is mocked or unavailable
  const { data: existing } = await supabase
    .from('planner_parties')
    .select('*')
    .eq('org_id', input.orgId)
    .eq('normalized_name', norm)
    .eq('kind', input.kind)
    .maybeSingle();

  if (existing) {
    return mapPartyRow(existing as Record<string, unknown>);
  }

  const { data: inserted, error: insErr } = await supabase
    .from('planner_parties')
    .insert({
      org_id: input.orgId,
      display_name: cleanName,
      normalized_name: norm,
      kind: input.kind,
      source_table: input.sourceTable ?? null,
      source_id: input.sourceId ?? null,
      needs_review: Boolean(input.needsReview),
    })
    .select()
    .single();

  if (insErr || !inserted) throw new Error(insErr?.message || 'Gagal membuat counterparty.');
  return mapPartyRow(inserted as Record<string, unknown>);
}

export async function createExternalCounterparty(
  orgId: string,
  displayName: string,
): Promise<CounterpartyOption> {
  return ensureCounterpartyFromSource({
    orgId,
    displayName,
    kind: 'pihak_luar',
    sourceTable: null,
    sourceId: null,
    needsReview: false,
  });
}

function mapPartyRow(row: Record<string, unknown>): CounterpartyOption {
  return {
    id: String(row.id),
    orgId: String(row.org_id),
    displayName: String(row.display_name || ''),
    kind: normalizeCounterpartyKind(row.kind as string),
    sourceTable: (row.source_table as string) || null,
    sourceId: (row.source_id as string) || null,
    needsReview: Boolean(row.needs_review),
  };
}

/**
 * Loads all selectable counterparties for an org.
 * Seeds/reads from `planner_parties` + active projects, org members (employees/owners), and project clients
 * so users always choose a concrete counterparty from dropdown (no free-text transactions).
 */
export async function loadCounterparties(orgId: string): Promise<CounterpartyOption[]> {
  const [partiesRes, projectsRes, membersRes] = await Promise.all([
    supabase.from('planner_parties').select('*').eq('org_id', orgId).order('display_name'),
    supabase
      .from('planner_projects')
      .select('id, name, client_name')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .order('name'),
    supabase
      .from('planner_org_members')
      .select('id, user_id, role, position, employee_id, bank_holder')
      .eq('org_id', orgId)
      .eq('status', 'active'),
  ]);

  if (partiesRes.error) throw new Error(partiesRes.error.message);

  const list: CounterpartyOption[] = (partiesRes.data || []).map((r) =>
    mapPartyRow(r as Record<string, unknown>),
  );
  const existingKeys = new Set(
    list.map((p) => `${p.kind}:${p.displayName.trim().toLowerCase().replace(/\s+/g, ' ')}`),
  );

  const tryRegisterMissing = async (
    displayName: string | null | undefined,
    kind: CounterpartyKind,
    sourceTable: string,
    sourceId: string,
  ) => {
    const clean = (displayName || '').trim();
    if (!clean) return;
    const key = `${kind}:${clean.toLowerCase().replace(/\s+/g, ' ')}`;
    if (existingKeys.has(key)) return;
    existingKeys.add(key);
    try {
      const created = await ensureCounterpartyFromSource({
        orgId,
        displayName: clean,
        kind,
        sourceTable,
        sourceId,
        needsReview: false,
      });
      list.push(created);
    } catch {
      // Ignore concurrent upsert / read-only member permission errors while populating dropdown
    }
  };

  for (const p of (projectsRes.data || []) as Array<Record<string, unknown>>) {
    await tryRegisterMissing(p.name as string, 'proyek', 'planner_projects', String(p.id));
    await tryRegisterMissing(p.client_name as string, 'pelanggan', 'planner_projects', String(p.id));
  }

  for (const m of (membersRes.data || []) as Array<Record<string, unknown>>) {
    const role = String(m.role || '').toLowerCase();
    const label =
      (m.bank_holder as string)
      || (m.employee_id as string)
      || (m.position as string)
      || (role === 'owner' ? 'Pemilik Perusahaan' : `Karyawan ${String(m.user_id).slice(0, 6)}`);
    await tryRegisterMissing(
      label,
      role === 'owner' ? 'pemilik' : 'karyawan',
      'planner_org_members',
      String(m.id),
    );
  }

  return list.sort((a, b) => a.displayName.localeCompare(b.displayName, 'id'));
}
