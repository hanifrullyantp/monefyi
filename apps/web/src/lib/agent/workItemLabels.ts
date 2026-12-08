/**
 * Kamus Bahasa Manusia Pemilik Froyek (Fase F1)
 *
 * Seluruh status mentah DB, kode SOP, istilah otonomi L0-L3, dan status rencana
 * diterjemahkan menjadi bahasa Indonesia yang ramah pengguna awam.
 * Pengenal teknis/mesin hanya boleh ditampilkan di blok "Detail teknis" terlipat.
 */

export type UnifiedWorkStatus =
  | 'perlu_anda'
  | 'menunggu_giliran'
  | 'sedang_dikerjakan'
  | 'selesai'
  | 'ditunda_diabaikan';

export type WorkItemOrigin =
  | 'inisiatif_ai'
  | 'perintah_pemilik'
  | 'jadwal_rutin';

export type WorkItemSourceTable =
  | 'inbox'
  | 'plan_step'
  | 'task'
  | 'notice'
  | 'local_command';

export const UNIFIED_STATUS_META: Record<
  UnifiedWorkStatus,
  {
    key: UnifiedWorkStatus;
    label: string;
    shortLabel: string;
    tone: 'amber' | 'sky' | 'emerald' | 'slate';
    description: string;
  }
> = {
  perlu_anda: {
    key: 'perlu_anda',
    label: 'Perlu Anda',
    shortLabel: 'Perlu Anda',
    tone: 'amber',
    description: 'Menunggu keputusan, izin, atau tindak lanjut Anda sebelum agen melangkah.',
  },
  menunggu_giliran: {
    key: 'menunggu_giliran',
    label: 'Menunggu giliran',
    shortLabel: 'Menunggu',
    tone: 'sky',
    description: 'Sudah disiapkan atau disetujui, menunggu giliran dijalankan agen.',
  },
  sedang_dikerjakan: {
    key: 'sedang_dikerjakan',
    label: 'Sedang dikerjakan',
    shortLabel: 'Dikerjakan',
    tone: 'emerald',
    description: 'Sedang diproses aktif oleh agen terkait.',
  },
  selesai: {
    key: 'selesai',
    label: 'Selesai',
    shortLabel: 'Selesai',
    tone: 'emerald',
    description: 'Sudah selesai dijalankan atau ditinjau.',
  },
  ditunda_diabaikan: {
    key: 'ditunda_diabaikan',
    label: 'Ditunda / Diabaikan',
    shortLabel: 'Ditunda',
    tone: 'slate',
    description: 'Ditunda sementara, ditolak, atau dilewati atas arahan Anda.',
  },
};

export const ORIGIN_LABELS: Record<WorkItemOrigin, string> = {
  inisiatif_ai: 'Usulan AI',
  perintah_pemilik: 'Perintah Anda',
  jadwal_rutin: 'Jadwal Rutin',
};

const SOP_OR_TOOL_HUMAN_TITLES: Record<string, string> = {
  minta_update_progres_lapangan: 'Meminta kabar progres lapangan dari penanggung jawab proyek',
  proyek_cek_deviasi: 'Memeriksa ketertinggalan jadwal & realisasi proyek',
  cek_deviasi_progres: 'Memeriksa proyek yang progresnya tertinggal',
  keuangan_tindak_lanjut_piutang: 'Menyiapkan pengingat penagihan piutang jatuh tempo',
  keuangan_cek_kas_harian: 'Memeriksa pergerakan kas masuk dan keluar hari ini',
  sdm_rekap_absensi_harian: 'Merekap kehadiran tim dan potensi kasbon menggantung',
  purchasing_cek_rap_material: 'Memeriksa belanja material terhadap anggaran RAP',
  cs_draf_kabar_klien: 'Menyiapkan kabar berkala untuk klien proyek',
  audit_kerapian_bisnis: 'Memeriksa kelengkapan & kerapian data usaha',
  create_field_followup_task: 'Membuat pengingat tindak lanjut lapangan',
  recalc_project_derived_totals: 'Menghitung ulang total biaya & progres proyek',
  mark_portal_token_expired: 'Menonaktifkan tautan portal klien yang sudah kedaluwarsa',
  propose_notification: 'Menyiapkan pengingat atau ringkasan untuk Anda',
};

const AUTONOMY_HUMAN_LABELS: Record<string, string> = {
  L0: 'Lihat saja (tidak mengubah apa pun)',
  L1: 'Selalu minta izin Anda',
  L2: 'Boleh jalan untuk hal kecil & aman',
  L3: 'Jalan otomatis dalam batas harian',
  manual: 'Lihat saja',
  terbimbing: 'Minta izin Anda',
  semi: 'Aman terbatas',
  penuh: 'Otomatis dalam batas',
};

const IMPACT_KIND_HUMAN_LABELS: Record<string, string> = {
  uang_berisiko: 'Uang berisiko / tertahan',
  uang_bocor: 'Potensi kebocoran biaya',
  uang_belum_masuk: 'Uang belum masuk (piutang)',
  uang_keluar_tanpa_pasangan: 'Pengeluaran perlu kelengkapan pihak',
  data_tidak_lengkap: 'Data belum lengkap',
  kendala_sistem: 'Kendala kemampuan sistem',
};

const PLAN_STATUS_HUMAN_LABELS: Record<string, string> = {
  menyusun: 'Sedang menyusun rencana',
  siap: 'Siap ditinjau',
  menunggu_persetujuan: 'Menunggu persetujuan Anda',
  disetujui: 'Disetujui · siap dijalankan',
  berjalan: 'Sedang dijalankan',
  dijeda: 'Dijeda',
  tertunda: 'Tertunda — coba lagi',
  selesai: 'Selesai dijalankan',
  sebagian: 'Sebagian langkah selesai',
  dibatalkan: 'Dibatalkan',
  gagal: 'Terhenti karena kendala',
};

/**
 * Daftar kata/kode mesin yang DILARANG muncul terbuka di teks utama layar pemilik.
 * Boleh muncul HANYA di dalam blok `<details>` "Detail teknis".
 */
export const FORBIDDEN_MACHINE_TOKENS: readonly string[] = [
  'minta_update_progres_lapangan',
  'perlu_data',
  'menunggu_persetujuan',
  'inisiatif_ai',
  'perintah_pemilik',
  'queued',
  'needs_owner',
  'tenggat_terlewat',
  'evidence_refs',
  'A_otomatis_reversible',
  'B_draf_persetujuan',
  'C_tanya_manusia',
  'D_keterbatasan_sistem',
  'planner_agent_',
  'planner_v_',
];

export function humanizeSopOrToolTitle(raw?: string | null, itemHint?: string | null): string {
  const clean = String(raw || '').trim();
  const key = clean.toLowerCase();
  if (SOP_OR_TOOL_HUMAN_TITLES[key]) {
    return itemHint
      ? `${SOP_OR_TOOL_HUMAN_TITLES[key]} — ${itemHint}`
      : SOP_OR_TOOL_HUMAN_TITLES[key];
  }
  return clean ? sanitizeOwnerText(clean, itemHint ? `Pekerjaan — ${itemHint}` : 'Pekerjaan agen') : 'Pekerjaan agen';
}

export function humanizeAutonomyLabel(level?: string | null): string {
  const clean = String(level || '').trim();
  return AUTONOMY_HUMAN_LABELS[clean] ?? 'Minta izin Anda';
}

export function humanizeImpactKind(kind?: string | null): string {
  const clean = String(kind || '').trim().toLowerCase();
  return IMPACT_KIND_HUMAN_LABELS[clean] ?? 'Perlu perhatian usaha';
}

export function humanizePlanStatus(status?: string | null): string {
  const clean = String(status || '').trim().toLowerCase();
  return PLAN_STATUS_HUMAN_LABELS[clean] ?? 'Dalam pantauan';
}

export function normalizeUnifiedStatus(raw?: string | null, opts?: { requiresApproval?: boolean; sourceTable?: WorkItemSourceTable }): UnifiedWorkStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'perlu_anda' || s === 'menunggu_giliran' || s === 'sedang_dikerjakan' || s === 'selesai' || s === 'ditunda_diabaikan') {
    return s;
  }
  if (s === 'pending' || s === 'baru' || s === 'dilihat' || s === 'diusulkan' || s === 'gagal' || s === 'failed' || s === 'blocked' || s === 'needs_owner' || s === 'pending_owner' || s === 'tertunda') {
    return 'perlu_anda';
  }
  if (opts?.requiresApproval && !['disetujui', 'selesai', 'approved', 'executed', 'done', 'ditolak', 'dilewati', 'diurungkan', 'rejected', 'dismissed'].includes(s)) {
    return 'perlu_anda';
  }
  if (s === 'queued' || s === 'antre' || s === 'disetujui' || s === 'pending_review') {
    return 'menunggu_giliran';
  }
  if (s === 'running' || s === 'claimed' || s === 'in_progress' || s === 'berjalan' || s === 'diproses') {
    return 'sedang_dikerjakan';
  }
  if (s === 'done' || s === 'executed' || s === 'completed' || s === 'succeeded' || s === 'approved' || s === 'selesai') {
    return 'selesai';
  }
  return 'ditunda_diabaikan';
}

export function sanitizeOwnerText(raw?: string | null, fallback = ''): string {
  let text = String(raw || '').trim();
  if (!text) return fallback;

  // Hilangkan prefiks teknis seperti "DRAF ", "SOP ", "Kelas A/B/C/D" & kode snake_case di dalam kalimat
  text = text
    .replace(/^(?:DRAF|DRAFT)\s+/i, '')
    .replace(/\bminta_update_progres_lapangan\b/gi, 'Meminta kabar progres lapangan')
    .replace(/\bperlu_data\b/gi, 'belum ada data yang bisa diukur')
    .replace(/\bmenunggu_persetujuan\b/gi, 'menunggu persetujuan Anda')
    .replace(/\btenggat_terlewat\b/gi, 'tenggat terlewat')
    .replace(/\bevidence_refs\b/gi, 'bukti data')
    .replace(/\bberstatus\s+open\b/gi, 'siap diproses')
    .replace(/\bstatus\s+open\b/gi, 'siap diproses')
    .replace(/\bkonfirmasi\s+Manager\/Owner\b/gi, 'konfirmasi Anda')
    .replace(/\btelah\s+ditinjau\b/gi, 'sudah ditinjau')
    .replace(/\bstatus\s*:\s*draft\b/gi, 'menunggu persetujuan Anda')
    .replace(/\bCore\s+(?:manager|project|finance|hr|purchasing|cs)\b/gi, '')
    .replace(/\bqueued\b/gi, 'menunggu giliran')
    .replace(/\bexecuted\b/gi, 'selesai dijalankan')
    .replace(/\bplanner_agent_[a-z_]+\b/gi, 'catatan sistem')
    .replace(/\bplanner_v_[a-z_]+\b/gi, 'ringkasan sistem')
    .replace(/\b([a-z]{2,}(?:_[a-z0-9]+)+)\b/g, (m) => m.replace(/_/g, ' '))
    .replace(/\((?:Kelas\s+[A-D]|L[0-3])\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (text.length > 0 && /^[a-z]/.test(text)) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }

  // Jika sisa teks ternyata hanya snake_case panjang (kode mesin), ubah jadi kata berjarak
  if (/^[a-z]+(?:_[a-z0-9]+){1,}$/.test(text)) {
    const mapped = SOP_OR_TOOL_HUMAN_TITLES[text.toLowerCase()];
    if (mapped) return mapped;
    text = text.replace(/_/g, ' ');
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }

  return text || fallback;
}

export function formatWorkRatioBadge(done: number, total: number, engineActive: boolean): string {
  if (!engineActive) return 'Belum aktif';
  if (total <= 0) return 'Siaga';
  return `${done}/${total}`;
}
