// ===================== KAS =====================
export interface KasAkun {
  id: string;
  nama_akun: string;
  jenis: 'bisnis' | 'project';
  project_id?: string;
  saldo: number;
  mata_uang: string;
  is_active: boolean;
  created_at: string;
}

export interface KasTransaksi {
  id: string;
  kas_id: string;
  jenis: 'masuk' | 'keluar' | 'transfer';
  jumlah: number;
  kategori: string;
  deskripsi: string;
  tanggal: string;
  referensi_id?: string;
  referensi_tipe?: string;
}

// ===================== PIUTANG =====================
export interface Piutang {
  id: string;
  party_id?: string;
  nama_peminjam: string;
  jenis: 'orang' | 'instansi' | 'project';
  project_id?: string;
  pokok?: number;
  dibayar?: number;
  jumlah: number;
  tanggal_pinjam: string;
  tanggal_jatuh_tempo: string;
  status: 'belum_lunas' | 'lunas';
  catatan: string;
}

// ===================== STOK =====================
export interface StokBahan {
  id: string;
  nama_bahan: string;
  satuan: string;
  jumlah: number;
  harga_satuan: number;
  total_nilai: number;
  tanggal_update: string;
  stok_minimum: number;
  catatan: string;
}

// ===================== PROPERTI =====================
export interface Properti {
  id: string;
  nama_aset: string;
  kategori: string;
  nilai_beli: number;
  nilai_sekarang: number;
  tanggal_beli: string;
  umur_pakai_bulan: number;
  penyusutan_per_bulan: number;
  kondisi: 'Baik' | 'Perlu Servis' | 'Rusak';
  foto?: string;
  catatan: string;
}

// ===================== PRA BAYAR =====================
export interface PraBayar {
  id: string;
  nama_item: string;
  total_bayar: number;
  tanggal_mulai: string;
  tanggal_selesai: string;
  total_hari: number;
  nilai_per_hari: number;
  catatan: string;
}

// ===================== HUTANG =====================
export interface HutangDagang {
  id: string;
  party_id?: string;
  project_id?: string;
  nama_kreditur: string;
  pokok?: number;
  dibayar?: number;
  jumlah: number;
  tanggal_hutang: string;
  jatuh_tempo: string;
  status: 'belum_lunas' | 'lunas';
  catatan: string;
}

export interface HutangPajak {
  id: string;
  party_id?: string;
  jenis_pajak: string;
  periode: string;
  pokok?: number;
  dibayar?: number;
  jumlah: number;
  status: 'belum_bayar' | 'sudah_bayar';
  tanggal_setor?: string;
}

export interface HutangLainnya {
  id: string;
  party_id?: string;
  nama_pemberi_pinjaman: string;
  jumlah: number;
  dibayar?: number;
  bunga: number;
  cicilan_per_bulan: number;
  sisa_hutang: number;
  tanggal_pinjam: string;
  jatuh_tempo: string;
  status: 'aktif' | 'lunas';
}

// ===================== MODAL =====================
export interface Investor {
  id: string;
  nama_investor: string;
  jenis_investasi: 'per_project' | 'per_tahun' | 'bagi_hasil' | 'return_tetap';
  jumlah_investasi: number;
  persentase_bagi_hasil: number;
  return_tetap?: number;
  tanggal_masuk: string;
  status_aktif: boolean;
  catatan: string;
}

export interface LabaDitahan {
  id: string;
  periode: string;
  jumlah: number;
  keterangan: string;
  tanggal: string;
}

// ===================== OPERASIONAL =====================
export interface PosBiaya {
  id: string;
  nama: string;
  icon: string;
  anggaran: number;
  realisasi: number;
  bulan: string; // format: "2024-11"
  pembayaran: PembayaranBiaya[];
}

export interface PembayaranBiaya {
  id: string;
  pos_id: string;
  tanggal: string;
  jumlah: number;
  kas_id: string;
  catatan: string;
}

// ===================== PROJECT =====================
export interface Project {
  id: string;
  nama: string;
  klien: string;
  nilai_kontrak: number;
  hpp_estimasi: number;
  hpp_realisasi: number;
  tanggal_mulai: string;
  tanggal_selesai?: string;
  status: 'berjalan' | 'selesai' | 'hold';
  kas_id: string;
  investor_ids: string[];
  /** Progres fisik proyek (0–100), dari modul Proyek. */
  progress?: number;
  catatan: string;
}

// ===================== LAPORAN =====================
export interface LaporanFilter {
  periode_mulai: string;
  periode_selesai: string;
  project_id?: string;
  jenis: 'semua' | 'project' | 'operasional';
}

// ===================== NOTIFIKASI =====================
export interface Notifikasi {
  id: string;
  tipe: 'urgent' | 'warning' | 'info';
  pesan: string;
  tanggal: string;
  dibaca: boolean;
}

// ===================== DIVIDEN =====================
export interface Dividen {
  id: string;
  investor_id: string;
  project_id?: string;
  periode?: string;
  jumlah_estimasi: number;
  jumlah_realisasi: number;
  status: 'menunggu' | 'dibayar';
  tanggal_bayar?: string;
}

// ===================== MANAGEMENT TRANSAKSI =====================
export interface Transaction {
  id: string;
  tanggal: string;
  keterangan: string;
  kategori_id: string;
  akun_kas_id: string;
  project_id?: string;
  pihak_id?: string;
  jumlah_masuk: number;
  jumlah_keluar: number;
  saldo_running?: number;
  jenis: 'masuk' | 'keluar' | 'transfer' | 'piutang' | 'hutang' | 'jurnal';
  no_referensi?: string;
  metode_bayar?: string;
  jenis_pajak?: string;
  nilai_pajak?: number;
  status: 'aktif' | 'pending' | 'batal';
  catatan?: string;
  lampiran?: string[];
  created_by?: string;
  updated_at?: string;
  /** ID jurnal buku besar asal (mode database). */
  journal_id?: string;
  /** reference_type jurnal F1 (manual, transfer, project_income, …). */
  reference_type?: string | null;
  /** true bila baris boleh dibatalkan via jurnal balik dari modul ini. */
  reversible?: boolean;
  /** ID akun RAP (opsional) untuk biaya proyek. */
  rap_item_id?: string;
}

export interface TransactionCategory {
  id: string;
  nama: string;
  jenis: 'masuk' | 'keluar' | 'keduanya';
  warna: string;
  icon?: string;
}
