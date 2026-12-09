---
id: peran-dan-tutup-bulan
judul: "Panduan Keuangan Bisnis: Neraca, Budgeting, Pajak, Investor, Proyeksi Kas, dan Tutup Bulan"
modul: keuangan
jenis: panduan_fitur
audiens: owner_org
sensitivitas: S2
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "docs/finance/USER-GUIDE-ROLES.md"
  - "docs/finance/BIZFINANCE-WIRING.md"
  - "docs/finance/ACCOUNTING-MODEL.md"
  - "agent-core/src/appKnowledgeBase.generated.ts"
status: aktif
pemilik: tim-produk
rute:
  - "/app/finance-v2"
  - "/app/finance-v2/bisnis/operasional"
  - "/app/finance-v2/bisnis/tax-center"
  - "/app/finance-v2/bisnis/investor"
  - "/app/finance-v2/bisnis/laporan"
  - "/app/finance-v2/bisnis/analisa"
kata_kunci:
  - "neraca"
  - "tutup bulan"
  - "proyeksi kas 13 minggu"
  - "budgeting operasional"
  - "tax center"
  - "pajak pph"
  - "investor dividen"
  - "laporan bulanan"
---

## Cara Membaca Neraca Keuangan dan Status Seimbang

Halaman utama **Keuangan Bisnis** menampilkan posisi **Aktiva** (Kas, Piutang, Stok Bahan, Properti & Peralatan, Biaya Pra-Bayar) dan **Pasiva** (Hutang Dagang, Hutang Pajak, Hutang Lainnya, Modal Disetor, Laba Ditahan, Laba Periode Berjalan) langsung dari buku besar tanpa angka penyeimbang palsu.

1. Buka **Keuangan Bisnis** untuk melihat kartu perbandingan Aktiva vs Pasiva dan indikator keseimbangan neraca.
2. Klik baris mana saja pada neraca untuk melihat rincian pos dan langsung berpindah ke halaman pengelolaannya.
3. Jika muncul penanda tidak seimbang, buka tab **Laporan** atau **Lanjutan** untuk memeriksa jurnal dan rekonsiliasi saldo.
4. Mutasi dan grafik tren di ringkasan Keuangan Bisnis menampilkan hingga 3.000 jurnal terbaru; untuk laporan audit penuh sepanjang sejarah perusahaan, buka **Suite Klasik** lewat tab **Lanjutan**.

## Cara Menyusun Budgeting Operasional, Tax Center, Investor, dan Analisa Usaha

Menu **Keuangan Bisnis** menyediakan halaman khusus untuk mengendalikan biaya rutin kantor, memantau pajak, mengelola investor, dan menyimulasikan skenario usaha.

1. **Budgeting** (`/app/finance-v2/bisnis/operasional`): Pilih bulan berjalan, tekan **Tambah Pos** untuk menetapkan pagu biaya operasional (gaji staf, listrik, sewa workshop, transport), catat realisasinya, dan pakai **Simpan Template** agar bulan berikutnya lebih cepat disusun.
2. **Pajak / Tax Center** (`/app/finance-v2/bisnis/tax-center`): Menampilkan estimasi otomatis PPh Final 0,5% dari omzet akrual bulanan, memantau batas omzet UMKM Rp 4,8 Miliar, dan menampilkan hutang pajak (PPh 21, PPh 23, PPh 4(2)) yang dicatat di **Piutang & Hutang**. Untuk pengaturan tarif pajak perusahaan sesuai profil pajak organisasi, atur di **Suite Klasik**. Semua hitungan pajak berstatus **draf untuk ditinjau konsultan pajak**, bukan nasihat pajak atau hukum berlisensi.
3. **Investor** (`/app/finance-v2/bisnis/investor`): Catat setoran modal investor, persentase bagi hasil, dan pembayaran dividen resmi yang dijaga agar tidak memakan cadangan opex wajib maupun kas minimum.
4. **Analisa** (`/app/finance-v2/bisnis/analisa`): Gunakan simulator skenario omzet/HPP/biaya, analisis SWOT, dan rencana bisnis 7 langkah untuk menguji dampak keputusan sebelum dijalankan (catatan: hasil simulasi analisa usaha bersifat alat bantu input langsung dan tidak disimpan ke database).

## Proyeksi Kas 13 Minggu, Analisis Margin Proyek, dan Tutup Bulan (6 Checklist Wajib)

Untuk menjaga kesehatan kas jangka menengah dan memastikan laporan akhir bulan tidak berubah oleh transaksi bulan berikutnya, gunakan fitur **Penasihat Keuangan** dan **Tutup Bulan**.

1. **Proyeksi Arus Kas 13 Minggu**: Menampilkan proyeksi saldo kas mingguan dalam 3 skenario (**terbaik**, **dasar**, dan **terburuk**) serta menyoroti tanggal paling awal potensi saldo kas menjadi negatif jika pembayaran klien mundur.
2. **Analisis Margin & Perkiraan Biaya Akhir Proyek (EAC)**: Membandingkan RAP dengan realisasi per kategori biaya serta membantu simulasi *what-if* (penundaan bayar klien, ambil proyek baru, atau percepat bayar hutang) dan rekomendasi harga penawaran.
3. **Laporan Direksi & Tutup Bulan**: Buka **Keuangan Bisnis > Laporan** atau **Lanjutan (Suite Klasik)** untuk mengekspor laporan bulanan 1 halaman yang terlindung penguncian periode. Sebelum mengunci bulan, pastikan **6 checklist tutup bulan** beres: kelengkapan nota wajib bukti, rekonsiliasi bank berselisih nol, akrual pendapatan DP telah ditinjau, penyusutan aset tetap sudah diposting, realisasi opex sudah diperiksa, dan nol transaksi yang masih berstatus perlu tinjau.
