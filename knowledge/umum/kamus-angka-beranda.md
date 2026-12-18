---
id: kamus-angka-beranda
judul: "Arti Angka dan Kartu di Halaman Beranda (Dashboard)"
modul: umum
jenis: panduan_fitur
audiens: pengguna_org
sensitivitas: S1
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "docs/ux/METRIC-REGISTRY.md"
  - "apps/web/src/lib/dashboard/metricRegistry.ts"
  - "apps/web/src/lib/agent/workItemLabels.ts"
status: aktif
pemilik: tim-produk
rute:
  - "/app?tab=home"
kata_kunci:
  - "angka beranda"
  - "dashboard"
  - "uang bersih"
  - "proyek berjalan"
  - "tagihan belum dibayar"
  - "kehadiran tim"
  - "skor kerapian"
  - "kelengkapan data"
---

## Arti Angka Kas 30 Hari dan Seluruh Waktu

Bagian arus kas di **Dashboard** menunjukkan pergerakan uang nyata berdasarkan transaksi yang tercatat di buku besar, sehingga angkanya selalu sama dengan grafik kas 30 hari.

1. **Uang masuk (30 hari)**: Total seluruh penerimaan proyek (seperti DP, termin, dan pelunasan klien) yang tercatat masuk dalam 30 hari terakhir.
2. **Uang keluar (30 hari)**: Gabungan seluruh biaya realisasi proyek dan beban operasional usaha (Opex) dalam 30 hari terakhir.
3. **Uang bersih 30 hari**: Selisih antara uang masuk 30 hari dan uang keluar 30 hari. Jika belum ada transaksi dalam 30 hari terakhir, nilainya tampil `Rp 0` dengan keterangan belum ada transaksi.
4. **Total uang masuk (sejak awal)** dan **Total uang keluar (sejak awal)**: Akumulasi pemasukan dan pengeluaran sejak proyek pertama dicatat, dipakai sebagai pembanding kewajaran skala usaha.

## Arti Angka Proyek Berjalan, Tagihan, dan Kehadiran Tim

Kartu ringkasan operasional di **Dashboard** dirancang dengan bahasa awam agar pemilik langsung memahami kondisi harian tanpa salah tafsir.

1. **Proyek berjalan**: Jumlah proyek berstatus aktif dibandingkan total seluruh proyek (misalnya `3 proyek berjalan dari 17 total proyek`). Jika belum ada proyek sama sekali, kartu menampilkan `"Belum ada data"`.
2. **Rata-rata progres proyek berjalan**: Rata-rata persentase penyelesaian khusus untuk proyek yang sedang aktif saja (proyek selesai atau diarsipkan tidak ikut dihitung).
3. **Tagihan belum dibayar**: Total sisa piutang yang belum lunas hingga hari ini beserta jumlah catatan tagihannya. Jika semua tagihan sudah lunas, tampil `Rp 0` dengan keterangan `"Semua tagihan lunas"`.
4. **Kehadiran tim hari ini**: Perbandingan anggota yang sudah absen masuk hari ini terhadap jumlah anggota aktif. Bila hari ini belum ada absensi sama sekali, sistem menampilkan `"Belum ada data"` (bukan `0/12`) beserta tanggal absensi terakhir agar tidak disalahartikan semua karyawan bolos.

## Arti Skor Kerapian Data, Nilai Data Dicek, dan Persetujuan

Kartu tata kelola membantu pemilik mengetahui apakah pembukuan dan administrasi lapangan sudah rapi serta hal apa yang menunggu keputusan.

1. **Menunggu persetujuan Anda**: Jumlah total item yang membutuhkan keputusan pemilik saat ini, meliputi usulan tindakan asisten, pengajuan kasbon yang menunggu, pengingat keuangan, dan proyek berisiko.
2. **Skor kerapian data**: Nilai 0 sampai 100 dari hasil pemindaian kesehatan data bisnis lintas bidang yang aktif. Jika seluruh bidang belum memiliki data untuk dipindai, skor tampil `"Belum ada data"`, bukan nilai palsu.
3. **Nilai data yang perlu dicek**: Total nilai rupiah dari temuan data yang perlu diperiksa (sudah dibersihkan dari penghitungan ganda bila satu transaksi terkena lebih dari satu pemeriksaan). Nilai ini **bukan otomatis kerugian usaha**, karena mencakup nota yang belum difoto, tagihan yang masih bisa ditagih, atau plafon anggaran proyek.
4. **Kelengkapan data proyek**: Persentase berapa dari empat catatan wajib proyek yang sudah terisi (rencana biaya, catatan belanja, laporan harian, dan absensi).
