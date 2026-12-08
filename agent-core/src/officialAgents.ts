/**
 * Daftar Resmi 7 Agen Froyek (Single Source of Truth untuk Backend & Dashboard).
 *
 * Setiap modul frontend (Hero Strip, Sarang 7 Agen, Panel Agen, Laci Detail, Chat, Admin)
 * dan backend wajib merujuk ke registry ini agar tidak pernah terjadi daftar agen
 * yang berbeda antar layar atau angka 0/0 pada agen yang memang belum aktif.
 */

export type OfficialCoreAgentId =
  | 'manager'
  | 'project'
  | 'finance'
  | 'hr'
  | 'purchasing'
  | 'cs'
  | 'estimator';

export type OfficialHqAgentId =
  | 'gm'
  | 'proyek'
  | 'keuangan'
  | 'hrd'
  | 'purchasing'
  | 'cs'
  | 'estimator';

export type OfficialAgentSpec = {
  coreId: OfficialCoreAgentId;
  hqId: OfficialHqAgentId;
  name: string;
  shortName: string;
  roleTitle: string;
  domainLabel: string;
  description: string;
  moduleTab: string;
  accent: string;
  iconKey: 'manager' | 'project' | 'finance' | 'hrd' | 'purchasing' | 'cs' | 'estimator';
  /** Apakah mesin eksekusi backend di planner-agent-run sudah aktif penuh */
  engineActive: boolean;
  /** Label jujur bila agen belum aktif */
  inactiveBadge: string | null;
  quickPrompts: readonly string[];
};

export const OFFICIAL_AGENTS: readonly OfficialAgentSpec[] = [
  {
    coreId: 'manager',
    hqId: 'gm',
    name: 'Manajer Umum',
    shortName: 'GM',
    roleTitle: 'Koordinator tim & ringkasan harian',
    domainLabel: 'Lintas Divisi',
    description: 'Menyusun prioritas lintas divisi, mengoordinasikan agen spesialis, dan menyiapkan ringkasan pemilik.',
    moduleTab: 'plan',
    accent: '#10b981',
    iconKey: 'manager',
    engineActive: true,
    inactiveBadge: null,
    quickPrompts: [
      'Rangkum prioritas paling mendesak hari ini',
      'Apa dampak terbesar jika rencana dijalankan?',
    ],
  },
  {
    coreId: 'project',
    hqId: 'proyek',
    name: 'Agen Proyek',
    shortName: 'Proyek',
    roleTitle: 'Lapangan, jadwal & progres kerja',
    domainLabel: 'Proyek & Lapangan',
    description: 'Memantau deviasi progres, tenggat item kerja, kelengkapan penanggung jawab, serta update mandor.',
    moduleTab: 'projects',
    accent: '#f59e0b',
    iconKey: 'project',
    engineActive: true,
    inactiveBadge: null,
    quickPrompts: [
      'Cek proyek yang progresnya melambat minggu ini',
      'Minta pembaruan progres dari penanggung jawab proyek aktif',
    ],
  },
  {
    coreId: 'finance',
    hqId: 'keuangan',
    name: 'Agen Keuangan',
    shortName: 'Keuangan',
    roleTitle: 'Kas, piutang, tagihan & buku besar',
    domainLabel: 'Keuangan',
    description: 'Menjaga keterlacakan kas masuk/keluar, mengingatkan piutang jatuh tempo, dan merapikan transaksi tanpa pihak.',
    moduleTab: 'finance',
    accent: '#38bdf8',
    iconKey: 'finance',
    engineActive: true,
    inactiveBadge: null,
    quickPrompts: [
      'Cek piutang yang perlu ditindaklanjuti minggu ini',
      'Lacak transaksi keuangan yang belum lengkap',
    ],
  },
  {
    coreId: 'hr',
    hqId: 'hrd',
    name: 'Agen SDM & Upah',
    shortName: 'SDM',
    roleTitle: 'Absensi, kasbon & draf upah',
    domainLabel: 'SDM & Absensi',
    description: 'Memeriksa log absensi tukang, menjaga batas kasbon aktif, dan menyiapkan draf gaji mingguan.',
    moduleTab: 'hr',
    accent: '#34d399',
    iconKey: 'hrd',
    engineActive: true,
    inactiveBadge: null,
    quickPrompts: [
      'Rekap pekerja yang belum absen hari ini',
      'Tinjau kasbon karyawan yang masih menggantung',
    ],
  },
  {
    coreId: 'purchasing',
    hqId: 'purchasing',
    name: 'Agen Pembelian',
    shortName: 'Pembelian',
    roleTitle: 'Belanja material, PO & pemasok',
    domainLabel: 'Pembelian & Stok',
    description: 'Membandingkan kebutuhan pembelian terhadap RAP, memeriksa harga vendor, dan memantau penerimaan barang.',
    moduleTab: 'projects',
    accent: '#f97316',
    iconKey: 'purchasing',
    engineActive: true,
    inactiveBadge: null,
    quickPrompts: [
      'Periksa pengajuan pembelian di luar RAP',
      'Cek PO yang belum lengkap dokumen penerimaannya',
    ],
  },
  {
    coreId: 'cs',
    hqId: 'cs',
    name: 'Agen Layanan Klien',
    shortName: 'Layanan Klien',
    roleTitle: 'Update berkala & pesan klien',
    domainLabel: 'Layanan Klien',
    description: 'Menyiapkan draf kabar progres klien dan menjaga token akses portal tetap aman (pengiriman tetap butuh izin Anda).',
    moduleTab: 'projects',
    accent: '#2dd4bf',
    iconKey: 'cs',
    engineActive: true,
    inactiveBadge: null,
    quickPrompts: [
      'Buat draf kabar progres mingguan untuk klien',
      'Cek pertanyaan klien yang belum dibalas',
    ],
  },
  {
    coreId: 'estimator',
    hqId: 'estimator',
    name: 'Agen Penawaran & RAB',
    shortName: 'Estimator',
    roleTitle: 'Estimasi & kontrol anggaran RAB',
    domainLabel: 'Estimasi & RAB',
    description: 'Menghubungkan harga master ke penawaran dan menjaga konsistensi margin RAB. Mesin otomatisnya sedang disiapkan.',
    moduleTab: 'estimator',
    accent: '#a78bfa',
    iconKey: 'estimator',
    engineActive: false,
    inactiveBadge: 'Belum aktif',
    quickPrompts: [
      'Kapan agen penawaran & RAB diaktifkan penuh?',
    ],
  },
] as const;

export const OFFICIAL_AGENT_ORDER_CORE: readonly OfficialCoreAgentId[] = OFFICIAL_AGENTS.map((a) => a.coreId);
export const OFFICIAL_AGENT_ORDER_HQ: readonly OfficialHqAgentId[] = OFFICIAL_AGENTS.map((a) => a.hqId);

const BY_CORE = new Map<string, OfficialAgentSpec>(OFFICIAL_AGENTS.map((a) => [a.coreId, a]));
const BY_HQ = new Map<string, OfficialAgentSpec>(OFFICIAL_AGENTS.map((a) => [a.hqId, a]));

const ALIAS_MAP: Record<string, OfficialCoreAgentId> = {
  manager: 'manager',
  gm: 'manager',
  orchestrator: 'manager',
  project: 'project',
  proyek: 'project',
  finance: 'finance',
  keuangan: 'finance',
  hr: 'hr',
  hrd: 'hr',
  sdm: 'hr',
  purchasing: 'purchasing',
  pembelian: 'purchasing',
  procurement: 'purchasing',
  cs: 'cs',
  client: 'cs',
  estimator: 'estimator',
  rab: 'estimator',
};

export function normalizeOfficialCoreId(raw?: string | null): OfficialCoreAgentId {
  const key = String(raw || '').trim().toLowerCase();
  return ALIAS_MAP[key] ?? 'manager';
}

export function normalizeOfficialHqId(raw?: string | null): OfficialHqAgentId {
  const coreId = normalizeOfficialCoreId(raw);
  return (BY_CORE.get(coreId)?.hqId ?? 'gm') as OfficialHqAgentId;
}

export function getOfficialAgent(id?: string | null): OfficialAgentSpec {
  const clean = String(id || '').trim().toLowerCase();
  return (
    BY_CORE.get(clean) ??
    BY_HQ.get(clean) ??
    BY_CORE.get(normalizeOfficialCoreId(clean)) ??
    OFFICIAL_AGENTS[0]
  );
}

export function toCoreAgentId(id?: string | null): OfficialCoreAgentId {
  return getOfficialAgent(id).coreId;
}

export function toHqAgentId(id?: string | null): OfficialHqAgentId {
  return getOfficialAgent(id).hqId;
}

export function isEngineActiveAgent(id?: string | null): boolean {
  return getOfficialAgent(id).engineActive;
}
