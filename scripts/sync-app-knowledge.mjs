#!/usr/bin/env node
/**
 * Generator & Checker Basis Pengetahuan Aplikasi Tunggal (GM + CS AI).
 *
 * Membaca sumber kebenaran aplikasi (froyek-readiness.json, USER-GUIDE-ROLES.md,
 * AGENT-GUIDE.md, ESTIMATOR_MARKETING_KNOWLEDGE_BASE.md, panduan CS) lalu
 * membangkitkan `agent-core/src/appKnowledgeBase.generated.ts`.
 *
 * Penggunaan:
 *   node scripts/sync-app-knowledge.mjs          # generate
 *   node scripts/sync-app-knowledge.mjs --check  # gagal exit 1 jika usang
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_FILE = path.join(ROOT, 'agent-core/src/appKnowledgeBase.generated.ts');

function readText(rel) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) return '';
  return fs.readFileSync(full, 'utf8');
}

function readJson(rel) {
  const txt = readText(rel);
  if (!txt) return null;
  try {
    return JSON.parse(txt);
  } catch {
    return null;
  }
}

export function buildKnowledgeEntries() {
  const readiness = readJson('data/readiness/froyek-readiness.json');
  const updatedDate = String(readiness?.updatedAt || '2026-12-08').slice(0, 10);
  const rolesGuide = readText('docs/finance/USER-GUIDE-ROLES.md');
  const estimatorKb = readText('docs/ESTIMATOR_MARKETING_KNOWLEDGE_BASE.md');
  const csService = readText('apps/web/src/services/customerSupportService.ts');
  const mod08 = Array.isArray(readiness?.modules)
    ? readiness.modules.find((m) => m.code === '08')
    : null;

  const hasChecklist6 = rolesGuide.includes('Checklist Tutup Bulan');
  const hasForecast13 = rolesGuide.includes('13 Minggu');
  const hasEstimatorLogo = estimatorKb.includes('berlogo sendiri') || csService.includes('logo');

  return [
    {
      id: 'kb-auth-password',
      title: 'Cara Ganti atau Reset Kata Sandi Akun',
      domain: 'Akun & Keamanan',
      route: '/app?tab=settings&st=profil',
      keywords: ['password', 'kata sandi', 'sandi', 'lupa password', 'reset password', 'ubah password', 'ganti password'],
      summary: 'Anda dapat mengganti kata sandi dari menu Pengaturan > Profil/Akun, atau memakai tautan "Lupa password?" di halaman login.',
      steps: [
        'Buka Pengaturan lewat ikon roda gigi atau menu samping, lalu pilih tab Profil / Akun.',
        'Pada bagian Keamanan & Kata Sandi, klik Ubah Password dan masukkan sandi lama serta sandi baru (minimal 8 karakter).',
        'Jika lupa saat login, klik "Lupa password?" di halaman login froyek.com/login lalu cek email (termasuk folder Spam).',
      ],
      sourceLabel: 'Panduan Akun & Bantuan CS',
      sourcePath: 'apps/web/src/services/customerSupportService.ts',
      updatedAt: updatedDate,
      canAutomate: false,
    },
    {
      id: 'kb-hr-invite',
      title: 'Cara Mengundang Karyawan, Mandor & Tim Lapangan',
      domain: 'HR & Tim Lapangan',
      route: '/app?tab=hr',
      keywords: ['undang', 'karyawan', 'mandor', 'tukang', 'staf', 'anggota', 'pekerja', 'tim lapangan', 'invite', 'gabung'],
      summary: 'Pemilik/Manajer dapat mengundang anggota tim atau mandor dari menu HR & Karyawan dengan peran terpisah agar data kas rahasia tetap terjaga.',
      steps: [
        'Buka menu HR & Karyawan di bilah samping atau navigasi.',
        'Klik tombol Tambah / Undang Anggota lalu pilih perannya (Manajer atau Pekerja/Mandor).',
        'Bagikan kode atau tautan undangan kepada karyawan; pekerja lapangan otomatis mendapat tampilan Worker View tanpa akses laporan keuangan rahasia.',
      ],
      sourceLabel: 'Panduan HR & Tim Froyek',
      sourcePath: 'apps/web/src/services/customerSupportService.ts',
      updatedAt: updatedDate,
      canAutomate: false,
    },
    {
      id: 'kb-hr-attendance-kasbon',
      title: 'Absensi Tukang, Kasbon & Draf Gaji',
      domain: 'HR & Tim Lapangan',
      route: '/app?tab=hr',
      keywords: ['absen', 'absensi', 'gps', 'kasbon', 'gaji', 'upah', 'payroll', 'lembur'],
      summary: 'Tukang mencatat hadir dengan GPS proyek; pengajuan kasbon dan draf gaji mingguan tetap memerlukan persetujuan pemilik.',
      steps: [
        'Buka menu HR & Karyawan untuk melihat kehadiran hari ini dan daftar pengajuan kasbon.',
        'Periksa catatan absen yang berada di luar radius lokasi proyek sebelum menyetujui jam kerja.',
        'Atau minta saya di chat: "cek siapa yang belum absen hari ini" atau "daftar kasbon menunggu".',
      ],
      sourceLabel: 'Panduan HR & Agen SDM',
      sourcePath: 'docs/readiness/modules/05-eksekusi-proyek-sdm.md',
      updatedAt: updatedDate,
      canAutomate: true,
      automatePrompt: 'Tampilkan ringkasan kehadiran tim dan kasbon yang menunggu hari ini',
    },
    {
      id: 'kb-project-create',
      title: 'Cara Membuat Proyek Baru & Mengelola Progres / RAP',
      domain: 'Proyek & Lapangan',
      route: '/app?tab=projects',
      keywords: ['proyek baru', 'buat proyek', 'rap', 'jadwal', 'progres', 'opname', 'gantt', 'item kerja'],
      summary: 'Anda bisa membuat proyek baru dari halaman Proyek atau langsung menyuruh AI lewat Chat dengan rincian nama proyek dan anggaran.',
      steps: [
        'Buka menu Proyek di navigasi utama, lalu tekan tombol Buat Proyek Baru.',
        'Isi nama proyek, nama klien, tanggal target selesai, dan susun item pekerjaan beserta RAP anggaran.',
        'Mandor dapat mengirim laporan progres harian beserta foto pekerjaan langsung dari tampilan pekerja.',
      ],
      sourceLabel: 'Panduan Modul Proyek Froyek',
      sourcePath: 'docs/readiness/modules/05-eksekusi-proyek-sdm.md',
      updatedAt: updatedDate,
      canAutomate: true,
      automatePrompt: 'Siapkan draf proyek baru untuk saya',
    },
    {
      id: 'kb-estimator-rab-pdf',
      title: hasEstimatorLogo
        ? 'Cara Membuat Penawaran Harga / Estimasi & PDF Berlogo Sendiri'
        : 'Cara Membuat Penawaran Harga & Estimasi',
      domain: 'Estimator & Penawaran',
      route: '/app/estimator',
      keywords: ['estimator', 'penawaran', 'rab', 'pdf', 'sph', 'hpp', 'margin', 'kitchen set', 'survei', 'quotation'],
      summary: 'Hitung HPP material serta upah di menu Froyek Estimator, kunci margin aman, lalu unduh atau kirim PDF berlogo usaha Anda ke klien.',
      steps: [
        'Buka menu Estimator lalu pilih Buat Penawaran Baru (bisa memakai template Kitchen Set, Interior, atau Bangun/Renovasi).',
        'Masukkan volume ruangan/pekerjaan, pilih material serta upah, dan atur margin keuntungan yang aman.',
        'Pasang logo dan rekening bank usaha di Pengaturan > Organisasi agar PDF penawaran tampil memakai merek Anda sendiri.',
      ],
      sourceLabel: 'Basis Pengetahuan Estimator',
      sourcePath: 'docs/ESTIMATOR_MARKETING_KNOWLEDGE_BASE.md',
      updatedAt: updatedDate,
      canAutomate: true,
      automatePrompt: 'Buatkan draf estimasi penawaran baru',
    },
    {
      id: 'kb-branding-logo',
      title: 'Cara Pasang Logo Usaha, Rekening & Warna Brand',
      domain: 'Pengaturan Organisasi',
      route: '/app?tab=settings&st=organisasi',
      keywords: ['logo', 'brand', 'merek', 'kop surat', 'rekening', 'nama usaha', 'nama perusahaan', 'profil usaha', 'white label'],
      summary: 'Logo usaha, alamat kantor, warna identitas, dan nomor rekening diatur satu kali di Pengaturan > Organisasi agar otomatis muncul di seluruh dokumen PDF.',
      steps: [
        'Buka Pengaturan lalu pilih tab Organisasi / Profil Bisnis.',
        'Unggah gambar logo, lengkapi nama perusahaan, alamat, dan rekening transfer resmi Anda.',
        'Klik Simpan Perubahan untuk langsung menerapkannya pada cetakan PDF penawaran maupun tagihan.',
      ],
      sourceLabel: 'Panduan Organisasi & Merek',
      sourcePath: 'apps/web/src/services/customerSupportService.ts',
      updatedAt: updatedDate,
      canAutomate: false,
    },
    {
      id: 'kb-finance-record',
      title: 'Cara Mencatat Pemasukan, Pengeluaran, Belanja & Mutasi Bank CSV',
      domain: 'Keuangan Bisnis',
      route: '/app/finance-v2',
      keywords: ['catat', 'transaksi', 'pengeluaran', 'pemasukan', 'biaya', 'belanja', 'nota', 'struk', 'kas', 'bank', 'csv', 'rekonsiliasi'],
      summary: 'Semua transaksi masuk buku besar menggunakan tombol Catat Transaksi atau langsung lewat Chat (selalu dibuat sebagai draf atau kartu persetujuan sebelum diposting).',
      steps: [
        'Buka menu Keuangan Bisnis untuk melihat saldo kas, arus kas, piutang, dan hutang.',
        'Klik Catat Transaksi, unggah foto struk/nota, atau impor CSV mutasi rekening BCA/Mandiri/BRI/BNI.',
        'Lewat Chat, cukup ketik misalnya: "catat beli semen 10 sak Rp 650.000 untuk proyek X" lalu tekan Setujui & jalankan.',
      ],
      sourceLabel: 'Panduan Peran Keuangan',
      sourcePath: 'docs/finance/USER-GUIDE-ROLES.md',
      updatedAt: updatedDate,
      canAutomate: true,
      automatePrompt: 'Tampilkan ringkasan transaksi keuangan bulan ini',
    },
    {
      id: 'kb-finance-receivables',
      title: 'Cara Memantau Piutang Jatuh Tempo & Menyiapkan Tagihan Klien',
      domain: 'Keuangan Bisnis',
      route: '/app/finance-v2',
      keywords: ['piutang', 'tagihan', 'jatuh tempo', 'termin', 'invoice', 'klien belum bayar', 'penagihan'],
      summary: 'Daftar piutang yang melewati jatuh tempo dapat dicek langsung dari Chat dalam bentuk tabel dan draf pengingat sopan (tidak pernah dikirim ke klien tanpa izin Anda).',
      steps: [
        'Tanyakan di Chat: "buatkan tabel piutang jatuh tempo" untuk melihat rincian klien, proyek, dan nominalnya.',
        'Anda juga bisa membuka Keuangan Bisnis > Piutang / Tagihan untuk mencatat pembayaran termin.',
        'Bila AI menyiapkan draf pesan penagihan, draf tersebut tetap menunggu persetujuan Anda sebelum dikirim.',
      ],
      sourceLabel: 'Panduan Peran Keuangan & Piutang',
      sourcePath: 'docs/finance/USER-GUIDE-ROLES.md',
      updatedAt: updatedDate,
      canAutomate: true,
      automatePrompt: 'Buatkan tabel piutang jatuh tempo organisasi saya',
    },
    {
      id: 'kb-finance-close-forecast',
      title: hasChecklist6
        ? 'Cara Tutup Bulan (6 Checklist Wajib) & Proyeksi Kas 13 Minggu'
        : 'Cara Tutup Bulan & Proyeksi Kas',
      domain: 'Keuangan Bisnis',
      route: '/app/finance-v2',
      keywords: ['tutup bulan', 'laporan bulanan', 'neraca', 'laba rugi', 'arus kas', 'forecast', '13 minggu', 'proyeksi'],
      summary: `${hasForecast13 ? 'Laporan keuangan mencakup proyeksi kas 13 minggu, laba rugi, neraca, serta' : 'Laporan keuangan mencakup'} penguncian bulan atomik setelah 6 checklist tutup bulan terpenuhi.`,
      steps: [
        'Buka Keuangan Bisnis > Laporan untuk melihat Laba/Rugi, Neraca, dan Posisi Kas Proyek.',
        'Pastikan 6 butir checklist tutup bulan beres: bukti nota, rekonsiliasi bank selisih nol, akrual DP, penyusutan, opex, dan nol transaksi perlu-tinjau.',
        'Gunakan Chat untuk meminta grafik arus kas bulan ini agar mudah dipantau sekilas.',
      ],
      sourceLabel: 'Panduan CFO & Tutup Bulan',
      sourcePath: 'docs/finance/USER-GUIDE-ROLES.md',
      updatedAt: updatedDate,
      canAutomate: true,
      automatePrompt: 'Buatkan grafik kas bulan ini',
    },
    {
      id: 'kb-finance-neraca-f1',
      title: 'Cara Membaca Neraca Keuangan Buku Besar F1 & Status Seimbang',
      domain: 'Keuangan Bisnis',
      route: '/app/finance-v2',
      keywords: ['neraca', 'aktiva', 'pasiva', 'aset', 'kewajiban', 'modal', 'seimbang', 'selisih', 'buku besar'],
      summary: 'Neraca Keuangan menampilkan posisi Aktiva (Kas, Piutang, Stok, Properti, Pra-bayar) dan Pasiva (Hutang Dagang/Pajak/Lainnya, Modal, Simpanan, Laba) langsung dari saldo buku besar F1 tanpa angka penyeimbang palsu.',
      steps: [
        'Buka Keuangan Bisnis > Dashboard untuk melihat kartu Aktiva vs Pasiva dan indikator keseimbangan neraca.',
        'Klik baris mana saja di Neraca untuk membuka rincian item dan melompat ke halaman pengelolaannya.',
        'Jika muncul peringatan tidak seimbang, buka tab Laporan atau Lanjutan untuk menjalankan cek kesehatan dan rekonsiliasi.',
      ],
      sourceLabel: 'Dokumentasi Wiring Keuangan Bisnis',
      sourcePath: 'docs/finance/BIZFINANCE-WIRING.md',
      updatedAt: updatedDate,
      canAutomate: true,
      automatePrompt: 'Tampilkan posisi neraca keuangan bisnis saya',
    },
    {
      id: 'kb-finance-transaksi-grid',
      title: 'Cara Memakai Grid Transaksi, Draft, Impor Excel & Jurnal Pembalik',
      domain: 'Keuangan Bisnis',
      route: '/app/finance-v2/bisnis/transaksi',
      keywords: ['grid transaksi', 'draft', 'posting draft', 'jurnal pembalik', 'balik jurnal', 'excel', 'xlsx', 'impor transaksi'],
      summary: 'Baris transaksi yang sudah terposting bersifat final (tidak bisa diedit langsung demi integritas audit). Transaksi baru atau impor Excel masuk sebagai Draft dulu sebelum diposting, dan koreksi memakai Jurnal Pembalik.',
      steps: [
        'Buka Keuangan Bisnis > Transaksi untuk menambah baris cepat, membuka Form Detail, atau mengimpor file Excel (.xlsx/.csv).',
        'Edit baris Draft langsung di tabel lalu klik Posting Draft untuk memposting ke buku besar F1.',
        'Untuk membatalkan transaksi manual atau transfer yang sudah terposting, pilih barisnya lalu klik Balik Jurnal (Jurnal Pembalik).',
      ],
      sourceLabel: 'Dokumentasi Wiring Keuangan Bisnis',
      sourcePath: 'docs/finance/BIZFINANCE-WIRING.md',
      updatedAt: updatedDate,
      canAutomate: false,
    },
    {
      id: 'kb-finance-kas-transfer',
      title: 'Cara Mengelola Kas Bisnis, Kas Proyek, Transfer & Tutup Keuangan Proyek',
      domain: 'Keuangan Bisnis',
      route: '/app/finance-v2/bisnis/kas',
      keywords: ['kas bisnis', 'kas proyek', 'transfer antar kas', 'tutup proyek', 'selesaikan project', 'saldo awal kas', 'mutasi kas'],
      summary: 'Kas dipisah antara Kas Bisnis umum dan Kas Proyek khusus per proyek. Anda bisa mencatat saldo awal, transfer antar kas, melihat mutasi, dan menutup keuangan proyek secara atomik.',
      steps: [
        'Buka Keuangan Bisnis > Kas untuk membuat akun kas baru, mencatat mutasi masuk/keluar, atau melakukan Transfer Antar Kas.',
        'Kas Proyek terhubung langsung ke pemasukan termin dan realisasi biaya proyek terkait.',
        'Saat proyek selesai dan seluruh piutang/hutang/retensi proyek beres, klik Selesai untuk mentransfer sisa kas proyek ke kas bisnis.',
      ],
      sourceLabel: 'Dokumentasi Wiring Keuangan Bisnis',
      sourcePath: 'docs/finance/BIZFINANCE-WIRING.md',
      updatedAt: updatedDate,
      canAutomate: true,
      automatePrompt: 'Tampilkan daftar akun kas dan saldonya',
    },
    {
      id: 'kb-finance-aset-stok-prabayar',
      title: 'Cara Mengelola Stok Bahan, Aset Tetap (Penyusutan) & Biaya Pra-Bayar',
      domain: 'Keuangan Bisnis',
      route: '/app/finance-v2/bisnis/aset',
      keywords: ['stok', 'stok bahan', 'stok minimum', 'aset tetap', 'properti', 'penyusutan', 'depresiasi', 'pra bayar', 'prabayar', 'amortisasi'],
      summary: 'Menu Aset menyatukan pemantauan stok material (dengan peringatan stok minimum), aset tetap/peralatan beserta penyusutan garis lurus, dan biaya pra-bayar (sewa/asuransi) yang menyusut per hari.',
      steps: [
        'Buka Keuangan Bisnis > Aset lalu pilih tab Stok Bahan, Properti & Peralatan, atau Pra Bayar.',
        'Catat pembelian atau pemakaian stok agar nilai persediaan di neraca otomatis terbarui.',
        'Untuk penyusutan bulanan atau amortisasi berkala penuh, gunakan juga menu Suite Klasik > Aset.',
      ],
      sourceLabel: 'Dokumentasi Wiring Keuangan Bisnis',
      sourcePath: 'docs/finance/BIZFINANCE-WIRING.md',
      updatedAt: updatedDate,
      canAutomate: true,
      automatePrompt: 'Cek status stok bahan, aset tetap, dan pra-bayar',
    },
    {
      id: 'kb-finance-budget-opex',
      title: 'Cara Menyusun Budgeting Operasional Bulanan & Template Anggaran',
      domain: 'Keuangan Bisnis',
      route: '/app/finance-v2/bisnis/operasional',
      keywords: ['budgeting', 'budget operasional', 'anggaran operasional', 'pos biaya', 'realisasi opex', 'template budget', 'over budget'],
      summary: 'Menu Budgeting memantau anggaran vs realisasi biaya operasional bulanan (gaji, listrik, sewa, transport) dan menyediakan template bulanan agar penyusunan bulan berikutnya lebih cepat.',
      steps: [
        'Buka Keuangan Bisnis > Budgeting, pilih bulan, lalu klik Tambah Pos untuk menetapkan anggaran kategori biaya.',
        'Klik Catat Realisasi pada pos terkait saat ada pengeluaran operasional dari kas.',
        'Gunakan Simpan Template untuk menyimpan struktur pos anggaran agar bisa diterapkan ulang bulan berikutnya.',
      ],
      sourceLabel: 'Dokumentasi Wiring Keuangan Bisnis',
      sourcePath: 'docs/finance/BIZFINANCE-WIRING.md',
      updatedAt: updatedDate,
      canAutomate: true,
      automatePrompt: 'Cek realisasi budget operasional bulan ini',
    },
    {
      id: 'kb-finance-tax-center',
      title: 'Cara Memantau Tax Center, Estimasi PPh Final 0,5% & Batas PKP UMKM',
      domain: 'Keuangan Bisnis',
      route: '/app/finance-v2/bisnis/tax-center',
      keywords: ['pajak', 'tax center', 'pph final', '0,5%', 'pph 21', 'pph 23', 'pph 4(2)', 'pkp', '4.8 miliar', 'spt', 'npwp'],
      summary: 'Tax Center menghitung estimasi otomatis PPh Final 0,5% dari omzet akrual bulanan, memantau batas omzet UMKM Rp 4,8 Miliar, dan menampilkan kewajiban hutang pajak yang tercatat.',
      steps: [
        'Buka Keuangan Bisnis > Pajak (Tax Center) untuk melihat estimasi PPh Final 0,5%, kalender deadline, dan persentase terhadap batas PKP.',
        'Catat kewajiban PPh 21, PPh 23, atau PPh 4(2) di menu Piutang & Hutang (jenis Hutang Pajak) agar muncul otomatis dan bisa disetor dari kas.',
      ],
      sourceLabel: 'Dokumentasi Wiring Keuangan Bisnis',
      sourcePath: 'docs/finance/BIZFINANCE-WIRING.md',
      updatedAt: updatedDate,
      canAutomate: true,
      automatePrompt: 'Cek estimasi pajak dan PPh Final bulan ini',
    },
    {
      id: 'kb-finance-investor-analisa',
      title: 'Cara Mengelola Investor, Bagi Hasil Dividen & Analisa Usaha',
      domain: 'Keuangan Bisnis',
      route: '/app/finance-v2/bisnis/investor',
      keywords: ['investor', 'modal investor', 'bagi hasil', 'dividen', 'analisa usaha', 'business plan', 'swot', 'simulator skenario'],
      summary: 'Menu Investor mencatat setoran modal dan menghitung estimasi bagi hasil dari laba berjalan, sedangkan menu Analisa Usaha membantu menyusun Business Plan 7 langkah, SWOT, dan simulasi skenario profit.',
      steps: [
        'Buka Keuangan Bisnis > Investor untuk menambah investor, persentase bagi hasil, dan mencatat pembayaran dividen resmi ke buku besar.',
        'Buka Keuangan Bisnis > Analisa untuk menjalankan simulator what-if omzet/HPP/biaya dan menyusun rencana bisnis.',
      ],
      sourceLabel: 'Dokumentasi Wiring Keuangan Bisnis',
      sourcePath: 'docs/finance/BIZFINANCE-WIRING.md',
      updatedAt: updatedDate,
      canAutomate: true,
      automatePrompt: 'Analisa kesehatan keuangan bisnis saya',
    },
    {
      id: 'kb-telegram-setup',
      title: 'Cara Menghubungkan Bot Telegram untuk Laporan & Pengingat Lapangan',
      domain: 'Koordinasi & Kanal',
      route: '/app?tab=settings&st=koordinasi',
      keywords: ['telegram', 'bot', 'notifikasi pagi', 'laporan pagi', 'koordinasi', 'grup mandor'],
      summary: 'Bot Telegram membantu mandor mengirim progres lapangan dan memberi ringkasan pagi kepada pemilik setelah ditautkan di Pengaturan > Koordinasi.',
      steps: [
        'Buka Pengaturan > Koordinasi AI & Tim.',
        'Ikuti tombol Tautkan Akun Telegram untuk menghubungkan chat Telegram Anda dengan organisasi.',
        'Pesan keluar ke klien tidak pernah dikirim otomatis tanpa persetujuan pemilik.',
      ],
      sourceLabel: 'Panduan Koordinasi & Modul 08',
      sourcePath: 'docs/readiness/modules/08-agen-manajer-otonom.md',
      updatedAt: updatedDate,
      canAutomate: false,
    },
    {
      id: 'kb-ai-scan-undo',
      title: 'Cara Memakai Scan Kesehatan Bisnis, Menyetujui AI & Membatalkan (Undo)',
      domain: 'Pusat Chat AI',
      route: '/app/chat',
      keywords: ['scan', 'kesehatan bisnis', 'perbaiki', 'setuju', 'selalu setuju', 'undo', 'batalkan', 'urungkan', 'perintah ai', '@', 'mention'],
      summary: `AI memeriksa kesehatan data usaha secara otomatis, merapikan hal aman setelah Anda menekan Perbaiki, meminta izin untuk keputusan penting, dan menyediakan tombol Undo 7 hari.${mod08 ? ' Semua aksi berisiko keuangan tetap wajib izin pemilik setiap kali.' : ''}`,
      steps: [
        'Tekan "Scan & perbaiki" di kartu Kesehatan Bisnis pada Dashboard (atau ketik /scan di Chat).',
        'Tekan tombol Perbaiki agar AI membereskan hal aman di latar belakang, lalu pilih Setuju, Tambah perintah, atau Tunda pada kartu keputusan yang tersisa.',
        'Gunakan @ di kotak ketik untuk menunjuk proyek, barang, transaksi, atau karyawan tertentu; tekan Urungkan (Undo) di kartu hasil jika ingin mengembalikan perubahan.',
      ],
      sourceLabel: 'Panduan Chat Pusat Kerja AI (Fase G)',
      sourcePath: 'data/readiness/froyek-readiness.json',
      updatedAt: updatedDate,
      canAutomate: true,
      automatePrompt: 'Scan kesehatan bisnis saya sekarang',
    },
    {
      id: 'kb-pricing-upgrade',
      title: 'Informasi Paket Langganan Froyek Standard vs Pro & Pembayaran',
      domain: 'Paket & Pembayaran',
      route: '/app?tab=settings&st=pricelist',
      keywords: ['paket', 'harga', 'upgrade', 'pro', 'standard', 'langganan', 'bayar', 'qris', 'tagihan froyek'],
      summary: 'Paket dapat ditinjau dan di-upgrade langsung dari menu Pengaturan > Pricelist dengan pembayaran QRIS, Virtual Account, atau kartu.',
      steps: [
        'Buka Pengaturan > Pricelist untuk membandingkan fitur paket yang sedang aktif dan pilihan upgrade.',
        'Pilih paket yang sesuai jumlah proyek dan anggota tim Anda, lalu selesaikan pembayaran otomatis.',
      ],
      sourceLabel: 'Panduan Layanan & Bantuan CS',
      sourcePath: 'apps/web/src/services/customerSupportService.ts',
      updatedAt: updatedDate,
      canAutomate: false,
    },
    {
      id: 'kb-cs-whatsapp',
      title: 'Cara Menghubungi Admin CS Manusia Froyek (WhatsApp Resmi)',
      domain: 'Bantuan Admin CS',
      route: '/app/chat',
      keywords: ['whatsapp', 'wa', 'admin cs', 'cs', 'customer service', 'bantuan manusia', 'mbak esti', 'hubungi'],
      summary: 'Untuk bantuan akun, kendala pembayaran, atau konsultasi langsung dengan tim dukungan Froyek, hubungi WhatsApp resmi Admin CS di 082112345163.',
      steps: [
        'Hubungi WhatsApp resmi Admin CS Froyek di 082112345163 (setiap hari 08.00–21.00 WIB).',
        'Sertakan nama usaha atau email akun agar tim kami lebih cepat membantu.',
      ],
      sourceLabel: 'Kontak Resmi Bantuan CS',
      sourcePath: 'apps/web/src/services/customerSupportService.ts',
      updatedAt: updatedDate,
      canAutomate: false,
    },
    {
      id: 'kb-master-materials',
      title: 'Cara Mengelola Database Barang, Material & Kontak Pihak (Klien/Supplier)',
      domain: 'Master Data',
      route: '/app/database',
      keywords: ['database', 'master', 'barang', 'material', 'harga bahan', 'supplier', 'pemasok', 'klien', 'pihak', 'vendor', 'pricelist'],
      summary: 'Daftar barang, harga satuan material, klien, dan pemasok tersimpan rapi di menu Database Master dan bisa dipanggil langsung lewat @ di Chat.',
      steps: [
        'Buka menu Database Master untuk menambah atau memperbarui daftar material, harga pokok, serta kontak klien dan supplier.',
        'Di Chat AI, ketik @ diikuti nama barang atau pihak agar jawaban serta perhitungan AI merujuk data terbaru.',
      ],
      sourceLabel: 'Panduan Fondasi Data Master',
      sourcePath: 'docs/readiness/modules/07-fondasi-data-infrastruktur.md',
      updatedAt: updatedDate,
      canAutomate: false,
    },
    {
      id: 'kb-ahsp-import',
      title: 'Cara Impor & Verifikasi Katalog AHSP (JSON/CSV)',
      domain: 'Estimator & RAB',
      route: '/app/rab/ahsp-import',
      keywords: ['ahsp', 'impor ahsp', 'import ahsp', 'unggah ahsp', 'upload ahsp', 'katalog ahsp', 'se 47', 'verifikasi ahsp'],
      summary: 'Katalog AHSP diimpor dan diverifikasi di halaman Katalog AHSP SE 47/2026 (menu RAB > Katalog AHSP). Fitur impor menerima file JSON atau CSV, bukan Excel langsung — simpan lembar Excel sebagai CSV terlebih dahulu.',
      steps: [
        'Buka RAB lalu pilih Katalog AHSP SE 47/2026 (atau buka /app/rab/ahsp-import).',
        'Klik "Unggah JSON / CSV" dan pilih file berisi baris analisis; jika sumbernya Excel, ekspor dulu lembar kerjanya ke CSV.',
        'Periksa pratinjau dan status verifikasi, lalu klik "Terapkan di RAB" agar harga AHSP terpakai pada estimator.',
      ],
      sourceLabel: 'Halaman Impor Katalog AHSP',
      sourcePath: 'apps/web/src/pages/rab/AhspImport.tsx',
      updatedAt: updatedDate,
      canAutomate: false,
    },
  ];
}

export function renderGeneratedModule() {
  const readiness = readJson('data/readiness/froyek-readiness.json');
  const updatedAt = String(readiness?.updatedAt || '2026-12-08').slice(0, 10);
  const entries = buildKnowledgeEntries();
  return `// FILE INI DIBANGKITKAN OTOMATIS OLEH scripts/sync-app-knowledge.mjs. JANGAN DISUNTING MANUAL.
// Sumber tunggal pengetahuan aplikasi untuk Manajer Umum AI (GM) dan Layanan Pelanggan (CS).

export interface AppKnowledgeEntry {
  id: string;
  title: string;
  domain: string;
  route: string;
  keywords: string[];
  summary: string;
  steps: string[];
  sourceLabel: string;
  sourcePath: string;
  updatedAt: string;
  canAutomate: boolean;
  automatePrompt?: string;
}

export const APP_KB_VERSION = '2026.12.08-g4.v1';
export const APP_KB_UPDATED_AT = ${JSON.stringify(updatedAt)};

export const APP_KNOWLEDGE_ENTRIES: readonly AppKnowledgeEntry[] = ${JSON.stringify(entries, null, 2)} as const;
`;
}

export function main(argv = process.argv.slice(2)) {
  const isCheck = argv.includes('--check');
  const rendered = renderGeneratedModule();
  if (isCheck) {
    if (!fs.existsSync(OUT_FILE)) {
      console.error(`APP_KB_CHECK_FAILED: missing ${OUT_FILE}`);
      process.exit(1);
    }
    const existing = fs.readFileSync(OUT_FILE, 'utf8');
    if (existing !== rendered) {
      console.error('APP_KB_CHECK_FAILED: agent-core/src/appKnowledgeBase.generated.ts is out of date. Run node scripts/sync-app-knowledge.mjs');
      process.exit(1);
    }
    const parsedCount = buildKnowledgeEntries().length;
    console.log(`APP_KB_SYNC_OK version=2026.12.08-g4.v1 entries=${parsedCount}`);
    return;
  }

  fs.writeFileSync(OUT_FILE, rendered, 'utf8');
  console.log(`Generated ${OUT_FILE} (${buildKnowledgeEntries().length} entries)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
