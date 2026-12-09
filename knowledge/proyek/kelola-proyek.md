---
id: kelola-proyek
judul: "Cara Membuat Proyek, Mengelola RAP, Jadwal Gantt, Progres, dan Foto Lapangan"
modul: proyek
jenis: cara_pakai
audiens: pengguna_org
sensitivitas: S1
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "apps/web/src/pages/Projects.tsx"
  - "apps/web/src/components/projects/v2/ProjectDetailV2.tsx"
  - "apps/web/src/components/projects/v2/TabV2Progress.tsx"
  - "apps/web/src/pages/WorkerDashboard.tsx"
  - "apps/web/src/pages/DatabaseMaster.tsx"
status: aktif
pemilik: tim-produk
rute:
  - "/app?tab=projects"
  - "/app/database"
kata_kunci:
  - "proyek baru"
  - "buat proyek"
  - "rap"
  - "gantt"
  - "jadwal kerja"
  - "progres"
  - "foto lapangan"
  - "database material"
---

## Cara Membuat Proyek Baru dari Menu Proyek atau Chat AI

Anda dapat membuat proyek baru secara terstruktur melalui halaman **Proyek** maupun langsung lewat **Chat AI** agar rincian pekerjaan dan anggarannya langsung tersusun.

1. Buka menu **Proyek** di navigasi utama, lalu klik tombol **Buat Proyek Baru**.
2. Isi nama proyek, nama klien, lokasi, jenis pekerjaan, serta tanggal mulai dan target selesai proyek.
3. Pilih membuat proyek menggunakan template pekerjaan agar pos anggaran dasar otomatis terisi, atau buat proyek kosong tanpa template.
4. Anda juga bisa mengetik perintah di **Chat AI**, misalnya *"Siapkan draf proyek baru Renovasi Rumah Pak Budi dengan anggaran 150 juta"*, lalu tinjau pratinjaunya sebelum menyetujui.

## Cara Mengelola RAP, Jadwal Gantt, dan Database Material

Pengendalian biaya dan waktu proyek berpusat pada Rencana Anggaran Pelaksanaan (RAP) dan tampilan **Timeline Gantt**.

1. Buka salah satu proyek, lalu masuk ke tab **RAP** untuk menambah, mengubah, atau mengimpor daftar item anggaran biaya per kategori (material, tenaga kerja, peralatan, overhead).
2. Saat mencatat belanja proyek, tautkan pengeluaran ke item RAP yang sesuai agar sistem langsung memantau apakah biaya masih di bawah plafon atau sudah melebihi RAP.
3. Untuk mengatur jadwal dan ketergantungan tugas, aktifkan tampilan **Gantt** di halaman **Proyek** atau tab **Progress** di dalam detail proyek untuk melihat kurva rencana vs realisasi, jalur kritis, serta tugas yang melewati tenggat.
4. Kelola daftar harga bahan pokok serta kontak klien dan supplier di menu **Database** (`/app/database`), lalu panggil dengan `@` di **Chat AI** agar perhitungan selalu memakai harga terbaru.

## Cara Melaporkan Progres Pekerjaan, Foto Bukti, dan Laporan Harian

Pembaruan progres lapangan dapat dilakukan oleh manajer dari detail proyek, oleh tukang/mandor dari tampilan pekerja, atau lewat Bot Telegram.

1. Di detail proyek, buka tab **Progress** untuk memperbarui persentase penyelesaian tiap item pekerjaan dan melihat perbandingan terhadap jadwal rencana.
2. Pada tampilan pekerja (**Home** atau **Todo**), anggota lapangan memilih proyek yang ditugaskan, memperbarui progres pekerjaan, dan melampirkan **foto bukti pekerjaan**.
3. Jika organisasi sudah menautkan **Bot Telegram** di **Pengaturan > Koordinasi AI & Bot Telegram**, mandor bisa mengirim laporan harian beserta foto dari lapangan, dan pemilik bisa meminta pembaruan progres dari **Chat AI**.
4. Semua laporan harian dan ringkasan progres dapat dipantau kembali di tab **Overview** dan **Laporan** pada detail proyek.
