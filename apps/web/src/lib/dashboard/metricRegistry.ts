/**
 * Metric Registry: satu sumber kebenaran definisi, rumus awam, sumber tabel, dan periode
 * untuk setiap angka yang ditampilkan di Beranda Froyek.
 */
export type MetricFormatKind = 'idr' | 'idr_exact' | 'count_of_total' | 'count' | 'percent' | 'score_100';

export type MetricId =
  | 'cash_net_30d'
  | 'cash_inflow_30d'
  | 'cash_outflow_30d'
  | 'cash_inflow_all'
  | 'cash_outflow_all'
  | 'projects_active'
  | 'projects_active_avg_progress'
  | 'receivables_overdue_total'
  | 'receivables_overdue_count'
  | 'attendance_today'
  | 'pending_approvals'
  | 'business_tidiness_score'
  | 'business_tidiness_impact_rp'
  | 'project_data_completeness'
  | 'agent_gm_metric'
  | 'agent_proyek_metric'
  | 'agent_keuangan_metric'
  | 'agent_estimator_metric'
  | 'agent_hrd_metric'
  | 'agent_cs_metric';

export interface MetricDefinition {
  id: MetricId;
  plainLabel: string;
  formulaPlain: string;
  source: string;
  periodLabel: string;
  format: MetricFormatKind;
  emptyLabel: string;
  sanityParentId?: MetricId;
}

export const METRIC_REGISTRY: Record<MetricId, MetricDefinition> = {
  cash_net_30d: {
    id: 'cash_net_30d',
    plainLabel: 'Uang bersih (30 hari)',
    formulaPlain: 'Total uang masuk proyek dikurangi belanja proyek dan biaya kantor dalam 30 hari terakhir.',
    source: 'Catatan uang masuk proyek, belanja proyek, & biaya kantor (opex)',
    periodLabel: '30 hari terakhir',
    format: 'idr',
    emptyLabel: 'Belum ada transaksi 30 hari terakhir',
  },
  cash_inflow_30d: {
    id: 'cash_inflow_30d',
    plainLabel: 'Uang masuk (30 hari)',
    formulaPlain: 'Jumlah seluruh pembayaran atau termin yang diterima dalam 30 hari terakhir.',
    source: 'Catatan penerimaan proyek',
    periodLabel: '30 hari terakhir',
    format: 'idr',
    emptyLabel: 'Rp 0',
  },
  cash_outflow_30d: {
    id: 'cash_outflow_30d',
    plainLabel: 'Uang keluar (30 hari)',
    formulaPlain: 'Jumlah belanja material/upah proyek ditambah biaya operasional kantor dalam 30 hari terakhir.',
    source: 'Catatan belanja proyek & biaya operasional kantor',
    periodLabel: '30 hari terakhir',
    format: 'idr',
    emptyLabel: 'Rp 0',
  },
  cash_inflow_all: {
    id: 'cash_inflow_all',
    plainLabel: 'Total uang masuk (sejak awal)',
    formulaPlain: 'Akumulasi seluruh pembayaran klien yang tercatat sejak proyek pertama.',
    source: 'Catatan penerimaan proyek',
    periodLabel: 'Sejak awal pemakaian',
    format: 'idr',
    emptyLabel: 'Rp 0',
  },
  cash_outflow_all: {
    id: 'cash_outflow_all',
    plainLabel: 'Total uang keluar (sejak awal)',
    formulaPlain: 'Akumulasi seluruh belanja proyek dan biaya operasional kantor sejak awal.',
    source: 'Catatan belanja proyek & biaya operasional kantor',
    periodLabel: 'Sejak awal pemakaian',
    format: 'idr',
    emptyLabel: 'Rp 0',
  },
  projects_active: {
    id: 'projects_active',
    plainLabel: 'Proyek berjalan',
    formulaPlain: 'Jumlah proyek yang berstatus sedang dikerjakan dibandingkan total proyek (tidak termasuk arsip).',
    source: 'Daftar proyek aktif & selesai',
    periodLabel: 'Saat ini',
    format: 'count_of_total',
    emptyLabel: 'Belum ada proyek',
  },
  projects_active_avg_progress: {
    id: 'projects_active_avg_progress',
    plainLabel: 'Rata-rata kemajuan proyek berjalan',
    formulaPlain: 'Rata-rata persentase kemajuan fisik khusus proyek yang sedang berjalan (tidak mencampur proyek yang sudah selesai).',
    source: 'Daftar proyek berstatus berjalan',
    periodLabel: 'Proyek berjalan saat ini',
    format: 'percent',
    emptyLabel: 'Belum ada proyek berjalan',
  },
  receivables_overdue_total: {
    id: 'receivables_overdue_total',
    plainLabel: 'Tagihan belum dibayar',
    formulaPlain: 'Total sisa tagihan yang belum lunas (nominal tagihan dikurangi pembayaran yang sudah masuk).',
    source: 'Daftar catatan piutang / tagihan',
    periodLabel: 'Hingga hari ini',
    format: 'idr',
    emptyLabel: 'Semua tagihan lunas',
  },
  receivables_overdue_count: {
    id: 'receivables_overdue_count',
    plainLabel: 'Jumlah catatan belum dibayar',
    formulaPlain: 'Banyaknya baris tagihan yang statusnya belum lunas.',
    source: 'Daftar catatan piutang / tagihan',
    periodLabel: 'Hingga hari ini',
    format: 'count',
    emptyLabel: '0 catatan',
  },
  attendance_today: {
    id: 'attendance_today',
    plainLabel: 'Kehadiran tim',
    formulaPlain: 'Jumlah karyawan yang melakukan absen masuk hari ini dibandingkan total anggota tim aktif.',
    source: 'Catatan absensi harian & daftar anggota',
    periodLabel: 'Hari ini',
    format: 'count_of_total',
    emptyLabel: 'Belum ada data',
  },
  pending_approvals: {
    id: 'pending_approvals',
    plainLabel: 'Perlu izin Anda',
    formulaPlain: 'Jumlah usulan tugas, kasbon, atau pengingat yang menunggu persetujuan Anda.',
    source: 'Antrean keputusan pemilik & pengajuan kasbon',
    periodLabel: 'Saat ini',
    format: 'count',
    emptyLabel: '0 (semua beres)',
  },
  business_tidiness_score: {
    id: 'business_tidiness_score',
    plainLabel: 'Skor kerapian data usaha',
    formulaPlain: 'Nilai 0–100 dari kelengkapan catatan proyek, keuangan, dan tim (bidang yang belum punya data tidak mengurangi nilai).',
    source: 'Pemeriksa kerapian data otomatis',
    periodLabel: 'Saat ini',
    format: 'score_100',
    emptyLabel: 'Belum ada data',
  },
  business_tidiness_impact_rp: {
    id: 'business_tidiness_impact_rp',
    plainLabel: 'Nilai catatan perlu dicek',
    formulaPlain: 'Penjumlahan nilai unik per catatan bermasalah (tagihan jatuh tempo, proyek terlambat, selisih saldo/anggaran) tanpa menghitung ganda catatan yang sama.',
    source: 'Pemeriksa kerapian data otomatis (terdeduplikasi per entitas)',
    periodLabel: 'Saat ini',
    format: 'idr_exact',
    emptyLabel: 'Rp 0',
    sanityParentId: 'cash_inflow_all',
  },
  project_data_completeness: {
    id: 'project_data_completeness',
    plainLabel: 'Kelengkapan data proyek',
    formulaPlain: 'Berapa dari 4 catatan dasar proyek yang sudah terisi: rencana biaya, catatan belanja, laporan harian, dan absensi.',
    source: 'Data proyek, belanja, laporan harian, & absensi',
    periodLabel: 'Per proyek saat ini',
    format: 'percent',
    emptyLabel: '0% (0 dari 4 terisi)',
  },
  agent_gm_metric: {
    id: 'agent_gm_metric',
    plainLabel: 'Ringkasan koordinator',
    formulaPlain: 'Jumlah tugas selesai dibandingkan total tugas tim saat ini.',
    source: 'Daftar tugas & antrean izin',
    periodLabel: 'Saat ini',
    format: 'count_of_total',
    emptyLabel: 'Belum ada tugas',
  },
  agent_proyek_metric: {
    id: 'agent_proyek_metric',
    plainLabel: 'Proyek sesuai jadwal',
    formulaPlain: 'Rata-rata kemajuan proyek yang sedang berjalan saat ini.',
    source: 'Catatan kemajuan proyek berjalan',
    periodLabel: 'Saat ini',
    format: 'percent',
    emptyLabel: 'Belum ada proyek berjalan',
  },
  agent_keuangan_metric: {
    id: 'agent_keuangan_metric',
    plainLabel: 'Perbandingan kas masuk vs keluar',
    formulaPlain: 'Porsi uang masuk dibandingkan seluruh uang bergerak (masuk + keluar).',
    source: 'Catatan uang masuk & keluar proyek',
    periodLabel: 'Periode data tercatat',
    format: 'percent',
    emptyLabel: 'Belum ada transaksi',
  },
  agent_estimator_metric: {
    id: 'agent_estimator_metric',
    plainLabel: 'Penawaran jadi proyek',
    formulaPlain: 'Jumlah penawaran harga yang sudah disetujui menjadi proyek dibandingkan total penawaran.',
    source: 'Daftar penawaran harga',
    periodLabel: 'Saat ini',
    format: 'count_of_total',
    emptyLabel: 'Belum ada penawaran',
  },
  agent_hrd_metric: {
    id: 'agent_hrd_metric',
    plainLabel: 'Kehadiran tim',
    formulaPlain: 'Jumlah anggota tim yang absen hari ini dari total anggota aktif.',
    source: 'Catatan absensi hari ini',
    periodLabel: 'Hari ini',
    format: 'count_of_total',
    emptyLabel: 'Belum ada data',
  },
  agent_cs_metric: {
    id: 'agent_cs_metric',
    plainLabel: 'Tindak lanjut klien',
    formulaPlain: 'Jumlah penawaran aktif & permintaan klien yang sudah ditindaklanjuti.',
    source: 'Penawaran aktif & tiket layanan klien',
    periodLabel: 'Saat ini',
    format: 'count',
    emptyLabel: 'Belum ada data',
  },
};

export function getMetricDefinition(id: MetricId): MetricDefinition {
  return METRIC_REGISTRY[id];
}

export const HOMEPAGE_REQUIRED_METRIC_IDS: MetricId[] = [
  'cash_net_30d',
  'projects_active',
  'receivables_overdue_total',
  'attendance_today',
];
