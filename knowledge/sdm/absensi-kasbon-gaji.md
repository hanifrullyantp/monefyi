---
id: absensi-kasbon-gaji
judul: "Cara Mengelola Karyawan, Absensi GPS, Kasbon, dan Draf Gaji (SDM)"
modul: sdm
jenis: cara_pakai
audiens: pengguna_org
sensitivitas: S1
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "apps/web/src/pages/HrEmployees.tsx"
  - "apps/web/src/pages/WorkerDashboard.tsx"
  - "agent-core/src/hrAgent.ts"
  - "agent-core/src/appKnowledgeBase.generated.ts"
status: aktif
pemilik: tim-produk
rute:
  - "/app?tab=hr"
kata_kunci:
  - "hr karyawan"
  - "undang tim"
  - "absensi gps"
  - "tukang"
  - "mandor"
  - "kasbon"
  - "gaji"
  - "payroll"
---

## Cara Mengundang Karyawan, Mandor, dan Mengatur Peran Tim

Pemilik dan manajer dapat menambahkan seluruh anggota tim ke satu workspace dengan batasan akses yang jelas agar data kas perusahaan tetap aman.

1. Buka menu **HR & Karyawan** di bilah samping, lalu klik tombol **Tambah / Undang Anggota**.
2. Pilih peran yang sesuai: **Manajer** untuk pelaksana yang mengelola proyek dan tim, atau **Pekerja / Mandor** untuk anggota lapangan.
3. Bagikan tautan atau kode undangan ke anggota tim; pekerja otomatis mendapatkan tampilan khusus pekerja (**Home**, **Absensi**, **Payroll**, **Todo**) tanpa akses ke neraca atau kas perusahaan.
4. Pemilik dapat memeriksa permintaan bergabung baru, mencabut undangan yang belum dipakai, mengubah peran anggota, atau meninjau log aktivitas di tab **HR & Karyawan**.

## Cara Menggunakan Absensi GPS Proyek dan Memantau Kejanggalan

Pencatatan kehadiran harian tukang dan staf lapangan menggunakan lokasi proyek dan jam kerja nyata untuk memastikan akurasi perhitungan upah.

1. Anggota lapangan membuka tab **Absensi** pada tampilan pekerja, memilih proyek yang sedang dikerjakan, lalu menekan absen masuk saat tiba di lokasi dan absen keluar saat selesai bekerja.
2. Pemilik atau manajer dapat membuka menu **HR & Karyawan** tab **Absensi** untuk memantau siapa saja yang sudah hadir, jam masuk/keluar, serta pengaturan radius lokasi proyek (bawaan radius geofence 150 meter dengan akurasi GPS tepercaya).
3. Sistem secara otomatis menandai kondisi yang perlu diperiksa pemilik, seperti absensi di luar radius proyek, akurasi GPS rendah, absen tanpa sinyal GPS, lupa absen keluar melewati batas jam kerja, atau pola absensi janggal.
4. Anda juga bisa bertanya langsung di **Chat AI**, misalnya *"cek siapa yang belum absen hari ini"*, untuk melihat ringkasan kehadiran tanpa harus membuka tabel satu per satu.

## Cara Mengajukan dan Menyetujui Kasbon serta Menyusun Draf Gaji

Pengelolaan kasbon pekerja dan perhitungan upah proyek maupun gaji bulanan terintegrasi dengan data kehadiran dan buku besar, namun pencairan akhir tetap menunggu izin pemilik.

1. Pekerja dapat mengajukan kasbon dari tab **Payroll** di tampilan pekerja dengan memasukkan nominal pengajuan (minimal Rp 1.000).
2. Pemilik atau manajer membuka **HR & Karyawan** tab **Payroll** (atau mengetik *"daftar kasbon menunggu"* di **Chat AI**) untuk menyetujui atau menolak pengajuan kasbon yang masuk.
3. Atur tarif upah harian maupun gaji bulanan setiap anggota di **HR & Karyawan**, lalu buat draf penggajian periode berjalan berdasarkan catatan kehadiran yang valid dan potongan kasbon sesuai batas potongan yang diatur.
4. Draf gaji tidak pernah dicairkan secara otomatis oleh AI; pemilik wajib meninjau rincian upah proyek, lembur, dan potongan kasbon sebelum menyetujui pembayaran gaji final.
