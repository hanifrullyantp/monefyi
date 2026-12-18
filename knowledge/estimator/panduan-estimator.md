---
id: panduan-estimator
judul: "Panduan Lengkap Froyek Estimator: Hitung HPP, RAB, PDF Berlogo, hingga Konversi Proyek"
modul: estimator
jenis: cara_pakai
audiens: pengguna_org
sensitivitas: S1
versi: 1
diperbarui: 2026-12-09
sumber_kebenaran:
  - "apps/web/src/pages/estimator/EstimatorGuidePage.tsx"
  - "apps/web/src/pages/estimator/EstimatorRoutes.tsx"
  - "docs/PANDUAN_PENGGUNAAN_ESTIMATOR.md"
  - "agent-core/src/appKnowledgeBase.generated.ts"
status: aktif
pemilik: tim-produk
rute:
  - "/app/estimator"
  - "/app/estimator/new"
  - "/app/estimator/pricelist"
  - "/app/estimator/guide"
kata_kunci:
  - "estimator"
  - "rab"
  - "sph"
  - "hpp"
  - "penawaran harga"
  - "pdf berlogo"
  - "waste material"
  - "konversi proyek"
  - "perangkat aktif"
---

## Cara Menyiapkan Profil Bisnis, Logo, dan Pricelist Estimator

Agar Surat Penawaran Harga (SPH) terlihat profesional dan harga modal selalu akurat, lengkapi identitas usaha dan daftar harga bahan terlebih dahulu.

1. Buka menu **Pengaturan > Organisasi** (atau **Estimator > Pengaturan**) untuk mengunggah logo usaha, menentukan warna tema kop surat, melengkapi alamat, nomor rekening pembayaran DP, dan tanda tangan penanggung jawab.
2. Buka menu **Estimator > Pricelist** untuk meninjau katalog material sipil, interior, baja ringan/kanopi, dan upah tenaga kerja.
3. Klik **Tambah Item Baru** untuk memasukkan atau menyesuaikan harga modal bahan dan upah tukang sesuai harga pasar di daerah Anda.

## Cara Membuat Estimasi Penawaran Baru dan Mengatur Profit serta Waste Material

Froyek Estimator membantu kontraktor, interior, dan bengkel menyusun penawaran dengan perlindungan margin agar tidak rugi di lapangan.

1. Buka menu **Estimator**, lalu klik **Buat Estimasi Baru** (bisa memakai template seperti Kitchen Set, Interior, atau Bangun/Renovasi).
2. Isi judul estimasi, nama klien, nomor WhatsApp klien, alamat proyek, dan masa berlaku penawaran.
3. Tambahkan kategori pekerjaan beserta rincian bahan, upah tukang, dan aksesoris dari pricelist untuk menghitung total modal (HPP) secara otomatis.
4. Aktifkan faktor susut (**Waste Factor**, umumnya 5%–10%) untuk mengantisipasi potongan sisa bahan, lalu atur target margin keuntungan (persentase atau nominal tetap), diskon bila ada negosiasi, dan opsi PPN 11% jika diperlukan.

## Cara Mencetak PDF Berlogo, Mengirim ke WhatsApp, dan Mengubahnya Menjadi Proyek Aktif

Setelah hitungan penawaran selesai dan aman, Anda dapat mengirimkannya ke klien lalu mengubahnya menjadi proyek aktif saat disetujui.

1. Klik ekspor **PDF** untuk mengunduh Surat Penawaran Harga resmi dengan kop surat dan logo usaha Anda sendiri tanpa watermark, atau ekspor ke **Excel** untuk pegangan RAP lapangan.
2. Gunakan tombol kirim **WhatsApp** untuk membuka pesan ringkasan penawaran ke nomor klien (pengiriman tetap Anda tinjau dan tekan kirim sendiri di WhatsApp).
3. Pantau status penawaran di daftar estimasi atau papan Kanban hingga klien sepakat (**Won / Diterima**).
4. Klik **Konversi ke Proyek** agar rincian modal estimasi otomatis dikunci menjadi **RAP** di menu **Proyek** tanpa perlu mengetik ulang.

## Aturan Lisensi Workspace dan Proteksi Satu Perangkat Aktif

Untuk menjaga keamanan data penawaran dan integritas akun, Froyek Estimator menerapkan kebijakan akses dan perangkat sebagai berikut:

1. **Satu Lisensi Satu Pengguna Utama**: Setiap pembelian standar memberikan hak akses untuk satu akun pemilik workspace. Penambahan akun staf atau rekan kerja pada proyek yang sama menggunakan akses tambahan sesuai paket atau lisensi tambahan yang aktif di akun Anda.
2. **Proteksi Satu Perangkat Aktif (Single Device)**: Satu akun login hanya dapat aktif di satu perangkat pada satu waktu.
3. Jika Anda masuk menggunakan HP baru saat masih login di laptop lama, sesi di perangkat lama akan keluar secara otomatis dengan pemberitahuan keamanan; Anda cukup masuk ulang kapan saja saat berpindah perangkat.
4. Panduan interaktif lengkap juga dapat dibuka langsung di dalam aplikasi pada halaman **Estimator > Panduan** (`/app/estimator/guide`).
