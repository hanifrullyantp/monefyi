import type {
  KasAkun, KasTransaksi, Piutang, StokBahan, Properti, PraBayar,
  HutangDagang, HutangPajak, HutangLainnya, Investor, LabaDitahan,
  PosBiaya, Project, Notifikasi, Dividen
} from '../types';

// ===================== KAS AKUN =====================
export const kasAkunData: KasAkun[] = [
  { id: 'kas-1', nama_akun: 'Kas Utama BCA', jenis: 'bisnis', saldo: 45000000, mata_uang: 'IDR', is_active: true, created_at: '2024-01-01' },
  { id: 'kas-2', nama_akun: 'Kas Mandiri Operasional', jenis: 'bisnis', saldo: 12500000, mata_uang: 'IDR', is_active: true, created_at: '2024-01-01' },
  { id: 'kas-3', nama_akun: 'Kas Tunai', jenis: 'bisnis', saldo: 3200000, mata_uang: 'IDR', is_active: true, created_at: '2024-01-01' },
  { id: 'kas-p1', nama_akun: 'Kas Project Renovasi Rumah A', jenis: 'project', project_id: 'proj-1', saldo: 8500000, mata_uang: 'IDR', is_active: true, created_at: '2024-09-01' },
  { id: 'kas-p2', nama_akun: 'Kas Project Kantor B', jenis: 'project', project_id: 'proj-2', saldo: 3200000, mata_uang: 'IDR', is_active: true, created_at: '2024-10-01' },
  { id: 'kas-p3', nama_akun: 'Kas Project Villa C', jenis: 'project', project_id: 'proj-3', saldo: 5100000, mata_uang: 'IDR', is_active: true, created_at: '2024-10-15' },
];

// ===================== KAS TRANSAKSI =====================
export const kasTransaksiData: KasTransaksi[] = [
  { id: 't-1', kas_id: 'kas-1', jenis: 'masuk', jumlah: 45000000, kategori: 'Pendapatan Project', deskripsi: 'Pembayaran Project Renovasi Rumah A', tanggal: '2024-11-01' },
  { id: 't-2', kas_id: 'kas-1', jenis: 'keluar', jumlah: 10000000, kategori: 'Gaji', deskripsi: 'Gaji Karyawan November', tanggal: '2024-11-05' },
  { id: 't-3', kas_id: 'kas-2', jenis: 'masuk', jumlah: 25000000, kategori: 'Pendapatan Project', deskripsi: 'Pembayaran Project Kantor B', tanggal: '2024-11-03' },
  { id: 't-4', kas_id: 'kas-2', jenis: 'keluar', jumlah: 3000000, kategori: 'Sewa', deskripsi: 'Sewa Kantor November', tanggal: '2024-11-01' },
  { id: 't-5', kas_id: 'kas-p1', jenis: 'keluar', jumlah: 15000000, kategori: 'Material', deskripsi: 'Beli Material Cat & Finishing', tanggal: '2024-11-02' },
  { id: 't-6', kas_id: 'kas-p1', jenis: 'keluar', jumlah: 8000000, kategori: 'Tenaga Kerja', deskripsi: 'Bayar Tukang & Helper', tanggal: '2024-11-08' },
  { id: 't-7', kas_id: 'kas-1', jenis: 'keluar', jumlah: 500000, kategori: 'Utilitas', deskripsi: 'Bayar Listrik', tanggal: '2024-11-10' },
  { id: 't-8', kas_id: 'kas-2', jenis: 'keluar', jumlah: 300000, kategori: 'Utilitas', deskripsi: 'Bayar Internet', tanggal: '2024-11-10' },
  { id: 't-9', kas_id: 'kas-p2', jenis: 'keluar', jumlah: 12000000, kategori: 'Material', deskripsi: 'Beli Besi & Beton Project B', tanggal: '2024-11-04' },
  { id: 't-10', kas_id: 'kas-p3', jenis: 'masuk', jumlah: 15000000, kategori: 'Pendapatan Project', deskripsi: 'DP Project Villa C', tanggal: '2024-10-20' },
];

// ===================== PIUTANG =====================
export const piutangData: Piutang[] = [
  { id: 'p-1', nama_peminjam: 'PT. Maju Bersama', jenis: 'instansi', jumlah: 15000000, tanggal_pinjam: '2024-10-15', tanggal_jatuh_tempo: '2024-11-15', status: 'belum_lunas', catatan: 'Termin 2 project gedung' },
  { id: 'p-2', nama_peminjam: 'Budi Santoso', jenis: 'orang', jumlah: 5000000, tanggal_pinjam: '2024-10-20', tanggal_jatuh_tempo: '2024-11-20', status: 'belum_lunas', catatan: 'Pinjaman pribadi' },
  { id: 'p-3', nama_peminjam: 'Project Renovasi Rumah A', jenis: 'project', project_id: 'proj-1', jumlah: 8000000, tanggal_pinjam: '2024-11-01', tanggal_jatuh_tempo: '2024-12-01', status: 'belum_lunas', catatan: 'Biaya operasional dari kas bisnis' },
  { id: 'p-4', nama_peminjam: 'CV. Karya Mandiri', jenis: 'instansi', jumlah: 10000000, tanggal_pinjam: '2024-09-01', tanggal_jatuh_tempo: '2024-10-01', status: 'lunas', catatan: 'Sudah lunas' },
];

// ===================== STOK =====================
export const stokData: StokBahan[] = [
  { id: 's-1', nama_bahan: 'Cat Tembok Putih', satuan: 'Kaleng', jumlah: 25, harga_satuan: 85000, total_nilai: 2125000, tanggal_update: '2024-11-08', stok_minimum: 10, catatan: 'Merek Dulux' },
  { id: 's-2', nama_bahan: 'Semen Portland', satuan: 'Sak', jumlah: 50, harga_satuan: 65000, total_nilai: 3250000, tanggal_update: '2024-11-05', stok_minimum: 20, catatan: 'Semen Tiga Roda' },
  { id: 's-3', nama_bahan: 'Besi Beton 10mm', satuan: 'Batang', jumlah: 8, harga_satuan: 95000, total_nilai: 760000, tanggal_update: '2024-11-06', stok_minimum: 15, catatan: 'Stok hampir habis!' },
  { id: 's-4', nama_bahan: 'Pasir Beton', satuan: 'Truk', jumlah: 3, harga_satuan: 500000, total_nilai: 1500000, tanggal_update: '2024-11-07', stok_minimum: 2, catatan: '' },
  { id: 's-5', nama_bahan: 'Keramik 60x60', satuan: 'Box', jumlah: 40, harga_satuan: 120000, total_nilai: 4800000, tanggal_update: '2024-11-09', stok_minimum: 10, catatan: 'Granite tile' },
  { id: 's-6', nama_bahan: 'Cat Kayu Coklat', satuan: 'Kaleng', jumlah: 5, harga_satuan: 75000, total_nilai: 375000, tanggal_update: '2024-11-08', stok_minimum: 5, catatan: 'Stok minimum!' },
];

// ===================== PROPERTI =====================
export const propertiData: Properti[] = [
  { id: 'pr-1', nama_aset: 'Mesin Las Listrik', kategori: 'Peralatan', nilai_beli: 5000000, nilai_sekarang: 4200000, tanggal_beli: '2024-01-01', umur_pakai_bulan: 60, penyusutan_per_bulan: 83333, kondisi: 'Baik', catatan: 'Mesin las ESAB' },
  { id: 'pr-2', nama_aset: 'Mobil Pick Up', kategori: 'Kendaraan', nilai_beli: 150000000, nilai_sekarang: 132000000, tanggal_beli: '2023-06-01', umur_pakai_bulan: 60, penyusutan_per_bulan: 2500000, kondisi: 'Baik', catatan: 'Mitsubishi L300' },
  { id: 'pr-3', nama_aset: 'Laptop Dell', kategori: 'Elektronik', nilai_beli: 12000000, nilai_sekarang: 9000000, tanggal_beli: '2023-01-01', umur_pakai_bulan: 48, penyusutan_per_bulan: 250000, kondisi: 'Baik', catatan: 'Untuk admin' },
  { id: 'pr-4', nama_aset: 'Scaffolding Set', kategori: 'Peralatan', nilai_beli: 8000000, nilai_sekarang: 6400000, tanggal_beli: '2023-08-01', umur_pakai_bulan: 60, penyusutan_per_bulan: 133333, kondisi: 'Perlu Servis', catatan: 'Perlu cek kondisi' },
];

// ===================== PRA BAYAR =====================
export const praBayarData: PraBayar[] = [
  { id: 'pb-1', nama_item: 'Voucher Listrik', total_bayar: 500000, tanggal_mulai: '2024-11-01', tanggal_selesai: '2024-11-30', total_hari: 30, nilai_per_hari: 16667, catatan: 'PLN Token November' },
  { id: 'pb-2', nama_item: 'Sewa Gudang', total_bayar: 6000000, tanggal_mulai: '2024-10-01', tanggal_selesai: '2025-03-31', total_hari: 182, nilai_per_hari: 32967, catatan: 'Sewa 6 bulan' },
  { id: 'pb-3', nama_item: 'Asuransi Kendaraan', total_bayar: 3600000, tanggal_mulai: '2024-01-01', tanggal_selesai: '2024-12-31', total_hari: 366, nilai_per_hari: 9836, catatan: 'Asuransi Jasindo' },
];

// ===================== HUTANG DAGANG =====================
export const hutangDagangData: HutangDagang[] = [
  { id: 'hd-1', nama_kreditur: 'Toko Besi Maju Jaya', jumlah: 8500000, tanggal_hutang: '2024-11-01', jatuh_tempo: '2024-11-30', status: 'belum_lunas', catatan: 'Pembelian material besi' },
  { id: 'hd-2', nama_kreditur: 'CV. Sumber Material', jumlah: 5000000, tanggal_hutang: '2024-10-20', jatuh_tempo: '2024-11-20', status: 'belum_lunas', catatan: 'Semen & pasir' },
  { id: 'hd-3', nama_kreditur: 'Toko Cat Indah', jumlah: 2500000, tanggal_hutang: '2024-11-05', jatuh_tempo: '2024-12-05', status: 'belum_lunas', catatan: 'Cat & finishing' },
  { id: 'hd-4', nama_kreditur: 'PT. Keramik Nusantara', jumlah: 7200000, tanggal_hutang: '2024-09-01', jatuh_tempo: '2024-10-01', status: 'lunas', catatan: 'Sudah lunas' },
];

// ===================== HUTANG PAJAK =====================
export const hutangPajakData: HutangPajak[] = [
  { id: 'hp-1', jenis_pajak: 'PPN', periode: 'Oktober 2024', jumlah: 2500000, status: 'belum_bayar' },
  { id: 'hp-2', jenis_pajak: 'PPh 21', periode: 'Oktober 2024', jumlah: 1200000, status: 'belum_bayar' },
  { id: 'hp-3', jenis_pajak: 'PPh 4(2)', periode: 'Q3 2024', jumlah: 850000, status: 'sudah_bayar', tanggal_setor: '2024-10-10' },
];

// ===================== HUTANG LAINNYA =====================
export const hutangLainnyaData: HutangLainnya[] = [
  { id: 'hl-1', nama_pemberi_pinjaman: 'Bank BRI KUR', jumlah: 50000000, bunga: 6, cicilan_per_bulan: 1500000, sisa_hutang: 38500000, tanggal_pinjam: '2023-01-01', jatuh_tempo: '2025-12-31', status: 'aktif' },
  { id: 'hl-2', nama_pemberi_pinjaman: 'Pak Darmawan (Investor)', jumlah: 20000000, bunga: 0, cicilan_per_bulan: 0, sisa_hutang: 20000000, tanggal_pinjam: '2024-08-01', jatuh_tempo: '2025-08-01', status: 'aktif' },
];

// ===================== INVESTOR =====================
export const investorData: Investor[] = [
  { id: 'inv-1', nama_investor: 'Pak Budi Santoso', jenis_investasi: 'bagi_hasil', jumlah_investasi: 50000000, persentase_bagi_hasil: 30, tanggal_masuk: '2024-01-01', status_aktif: true, catatan: 'Investor utama, bagi hasil per project' },
  { id: 'inv-2', nama_investor: 'Ibu Sari Dewi', jenis_investasi: 'per_tahun', jumlah_investasi: 25000000, persentase_bagi_hasil: 15, tanggal_masuk: '2024-03-01', status_aktif: true, catatan: 'Dividen dibayar tahunan' },
  { id: 'inv-3', nama_investor: 'CV. Prima Investindo', jenis_investasi: 'return_tetap', jumlah_investasi: 30000000, persentase_bagi_hasil: 0, return_tetap: 1500000, tanggal_masuk: '2024-06-01', status_aktif: true, catatan: 'Return tetap Rp 1.5jt/bulan' },
];

// ===================== LABA DITAHAN =====================
export const labaDitahanData: LabaDitahan[] = [
  { id: 'ld-1', periode: 'Q1 2024', jumlah: 25000000, keterangan: 'Laba Q1 2024 disimpan 50%', tanggal: '2024-04-01' },
  { id: 'ld-2', periode: 'Q2 2024', jumlah: 18500000, keterangan: 'Laba Q2 2024 disimpan 50%', tanggal: '2024-07-01' },
  { id: 'ld-3', periode: 'Q3 2024', jumlah: 32000000, keterangan: 'Laba Q3 2024 disimpan 50%', tanggal: '2024-10-01' },
];

// ===================== POS BIAYA =====================
export const posBiayaData: PosBiaya[] = [
  { id: 'pb-op-1', nama: 'Gaji Karyawan', icon: '👥', anggaran: 10000000, realisasi: 10000000, bulan: '2024-11', pembayaran: [{ id: 'pay-1', pos_id: 'pb-op-1', tanggal: '2024-11-05', jumlah: 10000000, kas_id: 'kas-1', catatan: 'Gaji November' }] },
  { id: 'pb-op-2', nama: 'Sewa Kantor', icon: '🏠', anggaran: 3000000, realisasi: 3000000, bulan: '2024-11', pembayaran: [{ id: 'pay-2', pos_id: 'pb-op-2', tanggal: '2024-11-01', jumlah: 3000000, kas_id: 'kas-2', catatan: 'Sewa November' }] },
  { id: 'pb-op-3', nama: 'Listrik & Air', icon: '⚡', anggaran: 500000, realisasi: 500000, bulan: '2024-11', pembayaran: [{ id: 'pay-3', pos_id: 'pb-op-3', tanggal: '2024-11-10', jumlah: 500000, kas_id: 'kas-1', catatan: 'PLN November' }] },
  { id: 'pb-op-4', nama: 'Internet & Komunikasi', icon: '🌐', anggaran: 300000, realisasi: 300000, bulan: '2024-11', pembayaran: [{ id: 'pay-4', pos_id: 'pb-op-4', tanggal: '2024-11-10', jumlah: 300000, kas_id: 'kas-2', catatan: 'Internet November' }] },
  { id: 'pb-op-5', nama: 'Transportasi & BBM', icon: '🚗', anggaran: 500000, realisasi: 350000, bulan: '2024-11', pembayaran: [{ id: 'pay-5', pos_id: 'pb-op-5', tanggal: '2024-11-08', jumlah: 350000, kas_id: 'kas-3', catatan: 'Bensin & tol' }] },
  { id: 'pb-op-6', nama: 'ATK & Perlengkapan', icon: '📎', anggaran: 200000, realisasi: 0, bulan: '2024-11', pembayaran: [] },
];

// ===================== PROJECT =====================
export const projectData: Project[] = [
  { id: 'proj-1', nama: 'Renovasi Rumah A', klien: 'Pak Ahmad Yani', nilai_kontrak: 45000000, hpp_estimasi: 30000000, hpp_realisasi: 23000000, tanggal_mulai: '2024-09-01', status: 'berjalan', kas_id: 'kas-p1', investor_ids: ['inv-1'], catatan: 'Renovasi total 2 lantai' },
  { id: 'proj-2', nama: 'Kantor B', klien: 'PT. Maju Sejahtera', nilai_kontrak: 25000000, hpp_estimasi: 16000000, hpp_realisasi: 12000000, tanggal_mulai: '2024-10-01', status: 'berjalan', kas_id: 'kas-p2', investor_ids: ['inv-1'], catatan: 'Renovasi interior kantor 200m2' },
  { id: 'proj-3', nama: 'Villa C', klien: 'Ibu Linda Wijaya', nilai_kontrak: 85000000, hpp_estimasi: 55000000, hpp_realisasi: 15000000, tanggal_mulai: '2024-10-15', status: 'berjalan', kas_id: 'kas-p3', investor_ids: ['inv-1', 'inv-2'], catatan: 'Pembangunan villa baru' },
  { id: 'proj-4', nama: 'Pagar Rumah D', klien: 'Pak Joko Widodo', nilai_kontrak: 12000000, hpp_estimasi: 8000000, hpp_realisasi: 7500000, tanggal_mulai: '2024-08-01', tanggal_selesai: '2024-09-30', status: 'selesai', kas_id: 'kas-1', investor_ids: [], catatan: 'Selesai tepat waktu' },
];

// ===================== DIVIDEN =====================
export const dividenData: Dividen[] = [
  { id: 'div-1', investor_id: 'inv-1', project_id: 'proj-4', jumlah_estimasi: 3500000, jumlah_realisasi: 3200000, status: 'dibayar', tanggal_bayar: '2024-10-05' },
  { id: 'div-2', investor_id: 'inv-1', project_id: 'proj-1', jumlah_estimasi: 4500000, jumlah_realisasi: 0, status: 'menunggu' },
  { id: 'div-3', investor_id: 'inv-1', project_id: 'proj-2', jumlah_estimasi: 2700000, jumlah_realisasi: 0, status: 'menunggu' },
  { id: 'div-4', investor_id: 'inv-2', project_id: 'proj-3', jumlah_estimasi: 2250000, jumlah_realisasi: 0, status: 'menunggu' },
  { id: 'div-5', investor_id: 'inv-3', periode: '2024-11', jumlah_estimasi: 1500000, jumlah_realisasi: 1500000, status: 'dibayar', tanggal_bayar: '2024-11-01' },
];

// ===================== NOTIFIKASI =====================
export const notifikasiData: Notifikasi[] = [
  { id: 'n-1', tipe: 'urgent', pesan: 'Hutang ke CV. Sumber Material jatuh tempo 20 Nov 2024 (Rp 5.000.000)', tanggal: '2024-11-13', dibaca: false },
  { id: 'n-2', tipe: 'urgent', pesan: 'Piutang dari PT. Maju Bersama sudah jatuh tempo (Rp 15.000.000)', tanggal: '2024-11-15', dibaca: false },
  { id: 'n-3', tipe: 'warning', pesan: 'Stok Besi Beton 10mm hampir habis (8 batang, min: 15)', tanggal: '2024-11-13', dibaca: false },
  { id: 'n-4', tipe: 'warning', pesan: 'Pra Bayar Voucher Listrik akan habis dalam 17 hari', tanggal: '2024-11-13', dibaca: true },
  { id: 'n-5', tipe: 'warning', pesan: 'ATK & Perlengkapan bulan ini belum direalisasi (0%)', tanggal: '2024-11-13', dibaca: true },
  { id: 'n-6', tipe: 'info', pesan: 'Dividen Pak Budi dari Project Pagar Rumah D berhasil dibayar', tanggal: '2024-10-05', dibaca: true },
];

// ===================== DATA GRAFIK =====================
export const grafikOmzetData = [
  { bulan: 'Jun', omzet: 65000000, hpp: 40000000, profit: 25000000 },
  { bulan: 'Jul', omzet: 72000000, hpp: 45000000, profit: 27000000 },
  { bulan: 'Agu', omzet: 58000000, hpp: 38000000, profit: 20000000 },
  { bulan: 'Sep', omzet: 90000000, hpp: 55000000, profit: 35000000 },
  { bulan: 'Okt', omzet: 78000000, hpp: 48000000, profit: 30000000 },
  { bulan: 'Nov', omzet: 85000000, hpp: 52000000, profit: 33000000 },
];

export const grafikKasHarianData = Array.from({ length: 30 }, (_, i) => {
  const day = i + 1;
  return {
    hari: `${day} Nov`,
    masuk: Math.floor(Math.random() * 5000000) + 500000,
    keluar: Math.floor(Math.random() * 3000000) + 300000,
  };
});

import { Transaction, TransactionCategory } from '../types';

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
];

export const initialTransactions: Transaction[] = [
  {
    id: 'trx-1',
    tanggal: '2024-11-01',
    keterangan: 'Termin Project Renovasi Rumah A',
    kategori_id: 'cat-1',
    akun_kas_id: 'kas-1',
    project_id: 'proj-1',
    pihak_id: 'Pak Ahmad Yani',
    jumlah_masuk: 45000000,
    jumlah_keluar: 0,
    jenis: 'masuk',
    status: 'aktif',
    created_by: 'Admin',
  },
  {
    id: 'trx-2',
    tanggal: '2024-11-02',
    keterangan: 'Beli Cat Dulux Putih 25 Kaleng',
    kategori_id: 'cat-3',
    akun_kas_id: 'kas-p1',
    project_id: 'proj-1',
    jumlah_masuk: 0,
    jumlah_keluar: 2125000,
    jenis: 'keluar',
    status: 'aktif',
    created_by: 'Admin',
  },
  {
    id: 'trx-3',
    tanggal: '2024-11-03',
    keterangan: 'Pembayaran Termin Project Kantor B',
    kategori_id: 'cat-1',
    akun_kas_id: 'kas-2',
    project_id: 'proj-2',
    jumlah_masuk: 25000000,
    jumlah_keluar: 0,
    jenis: 'masuk',
    status: 'aktif',
    created_by: 'Admin',
  },
  {
    id: 'trx-4',
    tanggal: '2024-11-05',
    keterangan: 'Gaji Karyawan Lapangan',
    kategori_id: 'cat-5',
    akun_kas_id: 'kas-1',
    jumlah_masuk: 0,
    jumlah_keluar: 10000000,
    jenis: 'keluar',
    status: 'aktif',
    created_by: 'Admin',
  },
  {
    id: 'trx-5',
    tanggal: '2024-11-06',
    keterangan: 'Sewa Alat Berat Exca',
    kategori_id: 'cat-7',
    akun_kas_id: 'kas-p2',
    project_id: 'proj-2',
    jumlah_masuk: 0,
    jumlah_keluar: 3500000,
    jenis: 'keluar',
    status: 'aktif',
    created_by: 'Admin',
  },
];
