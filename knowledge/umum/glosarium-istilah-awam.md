---
id: glosarium-istilah-awam
judul: "Glosarium Istilah Awam Aplikasi Froyek"
modul: umum
jenis: glosarium
audiens: umum
sensitivitas: S0
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "docs/ux/COPY-GLOSSARY.md"
  - "docs/finance/ACCOUNTING-MODEL.md"
  - "apps/web/src/lib/agent/workItemLabels.ts"
status: aktif
pemilik: tim-produk
rute:
  - "/app?tab=home"
  - "/app/finance-v2"
kata_kunci:
  - "glosarium"
  - "istilah"
  - "arti kata"
  - "rab"
  - "rap"
  - "hpp"
  - "opex"
  - "piutang"
  - "retensi"
  - "jurnal pembalik"
---

## Istilah Anggaran, Penawaran, dan Proyek

1. **RAB (Rencana Anggaran Biaya)**: Rincian estimasi harga jual proyek ke klien, mencakup biaya bahan, upah, peralatan, serta margin keuntungan yang ditawarkan dalam Surat Penawaran Harga (SPH).
2. **RAP (Rencana Anggaran Pelaksanaan)**: Plafon modal kerja internal untuk melaksanakan proyek di lapangan setelah penawaran disepakati. Realisasi belanja proyek dibandingkan langsung terhadap RAP agar biaya tidak bocor.
3. **HPP (Harga Pokok Produksi / Biaya Langsung Proyek)**: Seluruh biaya yang keluar langsung untuk mengerjakan proyek tertentu, seperti material bangunan, upah tukang, sewa alat, dan biaya lapangan proyek.
4. **Waste Factor (Faktor Susut)**: Cadangan persentase tambahan pada perhitungan material (misalnya 5% sampai 10%) untuk mengantisipasi sisa potongan kayu, besi, keramik, atau bahan lain yang terbuang saat pemasangan.
5. **Kelengkapan Data Proyek**: Ukuran seberapa lengkap empat catatan dasar sebuah proyek terisi, yaitu rencana biaya (RAP), catatan belanja, laporan harian, dan absensi. Nilai rendah berarti catatan belum lengkap, bukan berarti proyek pasti merugi.

## Istilah Keuangan, Buku Besar, dan Laporan

1. **Opex (Beban Operasional Usaha)**: Biaya rutin menjalankan perusahaan di luar proyek tertentu, misalnya sewa workshop, listrik kantor, gaji staf administrasi, dan internet.
2. **Piutang Usaha & Piutang Retensi**: Piutang Usaha adalah tagihan termin atau pelunasan yang belum dibayar klien. Piutang Retensi adalah bagian nilai proyek yang ditahan klien sebagai jaminan pemeliharaan hingga masa retensi selesai.
3. **Hutang Dagang & Uang Muka Klien**: Hutang Dagang adalah tagihan pembelian bahan atau jasa ke supplier yang belum dibayar. Uang Muka Klien (DP) adalah dana titipan klien di awal sebelum pekerjaan selesai diakui sebagai pendapatan.
4. **Buku Besar & Jurnal Pembalik**: Buku Besar adalah catatan keuangan resmi berpasangan (debit dan kredit seimbang). Karena transaksi yang sudah diposting tidak bisa diubah atau dihapus sembarangan, pembatalan dilakukan dengan **Jurnal Pembalik** agar jejak audit tetap utuh.
5. **Laba Ditahan & Dividen**: Laba Ditahan adalah akumulasi keuntungan bersih dari proyek atau bulan yang sudah ditutup. Dividen adalah pembagian keuntungan kepada pemilik atau investor yang dicatat terpisah dari biaya proyek.

## Istilah Asisten AI dan Kesehatan Bisnis

1. **Prosedur Kerja & Aturan Keamanan**: Panduan langkah baku yang diikuti asisten AI saat membantu tugas tertentu (seperti mencatat biaya atau meninjau proyek berisiko) agar selalu mematuhi batas izin pemilik.
2. **Aman Otomatis vs Butuh Izin Anda**: Perbaikan **aman otomatis** adalah perapian ringan yang tidak menyentuh uang dan bisa dibatalkan (seperti melengkapi bobot pekerjaan yang masih kosong). Aksi **butuh izin Anda** adalah keputusan penting atau terkait uang yang selalu menunggu konfirmasi pemilik.
3. **Bidang Usaha & Penyebab Utama**: Pengelompokan kerja asisten berdasarkan bidang (Keuangan, Proyek, Tim/SDM, Kualitas Data, Pembelian, Layanan Klien) dan ringkasan penyebab utama masalah agar pemilik tidak kewalahan membaca puluhan peringatan yang sama.
4. **Batalkan (Undo)**: Tombol pada kartu hasil tindakan AI atau wizard perapian data untuk mengembalikan catatan ke kondisi semula apabila Anda berubah pikiran.
5. **Belum Ada Data**: Penanda jujur saat suatu catatan (seperti absensi hari ini atau transaksi 30 hari terakhir) memang belum pernah diisi, sehingga tidak dianggap sebagai angka nol atau kegagalan.
