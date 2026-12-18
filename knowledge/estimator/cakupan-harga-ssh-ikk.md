---
id: cakupan-harga-ssh-ikk
judul: "Cakupan Referensi Harga Daerah (SSH) dan Indeks Kemahalan Konstruksi (IKK)"
modul: estimator
jenis: kebijakan_batas
audiens: owner_org
sensitivitas: S2
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "docs/audit/rab-92/CAKUPAN-SSH.md"
status: aktif
pemilik: tim-produk
rute:
  - "/app/estimator"
  - "/app/estimator/pricelist"
kata_kunci:
  - "ssh pemda"
  - "ikk bps"
  - "harga material daerah"
  - "referensi harga"
  - "eskalasi harga"
  - "pricelist daerah"
---

## Bagaimana Sistem Menentukan Harga Referensi Material dan Upah Daerah

Agar estimasi RAB tetap jujur dan tidak mengarang harga pasar, engine harga referensi menggunakan hierarki sumber resmi berikut:

1. **Harga SSH / SHS Pemda Lokal**: Jika daerah tersebut memiliki data Standar Satuan Harga (SSH) konstruksi dasar yang telah terverifikasi sumbernya, harga daerah tersebut menjadi acuan utama. Saat ini data SSH dasar tersedia untuk delapan daerah (Kota Semarang, Kota Yogyakarta, Kota Depok, Kab. Bandung, Kota Cimahi, Kota Malang, Kota Pontianak, dan Kota Banjarmasin).
2. **Referensi Nasional dikali IKK BPS 2025**: Untuk kabupaten atau kota di Indonesia yang belum memiliki data SSH konstruksi dasar terpasang (cakupan IKK BPS mencakup seluruh 38 provinsi dan 514 kabupaten/kota), sistem mengalikan median harga referensi nasional dengan Indeks Kemahalan Konstruksi (IKK) BPS setempat serta penyesuaian eskalasi waktu indeks harga bahan bangunan.
3. **Harga Katalog Bawaan**: Komponen pekerjaan yang belum tercakup dalam pemetaan SSH memakai harga standar katalog sebagai nilai awal.

## Batasan Harga Referensi dan Pentingnya Penyesuaian Pricelist Lokal

Pemilik usaha dan estimator perlu memahami batas cakupan harga referensi sebelum mengirim penawaran final ke klien:

1. **Tidak Mengarang Harga Daerah**: Beberapa dokumen peraturan daerah hanya memuat harga kegiatan terpasang atau standar biaya umum non-konstruksi, bukan harga satuan dasar material/upah, sehingga tidak dipaksakan masuk sebagai harga komponen dasar.
2. **Perbedaan Harga Toko Lokal**: Referensi SSH Pemda dan IKK adalah acuan statistik daerah, sehingga harga riil toko bangunan, ongkos kirim ke lokasi proyek terpencil, atau merek spesifikasi khusus tetap dapat berbeda.
3. **Selalu Sesuaikan dengan Pricelist Sendiri**: Untuk penawaran komersial yang mengikat, tinjau kembali harga bahan dan upah di menu **Estimator > Pricelist** atau **Database** agar sesuai dengan harga pemasok lokal Anda sebelum mencetak PDF penawaran.
