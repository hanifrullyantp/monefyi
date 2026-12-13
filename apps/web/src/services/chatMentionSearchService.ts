import { supabase } from '../lib/supabase';
import type { ChatEntityRef, ChatEntityRefType } from '../lib/chat/chatBlocks';
import type { Project } from '../store/appStore';
import { APP_KNOWLEDGE_ENTRIES } from '@agent-core/appKnowledgeBase.generated';

export interface MentionSearchDataset {
  orgId: string;
  projects?: readonly Project[];
  transactions?: ReadonlyArray<{
    id: string;
    tenant_id?: string;
    org_id?: string;
    description?: string;
    amount: number;
    date?: string;
    type?: string;
    category?: string;
  }>;
  estimations?: ReadonlyArray<{
    id: string;
    org_id?: string;
    tenant_id?: string;
    code?: string | null;
    title?: string;
    customer_name?: string | null;
    client_name?: string;
    project_id?: string | null;
    updated_at?: string;
  }>;
  materials?: ReadonlyArray<{
    id: string;
    org_id?: string;
    tenant_id?: string;
    name?: string;
    unit?: string;
    unit_price?: number;
  }>;
  employees?: ReadonlyArray<{
    id: string;
    org_id?: string;
    tenant_id?: string;
    name?: string;
    role?: string;
  }>;
  parties?: ReadonlyArray<{
    id: string;
    org_id?: string;
    tenant_id?: string;
    name?: string;
    party_type?: string;
  }>;
  documents?: ReadonlyArray<{
    id: string;
    org_id?: string;
    tenant_id?: string;
    title?: string;
    kind?: string;
    route?: string;
  }>;
}

export const MENTION_TYPE_LABEL: Record<ChatEntityRefType, string> = {
  proyek: 'Proyek',
  estimasi: 'Estimasi / RAB',
  barang: 'Barang & Material',
  transaksi: 'Transaksi Kas',
  karyawan: 'Karyawan',
  pihak: 'Klien / Supplier',
  dokumen: 'Dokumen / Panduan',
  halaman: 'Halaman Aplikasi',
};

export interface SlashCommandItem {
  command: '/catat' | '/scan' | '/foto' | '/baru';
  label: string;
  description: string;
}

export const SLASH_COMMANDS: readonly SlashCommandItem[] = [
  { command: '/catat', label: 'Input Cepat', description: 'Catat pengeluaran atau progres lewat formulir singkat' },
  { command: '/scan', label: 'Scan Kesehatan Bisnis', description: 'Periksa masalah proyek, kas & karyawan bulan ini' },
  { command: '/foto', label: 'Lampirkan Foto', description: 'Kirim foto nota/struk atau bukti progres lapangan' },
  { command: '/baru', label: 'Chat Baru', description: 'Mulai utas percakapan baru tanpa menghapus riwayat lama' },
];

const APP_PAGES: readonly ChatEntityRef[] = [
  { tipe: 'halaman', id: 'page-home', nama: 'Dashboard Utama', route: '/app?tab=home', subtitle: 'Ringkasan usaha & kesehatan bisnis' },
  { tipe: 'halaman', id: 'page-projects', nama: 'Daftar Proyek', route: '/app?tab=projects', subtitle: 'Proyek aktif, RAP & jadwal kerja' },
  { tipe: 'halaman', id: 'page-finance', nama: 'Keuangan Bisnis', route: '/app/finance-v2', subtitle: 'Kas, piutang, hutang & laporan' },
  { tipe: 'halaman', id: 'page-estimator', nama: 'Estimator & Penawaran', route: '/app/estimator', subtitle: 'Hitung HPP, RAB & PDF penawaran' },
  { tipe: 'halaman', id: 'page-hr', nama: 'HR & Karyawan', route: '/app?tab=hr', subtitle: 'Absensi, kasbon & draf gaji' },
  { tipe: 'halaman', id: 'page-database', nama: 'Database Barang & Pihak', route: '/app/database', subtitle: 'Harga bahan, klien & pemasok' },
  { tipe: 'halaman', id: 'page-settings', nama: 'Pengaturan Usaha & Akun', route: '/app?tab=settings', subtitle: 'Profil, logo merek & Telegram' },
];

function belongsToOrg(rowOrg: unknown, expectedOrgId: string): boolean {
  if (!rowOrg) return expectedOrgId === 'demo';
  return String(rowOrg) === expectedOrgId;
}

/**
 * Mencari kandidat @mention lintas 8 kategori dengan isolasi ketat orgId.
 * Hasil selalu terstruktur (`ChatEntityRef`) dan diurutkan terbaru lebih dulu.
 */
export function searchLocalMentions(
  query: string,
  dataset: MentionSearchDataset,
  limit = 14,
): ChatEntityRef[] {
  const orgId = dataset.orgId;
  if (!orgId) return [];
  const q = String(query ?? '').trim().toLowerCase();
  const hits: ChatEntityRef[] = [];

  // 1. Proyek (terbaru dulu)
  const sortedProjects = [...(dataset.projects ?? [])]
    .filter((p) => belongsToOrg(p.tenant_id, orgId))
    .sort((a, b) => Date.parse(b.updated_at || b.created_at || '') - Date.parse(a.updated_at || a.created_at || ''));
  for (const p of sortedProjects) {
    if (!q || p.name.toLowerCase().includes(q) || (p.client_name || '').toLowerCase().includes(q)) {
      const ownerPrefix = p.client_name ? `Owner: ${p.client_name} · ` : '';
      hits.push({
        tipe: 'proyek',
        id: p.id,
        nama: p.name,
        route: `/app/projects/${p.id}`,
        subtitle: `Proyek · ${ownerPrefix}Progres ${Math.round(Number(p.progress_percentage || 0))}%`,
      });
    }
  }

  // 2. Transaksi (terbaru dulu)
  const sortedTx = [...(dataset.transactions ?? [])]
    .filter((t) => belongsToOrg(t.org_id ?? t.tenant_id, orgId))
    .sort((a, b) => Date.parse(b.date || '') - Date.parse(a.date || ''));
  for (const t of sortedTx) {
    const desc = t.description || t.category || 'Transaksi';
    if (!q || desc.toLowerCase().includes(q)) {
      hits.push({
        tipe: 'transaksi',
        id: t.id,
        nama: desc,
        route: '/app/finance-v2',
        subtitle: `Rp ${Math.round(Math.abs(Number(t.amount || 0))).toLocaleString('id-ID')}${t.date ? ` · ${t.date.slice(0, 10)}` : ''}`,
      });
    }
  }

  // 3. Estimasi / RAB
  for (const est of dataset.estimations ?? []) {
    if (!belongsToOrg(est.org_id ?? est.tenant_id, orgId)) continue;
    const title = est.title || 'Estimasi Penawaran';
    const owner = String(est.customer_name || est.client_name || '').trim();
    const code = String(est.code || '').trim();
    if (
      !q ||
      title.toLowerCase().includes(q) ||
      owner.toLowerCase().includes(q) ||
      code.toLowerCase().includes(q)
    ) {
      hits.push({
        tipe: 'estimasi',
        id: est.id,
        nama: title,
        route: `/app/estimator/${est.id}`,
        subtitle: owner ? `Estimator · Owner: ${owner}` : 'Estimasi / RAB',
      });
    }
  }

  // 4. Barang / Material
  for (const mat of dataset.materials ?? []) {
    if (!belongsToOrg(mat.org_id ?? mat.tenant_id, orgId)) continue;
    const name = mat.name || 'Barang';
    if (!q || name.toLowerCase().includes(q)) {
      hits.push({
        tipe: 'barang',
        id: mat.id,
        nama: name,
        route: '/app/database',
        subtitle:
          typeof mat.unit_price === 'number'
            ? `Rp ${Math.round(mat.unit_price).toLocaleString('id-ID')}/${mat.unit || 'unit'}`
            : 'Material / Barang',
      });
    }
  }

  // 5. Karyawan
  for (const emp of dataset.employees ?? []) {
    if (!belongsToOrg(emp.org_id ?? emp.tenant_id, orgId)) continue;
    const name = emp.name || 'Anggota tim';
    if (!q || name.toLowerCase().includes(q)) {
      hits.push({
        tipe: 'karyawan',
        id: emp.id,
        nama: name,
        route: '/app?tab=hr',
        subtitle: emp.role ? `Karyawan · ${emp.role}` : 'Karyawan',
      });
    }
  }

  // 6. Pihak (Klien / Supplier)
  for (const pt of dataset.parties ?? []) {
    if (!belongsToOrg(pt.org_id ?? pt.tenant_id, orgId)) continue;
    const name = pt.name || 'Pihak';
    if (!q || name.toLowerCase().includes(q)) {
      hits.push({
        tipe: 'pihak',
        id: pt.id,
        nama: name,
        route: '/app/database',
        subtitle: pt.party_type || 'Klien / Supplier',
      });
    }
  }

  // 7. Dokumen & Panduan Aplikasi
  for (const doc of dataset.documents ?? []) {
    if (!belongsToOrg(doc.org_id ?? doc.tenant_id, orgId)) continue;
    const title = doc.title || 'Dokumen';
    if (!q || title.toLowerCase().includes(q)) {
      hits.push({
        tipe: 'dokumen',
        id: doc.id,
        nama: title,
        route: doc.route || '/app?tab=home',
        subtitle: doc.kind || 'Dokumen PDF / Laporan',
      });
    }
  }
  for (const kb of APP_KNOWLEDGE_ENTRIES) {
    if (!q || kb.title.toLowerCase().includes(q) || kb.keywords.some((k) => k.includes(q))) {
      hits.push({
        tipe: 'dokumen',
        id: kb.id,
        nama: kb.title,
        route: kb.route,
        subtitle: `Panduan ${kb.domain}`,
      });
    }
  }

  // 8. Halaman Aplikasi
  for (const pg of APP_PAGES) {
    if (!q || pg.nama.toLowerCase().includes(q) || (pg.subtitle || '').toLowerCase().includes(q)) {
      hits.push(pg);
    }
  }

  const dedup = new Map<string, ChatEntityRef>();
  for (const item of hits) {
    const key = `${item.tipe}:${item.id}`;
    if (!dedup.has(key)) dedup.set(key, item);
  }
  return Array.from(dedup.values()).slice(0, limit);
}

/**
 * Pencarian asinkron untuk mode produksi (terikat RLS Supabase org_id) digabung hasil lokal.
 */
export async function searchMentionsWithOrgRls(
  query: string,
  dataset: MentionSearchDataset,
  demoActive: boolean,
): Promise<ChatEntityRef[]> {
  const local = searchLocalMentions(query, dataset, 12);
  if (demoActive || !dataset.orgId || dataset.orgId === 'demo') {
    return local;
  }
  const clean = query.trim();
  if (clean.length < 2) return local;
  const safeQ = clean.replace(/[%_,()]/g, ' ').trim();
  if (safeQ.length < 2) return local;

  const extra: ChatEntityRef[] = [];
  try {
    const [projRes, estRes, partyRes, empRes, matRes] = await Promise.all([
      supabase
        .from('planner_projects')
        .select('id, name, client_name, progress_pct, updated_at')
        .eq('org_id', dataset.orgId)
        .is('deleted_at', null)
        .or(`name.ilike.%${safeQ}%,client_name.ilike.%${safeQ}%`)
        .order('updated_at', { ascending: false })
        .limit(5),
      supabase
        .from('planner_estimations')
        .select('id, code, title, customer_name, project_id, converted_project_id, updated_at')
        .eq('org_id', dataset.orgId)
        .is('deleted_at', null)
        .or(`title.ilike.%${safeQ}%,customer_name.ilike.%${safeQ}%,code.ilike.%${safeQ}%`)
        .order('updated_at', { ascending: false })
        .limit(5),
      supabase
        .from('planner_parties')
        .select('id, name, kind')
        .eq('org_id', dataset.orgId)
        .ilike('name', `%${safeQ}%`)
        .limit(3),
      supabase
        .from('planner_org_members')
        .select('id, display_name, role')
        .eq('org_id', dataset.orgId)
        .ilike('display_name', `%${safeQ}%`)
        .limit(3),
      supabase
        .from('planner_inventory_items')
        .select('id, name, unit')
        .eq('org_id', dataset.orgId)
        .ilike('name', `%${safeQ}%`)
        .limit(3),
    ]);

    for (const r of (projRes.data ?? []) as Array<Record<string, unknown>>) {
      const owner = r.client_name ? `Owner: ${String(r.client_name)} · ` : '';
      extra.push({
        tipe: 'proyek',
        id: String(r.id),
        nama: String(r.name || 'Proyek'),
        route: `/app/projects/${String(r.id)}`,
        subtitle: `Proyek · ${owner}Progres ${Math.round(Number(r.progress_pct || 0))}%`,
      });
    }
    for (const r of (estRes.data ?? []) as Array<Record<string, unknown>>) {
      const owner = r.customer_name ? String(r.customer_name) : '';
      extra.push({
        tipe: 'estimasi',
        id: String(r.id),
        nama: String(r.title || 'Estimasi'),
        route: `/app/estimator/${String(r.id)}`,
        subtitle: owner ? `Estimator · Owner: ${owner}` : 'Estimasi / RAB',
      });
    }
    for (const r of (partyRes.data ?? []) as Array<Record<string, unknown>>) {
      extra.push({
        tipe: 'pihak',
        id: String(r.id),
        nama: String(r.name || 'Pihak'),
        route: '/app/database',
        subtitle: String(r.kind || 'Klien / Supplier'),
      });
    }
    for (const r of (empRes.data ?? []) as Array<Record<string, unknown>>) {
      extra.push({
        tipe: 'karyawan',
        id: String(r.id),
        nama: String(r.display_name || 'Karyawan'),
        route: '/app?tab=hr',
        subtitle: String(r.role || 'Anggota tim'),
      });
    }
    for (const r of (matRes.data ?? []) as Array<Record<string, unknown>>) {
      extra.push({
        tipe: 'barang',
        id: String(r.id),
        nama: String(r.name || 'Material'),
        route: '/app/database',
        subtitle: String(r.unit || 'Barang'),
      });
    }
  } catch {
    // Gunakan hasil lokal saja bila offline
  }

  const merged = new Map<string, ChatEntityRef>();
  for (const item of [...local, ...extra]) {
    merged.set(`${item.tipe}:${item.id}`, item);
  }
  return Array.from(merged.values()).slice(0, 14);
}
