import type {
  KasAkun, KasTransaksi, Piutang, StokBahan, Properti, PraBayar,
  HutangDagang, HutangPajak, HutangLainnya, Investor, LabaDitahan,
  PosBiaya, Project, Notifikasi, Dividen, Transaction, TransactionCategory
} from '../types';

// =====================================================================
// DATA DEMO BIZFINANCE — satu set jurnal yang saling terikat (double-entry)
// Periode berjalan: Jul–Des 2026 (data per 20 Des 2026).
//
// Rekonsiliasi neraca per 20 Des 2026 (dalam rupiah):
//   ASET
//     Kas                       29.330.000  (kas-1 22.830.000; kas-2 2.000.000; kas-3 500.000;
//                                            kas-p1 1.000.000; kas-p2 2.000.000; kas-p3 1.000.000)
//     Piutang                   28.250.000  (usaha 23.250.000 + pinjaman karyawan 5.000.000)
//     Stok                      12.810.000  (10.000.000 pembelian kredit + 2.810.000 tunai)
//     Properti (net)            72.350.000  (penyusutan s.d. 30 Nov 2026)
//     Prabayar                  sisa asuransi (2.400.000 × hari tersisa / 365)
//   KEWAJIBAN
//     Hutang dagang             16.000.000  (6.000.000 material proyek + 10.000.000 stok)
//     Hutang pajak                 472.500  (PPh Final UMKM 0,5% × omzet 94.500.000)
//     Hutang bank               18.000.000  (sisa 12 × cicilan 1.500.000 s.d. Des 2027)
//     Pinjaman Pak Darmawan     12.000.000
//   EKUITAS
//     Modal investor            60.000.000
//     Laba ditahan s.d. 2025    30.000.000
//     Laba Jul–Des 2026         10.967.500 + prabayar  (setelah pajak, sebelum dividen)
//     Dividen dibayar           (4.700.000)
//
// Laba rugi Jul–Des 2026:
//   Omzet diakui (akrual, HPP realisasi / HPP estimasi × nilai kontrak)  94.500.000
//   HPP (54.500.000 kas + 6.000.000 kredit supplier)                     (60.500.000)
//   Laba kotor                                                            34.000.000
//   Opex (5 pos × 2.100.000 × 6 bulan)                                    (12.600.000)
//   Penyusutan aset tetap (1.260.000 × 6)                                  (7.560.000)
//   Amortisasi asuransi prabayar (2.400.000 − prabayar tersisa)
//   PPh Final UMKM 0,5% × 94.500.000                                         (472.500)
//   → laba bersih 10.967.500 + prabayar tersisa; dividen 4.700.000 dibayar.
// =====================================================================

export const DEMO_AS_OF_DATE = '2026-12-20';

const BULAN_DEMO = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'] as const;
const NAMA_BULAN: Record<string, string> = {
  '2026-07': 'Jul', '2026-08': 'Agu', '2026-09': 'Sep', '2026-10': 'Okt', '2026-11': 'Nov', '2026-12': 'Des',
};

// ===================== KAS =====================
export const kasAkunData: KasAkun[] = [
  { id: 'kas-1', nama_akun: 'Bank BCA (Operasional)', jenis: 'bisnis', saldo: 22830000, mata_uang: 'IDR', is_active: true, created_at: '2024-01-01' },
  { id: 'kas-2', nama_akun: 'Kas Operasional Kantor', jenis: 'bisnis', saldo: 2000000, mata_uang: 'IDR', is_active: true, created_at: '2024-01-01' },
  { id: 'kas-3', nama_akun: 'Kas Kecil Lapangan', jenis: 'bisnis', saldo: 500000, mata_uang: 'IDR', is_active: true, created_at: '2024-01-01' },
  { id: 'kas-p1', nama_akun: 'Kas Proyek Renovasi Rumah A', jenis: 'project', project_id: 'proj-1', saldo: 1000000, mata_uang: 'IDR', is_active: true, created_at: '2026-08-01' },
  { id: 'kas-p2', nama_akun: 'Kas Proyek Kantor B', jenis: 'project', project_id: 'proj-2', saldo: 2000000, mata_uang: 'IDR', is_active: true, created_at: '2026-09-01' },
  { id: 'kas-p3', nama_akun: 'Kas Proyek Villa C', jenis: 'project', project_id: 'proj-3', saldo: 1000000, mata_uang: 'IDR', is_active: true, created_at: '2026-10-15' },
];

const POS_BIAYA_TEMPLATE = [
  { kode: 'gaji', nama: 'Gaji Karyawan', icon: '👥', anggaran: 1200000, jumlah: 1200000, kas_id: 'kas-1', hari: 5, kategori: 'Gaji', label: 'Gaji karyawan' },
  { kode: 'sewa', nama: 'Sewa Kantor', icon: '🏠', anggaran: 500000, jumlah: 500000, kas_id: 'kas-2', hari: 1, kategori: 'Sewa', label: 'Sewa kantor' },
  { kode: 'listrik', nama: 'Listrik & Air', icon: '⚡', anggaran: 150000, jumlah: 150000, kas_id: 'kas-1', hari: 10, kategori: 'Utilitas', label: 'Listrik & air' },
  { kode: 'internet', nama: 'Internet & Komunikasi', icon: '🌐', anggaran: 100000, jumlah: 100000, kas_id: 'kas-2', hari: 10, kategori: 'Utilitas', label: 'Internet & komunikasi' },
  { kode: 'transport', nama: 'Transportasi & BBM', icon: '🚗', anggaran: 200000, jumlah: 150000, kas_id: 'kas-3', hari: 8, kategori: 'Operasional', label: 'Bensin & tol' },
];

const trxOpex: KasTransaksi[] = BULAN_DEMO.flatMap(b =>
  POS_BIAYA_TEMPLATE.map(p => ({
    id: `t-opex-${p.kode}-${b}`,
    kas_id: p.kas_id,
    jenis: 'keluar' as const,
    jumlah: p.jumlah,
    kategori: p.kategori,
    deskripsi: `${p.label} ${NAMA_BULAN[b]} 2026`,
    tanggal: `${b}-${String(p.hari).padStart(2, '0')}`,
  })),
);

const trxCicilan: KasTransaksi[] = BULAN_DEMO.map(b => ({
  id: `t-cicilan-${b}`,
  kas_id: 'kas-1',
  jenis: 'keluar' as const,
  jumlah: 1500000,
  kategori: 'Cicilan Pinjaman',
  deskripsi: `Angsuran Bank BRI ${NAMA_BULAN[b]} 2026`,
  tanggal: `${b}-10`,
}));

const trxNonRutin: KasTransaksi[] = [
  // ── Pagar Rumah D (proj-4, selesai Jul 2026, lewat kas bisnis) ──
  { id: 't-001', kas_id: 'kas-1', jenis: 'keluar', jumlah: 2400000, kategori: 'Asuransi', deskripsi: 'Premi Asuransi All Risk 12 bulan (Jul 2026–Jun 2027)', tanggal: '2026-07-01' },
  { id: 't-002', kas_id: 'kas-1', jenis: 'masuk', jumlah: 11250000, kategori: 'Pendapatan Project', deskripsi: 'Pembayaran Pagar Rumah D (progres 93,75%)', tanggal: '2026-07-05', referensi_id: 'proj-4' },
  { id: 't-003', kas_id: 'kas-1', jenis: 'keluar', jumlah: 4500000, kategori: 'Material', deskripsi: 'Material Pagar Rumah D', tanggal: '2026-07-08', referensi_id: 'proj-4' },
  { id: 't-004', kas_id: 'kas-1', jenis: 'keluar', jumlah: 3000000, kategori: 'Tenaga Kerja', deskripsi: 'Upah tukang Pagar Rumah D', tanggal: '2026-07-20', referensi_id: 'proj-4' },
  // ── Pinjaman & pendanaan ──
  { id: 't-005', kas_id: 'kas-1', jenis: 'masuk', jumlah: 12000000, kategori: 'Pinjaman Masuk', deskripsi: 'Pinjaman Pak Darmawan (jatuh tempo Ags 2027)', tanggal: '2026-08-05' },
  { id: 't-006', kas_id: 'kas-1', jenis: 'keluar', jumlah: 5000000, kategori: 'Piutang Karyawan', deskripsi: 'Pinjaman karyawan (Budi Santoso, jatuh tempo 31 Des 2026)', tanggal: '2026-11-10' },
  // ── Proyek 1: Renovasi Rumah A (kas-p1) — kontrak 45 jt, HPP 26 jt, omzet diakui 39 jt ──
  { id: 't-101', kas_id: 'kas-p1', jenis: 'masuk', jumlah: 15000000, kategori: 'Pendapatan Project', deskripsi: 'Termin 1 Renovasi Rumah A', tanggal: '2026-08-03' },
  { id: 't-102', kas_id: 'kas-p1', jenis: 'keluar', jumlah: 6000000, kategori: 'Material', deskripsi: 'Material Renovasi Rumah A (Agu)', tanggal: '2026-08-05' },
  { id: 't-103', kas_id: 'kas-p1', jenis: 'keluar', jumlah: 3000000, kategori: 'Tenaga Kerja', deskripsi: 'Upah tukang Renovasi Rumah A (Agu)', tanggal: '2026-08-20' },
  { id: 't-104', kas_id: 'kas-p1', jenis: 'keluar', jumlah: 2000000, kategori: 'Transfer Antar Kas', deskripsi: 'Transfer surplus proyek ke Kas Bisnis', tanggal: '2026-08-25' },
  { id: 't-105', kas_id: 'kas-p1', jenis: 'keluar', jumlah: 4000000, kategori: 'Material', deskripsi: 'Material Renovasi Rumah A (Sep)', tanggal: '2026-09-05' },
  { id: 't-106', kas_id: 'kas-p1', jenis: 'keluar', jumlah: 2000000, kategori: 'Tenaga Kerja', deskripsi: 'Upah tukang Renovasi Rumah A (Sep)', tanggal: '2026-09-20' },
  { id: 't-107', kas_id: 'kas-p1', jenis: 'masuk', jumlah: 15000000, kategori: 'Pendapatan Project', deskripsi: 'Termin 2 Renovasi Rumah A', tanggal: '2026-10-04' },
  { id: 't-108', kas_id: 'kas-p1', jenis: 'keluar', jumlah: 3000000, kategori: 'Material', deskripsi: 'Material Renovasi Rumah A (Okt)', tanggal: '2026-10-06' },
  { id: 't-109', kas_id: 'kas-p1', jenis: 'keluar', jumlah: 2000000, kategori: 'Tenaga Kerja', deskripsi: 'Upah tukang Renovasi Rumah A (Okt)', tanggal: '2026-10-20' },
  { id: 't-110', kas_id: 'kas-p1', jenis: 'keluar', jumlah: 3000000, kategori: 'Tenaga Kerja', deskripsi: 'Upah tukang Renovasi Rumah A (Nov)', tanggal: '2026-11-20' },
  { id: 't-111', kas_id: 'kas-p1', jenis: 'keluar', jumlah: 1000000, kategori: 'Transfer Antar Kas', deskripsi: 'Transfer surplus proyek ke Kas Bisnis', tanggal: '2026-11-25' },
  { id: 't-112', kas_id: 'kas-p1', jenis: 'keluar', jumlah: 3000000, kategori: 'Material', deskripsi: 'Material Renovasi Rumah A (Des)', tanggal: '2026-12-05' },
  // ── Proyek 2: Kantor B (kas-p2) — kontrak 25 jt, HPP 12 jt (9 kas + 3 kredit), omzet diakui 18,75 jt ──
  { id: 't-201', kas_id: 'kas-p2', jenis: 'masuk', jumlah: 10000000, kategori: 'Pendapatan Project', deskripsi: 'Termin 1 Kantor B', tanggal: '2026-09-06' },
  { id: 't-202', kas_id: 'kas-p2', jenis: 'keluar', jumlah: 5000000, kategori: 'Material', deskripsi: 'Material Kantor B (Sep)', tanggal: '2026-09-08' },
  { id: 't-203', kas_id: 'kas-p2', jenis: 'keluar', jumlah: 2000000, kategori: 'Transfer Antar Kas', deskripsi: 'Transfer surplus proyek ke Kas Bisnis', tanggal: '2026-09-25' },
  { id: 't-204', kas_id: 'kas-p2', jenis: 'masuk', jumlah: 5000000, kategori: 'Pendapatan Project', deskripsi: 'Termin 2 Kantor B', tanggal: '2026-11-04' },
  { id: 't-205', kas_id: 'kas-p2', jenis: 'keluar', jumlah: 4000000, kategori: 'Tenaga Kerja', deskripsi: 'Upah tukang Kantor B (Nov)', tanggal: '2026-11-18' },
  { id: 't-206', kas_id: 'kas-p2', jenis: 'keluar', jumlah: 2000000, kategori: 'Transfer Antar Kas', deskripsi: 'Transfer surplus proyek ke Kas Bisnis', tanggal: '2026-11-25' },
  // ── Proyek 3: Villa C (kas-p3) — kontrak 85 jt, HPP 15 jt (12 kas + 3 kredit), omzet diakui 25,5 jt ──
  { id: 't-301', kas_id: 'kas-p3', jenis: 'masuk', jumlah: 10000000, kategori: 'Pendapatan Project', deskripsi: 'Termin 1 Villa C', tanggal: '2026-10-20' },
  { id: 't-302', kas_id: 'kas-p3', jenis: 'keluar', jumlah: 6000000, kategori: 'Material', deskripsi: 'Material Villa C (Okt)', tanggal: '2026-10-25' },
  { id: 't-303', kas_id: 'kas-p3', jenis: 'keluar', jumlah: 5000000, kategori: 'Tenaga Kerja', deskripsi: 'Upah tukang Villa C (Nov)', tanggal: '2026-11-12' },
  { id: 't-304', kas_id: 'kas-p3', jenis: 'masuk', jumlah: 5000000, kategori: 'Pendapatan Project', deskripsi: 'Termin 2 Villa C', tanggal: '2026-12-05' },
  { id: 't-305', kas_id: 'kas-p3', jenis: 'keluar', jumlah: 1000000, kategori: 'Material', deskripsi: 'Material Villa C (Des)', tanggal: '2026-12-08' },
  { id: 't-306', kas_id: 'kas-p3', jenis: 'keluar', jumlah: 2000000, kategori: 'Transfer Antar Kas', deskripsi: 'Transfer surplus proyek ke Kas Bisnis', tanggal: '2026-12-15' },
  // ── Penerimaan transfer surplus proyek di kas bisnis ──
  { id: 't-401', kas_id: 'kas-1', jenis: 'masuk', jumlah: 2000000, kategori: 'Transfer Antar Kas', deskripsi: 'Transfer dari Kas Proyek Renovasi Rumah A', tanggal: '2026-08-25' },
  { id: 't-402', kas_id: 'kas-1', jenis: 'masuk', jumlah: 2000000, kategori: 'Transfer Antar Kas', deskripsi: 'Transfer dari Kas Proyek Kantor B', tanggal: '2026-09-25' },
  { id: 't-403', kas_id: 'kas-1', jenis: 'masuk', jumlah: 1000000, kategori: 'Transfer Antar Kas', deskripsi: 'Transfer dari Kas Proyek Renovasi Rumah A', tanggal: '2026-11-25' },
  { id: 't-404', kas_id: 'kas-1', jenis: 'masuk', jumlah: 2000000, kategori: 'Transfer Antar Kas', deskripsi: 'Transfer dari Kas Proyek Kantor B', tanggal: '2026-11-25' },
  { id: 't-405', kas_id: 'kas-1', jenis: 'masuk', jumlah: 2000000, kategori: 'Transfer Antar Kas', deskripsi: 'Transfer dari Kas Proyek Villa C', tanggal: '2026-12-15' },
  // ── Dividen & pembelian stok tunai ──
  { id: 't-501', kas_id: 'kas-1', jenis: 'keluar', jumlah: 3200000, kategori: 'Dividen Investor', deskripsi: 'Dividen Pak Budi Santoso — Pagar Rumah D', tanggal: '2026-11-15' },
  { id: 't-502', kas_id: 'kas-1', jenis: 'keluar', jumlah: 1500000, kategori: 'Dividen Investor', deskripsi: 'Return tetap CV. Prima Investindo (Des 2026)', tanggal: '2026-12-01' },
  { id: 't-503', kas_id: 'kas-1', jenis: 'keluar', jumlah: 2810000, kategori: 'Pembelian Stok', deskripsi: 'Pembelian stok material tunai (Des)', tanggal: '2026-12-05' },
];

export const kasTransaksiData: KasTransaksi[] = [...trxOpex, ...trxCicilan, ...trxNonRutin]
  .sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.id.localeCompare(b.id));

// ===================== PIUTANG =====================
export const piutangData: Piutang[] = [
  { id: 'p-1', nama_peminjam: 'Pak Ahmad Yani', jenis: 'orang', project_id: 'proj-1', jumlah: 9000000, tanggal_pinjam: '2026-12-01', tanggal_jatuh_tempo: '2027-01-15', status: 'belum_lunas', catatan: 'Termin 3 Renovasi Rumah A (omzet diakui 39 jt − kas diterima 30 jt)' },
  { id: 'p-2', nama_peminjam: 'PT. Maju Sejahtera', jenis: 'instansi', project_id: 'proj-2', jumlah: 3750000, tanggal_pinjam: '2026-12-01', tanggal_jatuh_tempo: '2027-01-10', status: 'belum_lunas', catatan: 'Termin 3 Kantor B (omzet diakui 18,75 jt − kas diterima 15 jt)' },
  { id: 'p-3', nama_peminjam: 'Ibu Linda Wijaya', jenis: 'orang', project_id: 'proj-3', jumlah: 10500000, tanggal_pinjam: '2026-12-05', tanggal_jatuh_tempo: '2027-01-20', status: 'belum_lunas', catatan: 'Termin 3 Villa C (omzet diakui 25,5 jt − kas diterima 15 jt)' },
  { id: 'p-4', nama_peminjam: 'Budi Santoso', jenis: 'orang', jumlah: 5000000, tanggal_pinjam: '2026-11-10', tanggal_jatuh_tempo: '2026-12-31', status: 'belum_lunas', catatan: 'Pinjaman karyawan (piutang lain-lain)' },
  { id: 'p-5', nama_peminjam: 'CV. Karya Mandiri', jenis: 'instansi', jumlah: 10000000, tanggal_pinjam: '2026-08-01', tanggal_jatuh_tempo: '2026-09-30', status: 'lunas', catatan: 'Sudah lunas 30 Sep 2026' },
];

// ===================== STOK =====================
// Total 12.810.000 = pembelian kredit 10.000.000 + pembelian tunai 2.810.000 (Des 2026).
export const stokData: StokBahan[] = [
  { id: 's-1', nama_bahan: 'Cat Tembok Putih', satuan: 'Kaleng', jumlah: 25, harga_satuan: 85000, total_nilai: 2125000, tanggal_update: '2026-12-05', stok_minimum: 10, catatan: 'Merek Dulux' },
  { id: 's-2', nama_bahan: 'Semen Portland', satuan: 'Sak', jumlah: 50, harga_satuan: 65000, total_nilai: 3250000, tanggal_update: '2026-12-05', stok_minimum: 20, catatan: 'Semen Tiga Roda' },
  { id: 's-3', nama_bahan: 'Besi Beton 10mm', satuan: 'Batang', jumlah: 8, harga_satuan: 95000, total_nilai: 760000, tanggal_update: '2026-12-05', stok_minimum: 15, catatan: 'Stok di bawah minimum' },
  { id: 's-4', nama_bahan: 'Pasir Beton', satuan: 'Truk', jumlah: 3, harga_satuan: 500000, total_nilai: 1500000, tanggal_update: '2026-12-02', stok_minimum: 2, catatan: '' },
  { id: 's-5', nama_bahan: 'Keramik 60x60', satuan: 'Box', jumlah: 40, harga_satuan: 120000, total_nilai: 4800000, tanggal_update: '2026-12-08', stok_minimum: 10, catatan: 'Granite tile' },
  { id: 's-6', nama_bahan: 'Cat Kayu Coklat', satuan: 'Kaleng', jumlah: 5, harga_satuan: 75000, total_nilai: 375000, tanggal_update: '2026-12-05', stok_minimum: 5, catatan: 'Stok minimum' },
];

// ===================== PROPERTI =====================
// Nilai sekarang = nilai beli − penyusutan garis lurus s.d. 30 Nov 2026 (Des dicatat akhir bulan).
// Total penyusutan per bulan 1.260.000.
export const propertiData: Properti[] = [
  { id: 'pr-1', nama_aset: 'Mesin Las Listrik', kategori: 'Peralatan', nilai_beli: 5000000, nilai_sekarang: 1500000, tanggal_beli: '2024-01-01', umur_pakai_bulan: 50, penyusutan_per_bulan: 100000, kondisi: 'Baik', catatan: '35 bulan tersusut s.d. Nov 2026' },
  { id: 'pr-2', nama_aset: 'Mobil Pick Up', kategori: 'Kendaraan', nilai_beli: 90000000, nilai_sekarang: 69000000, tanggal_beli: '2024-08-01', umur_pakai_bulan: 120, penyusutan_per_bulan: 750000, kondisi: 'Baik', catatan: '28 bulan tersusut s.d. Nov 2026' },
  { id: 'pr-3', nama_aset: 'Laptop Dell', kategori: 'Elektronik', nilai_beli: 12000000, nilai_sekarang: 250000, tanggal_beli: '2023-01-01', umur_pakai_bulan: 48, penyusutan_per_bulan: 250000, kondisi: 'Baik', catatan: '47 bulan tersusut s.d. Nov 2026' },
  { id: 'pr-4', nama_aset: 'Scaffolding Set', kategori: 'Peralatan', nilai_beli: 8000000, nilai_sekarang: 1600000, tanggal_beli: '2023-08-01', umur_pakai_bulan: 50, penyusutan_per_bulan: 160000, kondisi: 'Perlu Servis', catatan: '40 bulan tersusut s.d. Nov 2026; perlu cek kondisi' },
];

// ===================== PRA BAYAR =====================
export const praBayarData: PraBayar[] = [
  { id: 'pb-1', nama_item: 'Asuransi All Risk Proyek', total_bayar: 2400000, tanggal_mulai: '2026-07-01', tanggal_selesai: '2027-06-30', total_hari: 365, nilai_per_hari: 6575, catatan: 'Premi 12 bulan, diamortisasi harian (Rp 6.575/hari)' },
];

// ===================== HUTANG DAGANG =====================
// Total belum lunas 16.000.000 = material proyek sudah terpakai 6.000.000
// (Kantor B 3 jt + Villa C 3 jt) + persediaan stok 10.000.000.
export const hutangDagangData: HutangDagang[] = [
  { id: 'hd-1', nama_kreditur: 'Toko Besi Maju Jaya', jumlah: 8500000, tanggal_hutang: '2026-11-01', jatuh_tempo: '2026-12-30', status: 'belum_lunas', catatan: 'Besi beton & material (sebagian terpakai proyek, sebagian di stok)' },
  { id: 'hd-2', nama_kreditur: 'CV. Sumber Material', jumlah: 5000000, tanggal_hutang: '2026-10-20', jatuh_tempo: '2026-11-20', status: 'belum_lunas', catatan: 'Semen & pasir (jatuh tempo lewat)' },
  { id: 'hd-3', nama_kreditur: 'Toko Cat Indah', jumlah: 2500000, tanggal_hutang: '2026-12-05', jatuh_tempo: '2027-01-04', status: 'belum_lunas', catatan: 'Cat & finishing' },
  { id: 'hd-4', nama_kreditur: 'PT. Keramik Nusantara', jumlah: 7200000, tanggal_hutang: '2026-09-01', jatuh_tempo: '2026-09-30', status: 'lunas', catatan: 'Sudah lunas 30 Sep 2026' },
];

// ===================== HUTANG PAJAK =====================
export const hutangPajakData: HutangPajak[] = [
  { id: 'hp-1', jenis_pajak: 'PPh Final UMKM 0,5% (Jul–Des)', periode: '2026-12', jumlah: 472500, status: 'belum_bayar' },
  { id: 'hp-2', jenis_pajak: 'PPh 21', periode: '2026-08', jumlah: 150000, status: 'sudah_bayar', tanggal_setor: '2026-09-10' },
];

// ===================== HUTANG LAINNYA =====================
export const hutangLainnyaData: HutangLainnya[] = [
  // 48 jt, dicicil 1,5 jt/bulan sejak Mei 2025 → 20 × 1,5 = 30 jt terbayar, sisa 18 jt = 12 cicilan s.d. Des 2027.
  { id: 'hl-1', nama_pemberi_pinjaman: 'Bank BRI KUR', jumlah: 48000000, dibayar: 30000000, bunga: 6, cicilan_per_bulan: 1500000, sisa_hutang: 18000000, tanggal_pinjam: '2025-05-01', jatuh_tempo: '2027-12-31', status: 'aktif' },
  { id: 'hl-2', nama_pemberi_pinjaman: 'Pak Darmawan (Investor)', jumlah: 12000000, dibayar: 0, bunga: 0, cicilan_per_bulan: 0, sisa_hutang: 12000000, tanggal_pinjam: '2026-08-05', jatuh_tempo: '2027-08-05', status: 'aktif' },
];

// ===================== INVESTOR =====================
export const investorData: Investor[] = [
  { id: 'inv-1', nama_investor: 'Pak Budi Santoso', jenis_investasi: 'bagi_hasil', jumlah_investasi: 30000000, persentase_bagi_hasil: 30, tanggal_masuk: '2024-01-01', status_aktif: true, catatan: 'Investor utama, bagi hasil per project' },
  { id: 'inv-2', nama_investor: 'Ibu Sari Dewi', jenis_investasi: 'per_tahun', jumlah_investasi: 15000000, persentase_bagi_hasil: 15, tanggal_masuk: '2024-03-01', status_aktif: true, catatan: 'Dividen dibayar tahunan' },
  { id: 'inv-3', nama_investor: 'CV. Prima Investindo', jenis_investasi: 'return_tetap', jumlah_investasi: 15000000, persentase_bagi_hasil: 0, return_tetap: 1500000, tanggal_masuk: '2024-06-01', status_aktif: true, catatan: 'Return tetap Rp 1,5 jt/bulan' },
];

// ===================== LABA DITAHAN =====================
export const labaDitahanData: LabaDitahan[] = [
  { id: 'ld-1', periode: 'Tahun 2024', jumlah: 12000000, keterangan: 'Akumulasi laba ditahan 2024', tanggal: '2025-01-05' },
  { id: 'ld-2', periode: 'Tahun 2025', jumlah: 18000000, keterangan: 'Akumulasi laba ditahan 2025', tanggal: '2026-01-05' },
];

// ===================== POS BIAYA =====================
export const posBiayaData: PosBiaya[] = BULAN_DEMO.flatMap(b =>
  POS_BIAYA_TEMPLATE.map(p => ({
    id: `pb-${p.kode}-${b}`,
    nama: p.nama,
    icon: p.icon,
    anggaran: p.anggaran,
    realisasi: p.jumlah,
    bulan: b,
    pembayaran: [{
      id: `pay-${p.kode}-${b}`,
      pos_id: `pb-${p.kode}-${b}`,
      tanggal: `${b}-${String(p.hari).padStart(2, '0')}`,
      jumlah: p.jumlah,
      kas_id: p.kas_id,
      catatan: `${p.label} ${NAMA_BULAN[b]} 2026`,
    }],
  })),
);

// ===================== PROJECT =====================
// Omzet diakui (akrual) = hpp_realisasi × nilai_kontrak / hpp_estimasi:
//   proj-1 26 × 45/30 = 39,00 jt | proj-2 12 × 25/16 = 18,75 jt
//   proj-3 15 × 85/50 = 25,50 jt | proj-4 7,5 × 12/8 = 11,25 jt  → total 94,50 jt
export const projectData: Project[] = [
  { id: 'proj-1', nama: 'Renovasi Rumah A', klien: 'Pak Ahmad Yani', nilai_kontrak: 45000000, hpp_estimasi: 30000000, hpp_realisasi: 26000000, tanggal_mulai: '2026-08-01', status: 'berjalan', kas_id: 'kas-p1', investor_ids: ['inv-1'], progress: 85, catatan: 'Renovasi total 2 lantai; termin diterima 30 jt dari 39 jt diakui' },
  { id: 'proj-2', nama: 'Kantor B', klien: 'PT. Maju Sejahtera', nilai_kontrak: 25000000, hpp_estimasi: 16000000, hpp_realisasi: 12000000, tanggal_mulai: '2026-09-01', status: 'berjalan', kas_id: 'kas-p2', investor_ids: ['inv-1'], progress: 75, catatan: 'Renovasi interior kantor 200 m2; termin diterima 15 jt dari 18,75 jt diakui' },
  { id: 'proj-3', nama: 'Villa C', klien: 'Ibu Linda Wijaya', nilai_kontrak: 85000000, hpp_estimasi: 50000000, hpp_realisasi: 15000000, tanggal_mulai: '2026-10-15', status: 'berjalan', kas_id: 'kas-p3', investor_ids: ['inv-1', 'inv-2'], progress: 28, catatan: 'Pembangunan villa baru; termin diterima 15 jt dari 25,5 jt diakui' },
  { id: 'proj-4', nama: 'Pagar Rumah D', klien: 'Pak Joko Widodo', nilai_kontrak: 12000000, hpp_estimasi: 8000000, hpp_realisasi: 7500000, tanggal_mulai: '2026-06-01', tanggal_selesai: '2026-07-31', status: 'selesai', kas_id: 'kas-1', investor_ids: ['inv-1'], progress: 100, catatan: 'Selesai tepat waktu; dibayar sesuai progres 93,75%' },
];

// ===================== DIVIDEN =====================
export const dividenData: Dividen[] = [
  { id: 'div-1', investor_id: 'inv-1', project_id: 'proj-4', jumlah_estimasi: 3500000, jumlah_realisasi: 3200000, status: 'dibayar', tanggal_bayar: '2026-11-15' },
  { id: 'div-2', investor_id: 'inv-1', project_id: 'proj-1', jumlah_estimasi: 4500000, jumlah_realisasi: 0, status: 'menunggu' },
  { id: 'div-3', investor_id: 'inv-1', project_id: 'proj-2', jumlah_estimasi: 2700000, jumlah_realisasi: 0, status: 'menunggu' },
  { id: 'div-4', investor_id: 'inv-2', project_id: 'proj-3', jumlah_estimasi: 2250000, jumlah_realisasi: 0, status: 'menunggu' },
  { id: 'div-5', investor_id: 'inv-3', periode: 'Desember 2026', jumlah_estimasi: 1500000, jumlah_realisasi: 1500000, status: 'dibayar', tanggal_bayar: '2026-12-01' },
];

// ===================== NOTIFIKASI =====================
export const notifikasiData: Notifikasi[] = [
  { id: 'n-1', tipe: 'urgent', pesan: 'Hutang ke CV. Sumber Material jatuh tempo 20 Nov 2026 (Rp 5.000.000)', tanggal: '2026-12-20', dibaca: false },
  { id: 'n-2', tipe: 'warning', pesan: 'Piutang Pak Ahmad Yani (Renovasi Rumah A) Rp 9.000.000 jatuh tempo 15 Jan 2027', tanggal: '2026-12-20', dibaca: false },
  { id: 'n-3', tipe: 'warning', pesan: 'Stok Besi Beton 10mm di bawah minimum (8 batang, min: 15)', tanggal: '2026-12-05', dibaca: false },
  { id: 'n-4', tipe: 'warning', pesan: 'PPh Final UMKM Jul–Des 2026 Rp 472.500 belum disetor', tanggal: '2026-12-20', dibaca: false },
  { id: 'n-5', tipe: 'info', pesan: 'Dividen Pak Budi Santoso dari Pagar Rumah D dibayar Rp 3.200.000', tanggal: '2026-11-15', dibaca: true },
  { id: 'n-6', tipe: 'info', pesan: 'Return tetap CV. Prima Investindo Desember 2026 dibayar Rp 1.500.000', tanggal: '2026-12-01', dibaca: true },
];

// ===================== DATA GRAFIK =====================
// Omzet akrual per bulan, HPP realisasi, opex kas; profit = omzet − hpp − opex.
export const grafikOmzetData = [
  { periode: '2026-07', bulan: 'Jul', omzet: 11250000, hpp: 7500000, opex: 2100000, profit: 1650000 },
  { periode: '2026-08', bulan: 'Agu', omzet: 13500000, hpp: 9000000, opex: 2100000, profit: 2400000 },
  { periode: '2026-09', bulan: 'Sep', omzet: 16812500, hpp: 11000000, opex: 2100000, profit: 3712500 },
  { periode: '2026-10', bulan: 'Okt', omzet: 22387500, hpp: 14000000, opex: 2100000, profit: 6287500 },
  { periode: '2026-11', bulan: 'Nov', omzet: 24350000, hpp: 15000000, opex: 2100000, profit: 7250000 },
  { periode: '2026-12', bulan: 'Des', omzet: 6200000, hpp: 4000000, opex: 2100000, profit: 100000 },
];

export const grafikKasHarianData = Array.from({ length: 20 }, (_, i) => {
  const tgl = `2026-12-${String(i + 1).padStart(2, '0')}`;
  const rows = kasTransaksiData.filter(t => t.tanggal === tgl);
  return {
    hari: `${i + 1} Des`,
    masuk: rows.filter(t => t.jenis === 'masuk').reduce((s, t) => s + t.jumlah, 0),
    keluar: rows.filter(t => t.jenis === 'keluar').reduce((s, t) => s + t.jumlah, 0),
  };
});

export const categoriesData: TransactionCategory[] = [
  { id: 'cat-1', nama: 'Pendapatan Project', jenis: 'masuk', warna: '#2E7D32', icon: '💰' },
  { id: 'cat-2', nama: 'Pendapatan Lainnya', jenis: 'masuk', warna: '#388E3C', icon: '📈' },
  { id: 'cat-3', nama: 'Material/Bahan', jenis: 'keluar', warna: '#C62828', icon: '📦' },
  { id: 'cat-4', nama: 'Biaya Tenaga Kerja', jenis: 'keluar', warna: '#AD1457', icon: '👷' },
  { id: 'cat-5', nama: 'Gaji Karyawan', jenis: 'keluar', warna: '#6A1B9A', icon: '👥' },
  { id: 'cat-6', nama: 'Sewa & Utilitas', jenis: 'keluar', warna: '#1565C0', icon: '🏠' },
  { id: 'cat-7', nama: 'Operasional', jenis: 'keluar', warna: '#0277BD', icon: '💼' },
  { id: 'cat-8', nama: 'Pajak', jenis: 'keluar', warna: '#4E342E', icon: '🧾' },
  { id: 'cat-9', nama: 'Transfer Antar Kas', jenis: 'keduanya', warna: '#1A237E', icon: '🔄' },
  { id: 'cat-10', nama: 'Pinjaman Masuk', jenis: 'masuk', warna: '#00796B', icon: '🏦' },
  { id: 'cat-11', nama: 'Dividen Investor', jenis: 'keluar', warna: '#5D4037', icon: '🤝' },
  { id: 'cat-12', nama: 'Cicilan Pinjaman', jenis: 'keluar', warna: '#455A64', icon: '🏦' },
  { id: 'cat-13', nama: 'Piutang Karyawan', jenis: 'keluar', warna: '#00838F', icon: '🧑‍💼' },
  { id: 'cat-14', nama: 'Pembelian Stok', jenis: 'keluar', warna: '#BF360C', icon: '📦' },
];

const KATEGORI_TRX: Record<string, string> = {
  'Pendapatan Project': 'cat-1',
  'Material': 'cat-3',
  'Tenaga Kerja': 'cat-4',
  'Gaji': 'cat-5',
  'Sewa': 'cat-6',
  'Utilitas': 'cat-6',
  'Operasional': 'cat-7',
  'Asuransi': 'cat-7',
  'Transfer Antar Kas': 'cat-9',
  'Pinjaman Masuk': 'cat-10',
  'Dividen Investor': 'cat-11',
  'Cicilan Pinjaman': 'cat-12',
  'Piutang Karyawan': 'cat-13',
  'Pembelian Stok': 'cat-14',
};

const KAS_KE_PROYEK: Record<string, string> = {
  'kas-p1': 'proj-1', 'kas-p2': 'proj-2', 'kas-p3': 'proj-3',
};

// Daftar transaksi halaman Transaksi diturunkan dari kasTransaksiData agar tidak ada dua versi transaksi.
export const initialTransactions: Transaction[] = kasTransaksiData.map((t, i) => ({
  id: `trx-${i + 1}`,
  tanggal: t.tanggal,
  keterangan: t.deskripsi,
  kategori_id: KATEGORI_TRX[t.kategori] ?? 'cat-7',
  akun_kas_id: t.kas_id,
  project_id: t.referensi_id ?? KAS_KE_PROYEK[t.kas_id],
  jumlah_masuk: t.jenis === 'masuk' ? t.jumlah : 0,
  jumlah_keluar: t.jenis === 'keluar' ? t.jumlah : 0,
  jenis: t.jenis,
  status: 'aktif',
  created_by: 'Admin',
}));
