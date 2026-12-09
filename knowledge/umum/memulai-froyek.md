---
id: memulai-froyek
judul: "Memulai Menggunakan Froyek: Login, Onboarding, dan Menu Utama"
modul: umum
jenis: cara_pakai
audiens: umum
sensitivitas: S0
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "apps/web/src/components/Layout.tsx"
  - "apps/web/src/pages/onboarding/OwnerWizard.tsx"
  - "apps/web/src/pages/onboarding/MemberWizard.tsx"
  - "apps/web/src/pages/Settings.tsx"
  - "docs/ux/FLOW-ONBOARDING.md"
status: aktif
pemilik: tim-produk
rute:
  - "/login"
  - "/app?tab=home"
  - "/app?tab=settings&st=organisasi"
kata_kunci:
  - "mulai froyek"
  - "login"
  - "onboarding"
  - "daftar akun"
  - "menu utama"
  - "setup awal"
  - "branding logo"
  - "undang tim"
---

## Cara Masuk dan Menyiapkan Workspace Pemilik Usaha

Untuk pemilik usaha yang baru pertama kali memakai Froyek, proses masuk dan penyiapan workspace hanya membutuhkan beberapa menit. Berikut langkah-langkahnya:

1. Buka halaman masuk aplikasi Froyek, lalu masukkan email dan kata sandi akun Anda, atau daftar akun pemilik baru.
2. Pada tahap onboarding pemilik, lengkapi nama perusahaan, pilih warna identitas usaha, dan tentukan zona waktu operasional (WIB, WITA, atau WIT).
3. Pilih halaman tujuan awal setelah selesai, lalu masuk ke menu **Dashboard**.
4. Jika data proyek dan transaksi masih kosong, ikuti kartu langkah pertama di **Dashboard** untuk membuat proyek perdana, mencatat belanja atau uang masuk pertama, serta mengundang anggota tim.

## Cara Anggota Tim atau Mandor Bergabung ke Workspace

Anggota tim, manajer proyek, atau mandor lapangan dapat bergabung ke workspace perusahaan menggunakan tautan atau kode undangan dari pemilik.

1. Pemilik atau manajer membuka menu **HR & Karyawan**, menekan tombol tambah atau undang anggota, lalu memilih peran yang sesuai (Manajer atau Pekerja/Mandor).
2. Anggota membuka tautan undangan atau memasukkan kode undangan saat mendaftar, lalu membuat kata sandi yang memenuhi syarat keamanan (minimal 8 karakter, ada huruf besar, angka, dan simbol).
3. Pada onboarding anggota, isi jabatan, departemen, dan nomor HP (opsional), lalu tinjau ringkasan menu kerja sebelum masuk ke aplikasi.
4. Pekerja lapangan otomatis melihat tampilan khusus pekerja yang berisi **Home**, **Absensi**, **Payroll**, dan **Todo** tanpa akses ke laporan kas rahasia perusahaan.

## Mengenal Menu Utama Aplikasi Froyek

Setelah masuk ke Froyek, navigasi utama tersedia di bilah samping (desktop) atau navigasi bawah (ponsel) sesuai hak akses Anda.

1. **Dashboard**: Menampilkan ringkasan kondisi bisnis, kas 30 hari, progres proyek berjalan, daftar persetujuan, dan kartu kesehatan data usaha.
2. **Proyek**: Tempat mengelola daftar proyek, Rencana Anggaran Pelaksanaan (RAP), jadwal Gantt, progres harian, dan laporan proyek.
3. **Estimator**: Tersedia pada akun berlisensi Estimator untuk menghitung HPP, menyusun RAB penawaran, dan mencetak PDF berlogo usaha.
4. **Keuangan Bisnis**: Pusat pencatatan transaksi buku besar, kas bisnis dan kas proyek, piutang, hutang, aset, stok, pajak, dan laporan bulanan.
5. **HR & Karyawan**: Mengelola daftar anggota, absensi GPS, pengajuan kasbon, dan draf gaji tim.
6. **Pengaturan**: Mengatur profil pribadi, logo usaha, rekening bank, bot Telegram, paket langganan, notifikasi, dan keamanan akun.

## Cara Memasang Logo Usaha, Warna Brand, dan Tautan Bot Telegram

Identitas usaha yang rapi membuat seluruh dokumen penawaran PDF dan koordinasi lapangan siap dipakai sejak hari pertama.

1. Buka menu **Pengaturan**, lalu pilih tab **Organisasi** (khusus pemilik usaha).
2. Unggah gambar logo usaha, lengkapi nama perusahaan, alamat kantor atau workshop, warna identitas, dan nomor rekening pembayaran resmi, lalu simpan perubahan.
3. Untuk laporan lapangan cepat via Telegram, buka menu **Pengaturan**, pilih tab **Koordinasi AI & Bot Telegram**, lalu ikuti panduan menautkan akun Telegram organisasi Anda.
4. Setelah terhubung, mandor dapat mengirim laporan harian lapangan dan pemilik dapat menerima ringkasan pagi, sementara pesan keluar ke klien tetap menunggu izin Anda.
