# COPY-GLOSSARY — Kamus Bahasa Awam & Daftar Kata Terlarang Beranda

## 1. Kamus Istilah Teknis → Bahasa Awam

| Istilah Lama (Teknis / Membingungkan) | Bahasa Awam Baru di Froyek | Penjelasan Singkat untuk Pemilik |
|---|---|---|
| `FROYEK COMMAND OS` | *(dihapus dari Beranda)* | Tidak perlu judul sistem teknis di layar utama. |
| `SUPABASE LIVE · TERSINKRON` | `Data tersimpan otomatis` (atau di bar halus bila bermasalah) | Pengguna cukup tahu datanya aman tersimpan. |
| `Akurasi 25%` / `Akurasi data` | `Kelengkapan data (1 dari 4 terisi)` | Bukan benar/salah, melainkan kelengkapan 4 catatan: rencana biaya, belanja, laporan harian, absensi. |
| `Proyek aktif 3/17` | `3 proyek berjalan dari 17 total proyek` | Menghindari salah baca seolah-olah progres `3/17`. |
| `SDM hadir 0/12` (saat absensi kosong) | `Belum ada data absensi hari ini` | Membedakan "tidak ada catatan" dari "semua karyawan tidak hadir". |
| `Setujui & Jalankan` | Label hasil konkret, mis. `Buat tugas tagih (tidak kirim pesan)` | Pengguna tahu persis efek menekan tombol sebelum mengeklik. |
| `DRAF aman (belum ada pesan terkirim)` | `Aman · Hanya membuat tugas internal (tidak mengirim pesan ke pelanggan)` | Menghapus istilah `DRAF` dan menyatakannya sebagai jaminan. |
| `SOP` / `SOP guardrail` | `Prosedur kerja` / `Aturan keamanan` | Bahasa sehari-hari pemilik workshop. |
| `Domain` | `Bidang usaha` (Keuangan, Proyek, Tim, dll.) | Bahasa bisnis umum. |
| `Akar masalah` | `Penyebab utama` | Lebih ringan dan langsung dipahami. |
| `Kelas A / B / C / D` | `Aman otomatis` / `Butuh izin Anda` / `Perlu dicek manual` / `Keterbatasan aplikasi` | Tanpa kode kelas huruf yang membingungkan. |
| `buat_tugas_tindak_lanjut` (dan `snake_case`) | `Membuat tugas tindak lanjut tagihan` | Semua kode fungsi diterjemahkan ke kalimat manusia. |
| `project_income_create` | `Mencatat uang masuk proyek` | Kalimat manusia untuk riwayat aktivitas. |
| `project_transfer_create` | `Memindahkan saldo antar proyek` | Kalimat manusia untuk riwayat aktivitas. |
| `Undo` | `Batalkan` (dengan pratinjau apa yang dikembalikan) | Jelas dan aman dari salah tekan. |
| `perlu_data` | `Belum ada data` | Tidak menampilkan pengenal kode teknis ke layar. |
| `INTERO` (kapital mentah) | Nama usaha rapi (`Intero`, atau nama sesuai profil) | Tidak teriak dengan huruf kapital semua. |
| `L0 / L1 / L2 / L3` | `Hanya pantau` / `Tunggu izin Anda` / `Otomatis hal kecil` / `Jalan otomatis` | Dipakai bila pengaturan asisten dibuka. |
| `Data Kerapian Bisnis` | `Kerapian data usaha` | Kalimat natural bahasa Indonesia. |

---

## 2. Daftar Kata / Pola Terlarang di Beranda (`ux-jargon-lint`)

Seluruh string tampilan Beranda (`HeroSection`, `Dashboard` tab ringkasan, `SafeDecisionCard`, `Metric`, `ProjectPortfolioCard`, `Workspace` Beranda, `NotificationAiCard` compact) **DILARANG** mengandung teks berikut (diuji otomatis oleh `scripts/ux-jargon-lint.mjs`):
1. `FROYEK COMMAND OS`
2. `SUPABASE LIVE`
3. `Setujui & Jalankan`
4. `Akurasi ` *(sebagai label kelengkapan proyek)*
5. `akar masalah`
6. `buat_tugas_tindak_lanjut` / `project_income_create` / `project_transfer_create` / `compensation_upsert`
7. `perlu_data` *(literal kode dengan garis bawah di teks tampilan)*
8. `\bSOP\b` *(di tampilan utama Beranda; ganti dengan `prosedur kerja` / `aturan`)*
9. `\bDRAF\b` *(di tampilan utama Beranda; ganti dengan `usulan` / `rencana tugas`)*
10. `Kelas A` / `Kelas B` / `Kelas C` / `Kelas D` *(di tampilan utama Beranda)*
