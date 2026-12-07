# FLOW-ONBOARDING — Alur Login Pertama (T8) & Pemandu Rapikan Bisnis

## 1. Alur Login Pertama ("Bu Rina" — Data Masih Kosong, T8)
Ketika jumlah proyek = 0 dan transaksi = 0:
1. Beranda menampilkan kartu **Selamat Datang & Langkah Pertama** (bukan angka nol atau skor 29/100 yang menakutkan):
   - **Langkah 1:** *Buat proyek pertama Anda* (mis. `"Kitchen Set Bu Ani"`). Tombol: **`+ Buat proyek pertama`**.
   - **Langkah 2:** *Catat belanja atau uang masuk pertama* agar arus kas langsung terlihat. Tombol: **`Catat belanja pertama`**.
   - **Langkah 3 (Opsional):** *Undang tim / mandor* jika ada pekerja lapangan.
2. Seluruh kartu kondisi bisnis yang belum memiliki transaksi menampilkan **`"Belum ada data"`** dengan penjelasan singkat mengapa dan satu langkah berikutnya.

---

## 2. Alur Pemandu "Rapikan Bisnis" — Tahap 1 (Rapikan Data Lama)
1. **Ringkasan Masalah (Layar Pembuka Pemandu):**
   - Kalimat utama: *"Saya menemukan **N** hal yang perlu dirapikan: **X** bisa saya rapikan otomatis dengan aman (tidak ada data yang dihapus), dan **Y** butuh jawaban Anda."*
   - Menampilkan Skor Kerapian saat ini (mis. `29/100`) dan estimasi total waktu (`sekitar 6 menit`).
2. **Langkah A — Perbaikan Aman Otomatis (`X` hal):**
   - Pengguna menekan **`Lihat pratinjau & rapikan yang aman`**.
   - Sistem menjalankan **Dry-Run** (read-only) dan menampilkan tabel **Sebelum -> Sesudah** untuk setiap item (mis. `Tanggal 20266-07-25 -> ditandai perlu cek 2026-07-25`, `9 pekerjaan tanpa bobot -> bobot dibagi merata`, `2 baris kembar identik -> ditandai duplikat (tetap tersimpan, tidak dihapus)`).
   - Pengguna menekan **`Terapkan X perbaikan aman`**.
   - Sistem menyimpan `CleanupBatchRecord` (`beforeSnapshot`, `afterSnapshot`, pelaku, waktu, alasan), menaikkan skor kerapian langsung, dan menampilkan tombol **`Batalkan semua (Undo)`**.
3. **Langkah B — Pertanyaan 1 per Layar (`Y` hal):**
   - Tampil **1 pertanyaan** dengan konteks jelas (nama proyek/catatan, nominal tepat, tanggal).
   - Indikator progres jelas: **`Pertanyaan 3 dari 12 · sekitar 5 menit lagi`**.
   - Pilihan jawaban paling masuk akal **sudah terpilih otomatis** (tebakan terbaik), misalnya:
     - Untuk proyek `Selesai` berprogres `0%`: *(Terpilih)* `"Ya, sudah selesai 100%"` | `"Belum selesai, ubah ke berjalan"` | **`Nanti`**.
     - Untuk catatan `WORKSHOP : Galvanis...` di tabel Piutang: *(Terpilih)* `"Ini belanja/catatan internal (bukan tagihan klien)"` | `"Ini memang tagihan klien, pertahankan"` | **`Nanti`**.
   - Setiap jawaban langsung menyimpan snapshot `before/after` dan **menaikkan skor kerapian secara langsung** di layar.

---

## 3. Alur Jaga Data Baru — Tahap 2 (Operasional Harian)
1. **Ringkasan Pagi (`MorningCheckInCard`):**
   - Muncul maksimal **1 kali per hari** dengan maksimal **3 pertanyaan ringan** (mis. proyek yang baru dibuat tanpa rincian anggaran -> tawarkan `"Buat rincian biaya"`, belanja tanpa proyek -> tawarkan pilih proyek).
   - Memiliki tombol **`Ingatkan besok`** (snooze 24 jam) dan **`Jangan tanya lagi hari ini`** (batas harian agar tidak spam).
2. **Validasi Lembut Saat Input:**
   - Saat mencatat belanja lewat `QuickExpenseModal`: memberi saran lembut jika nominal 0 atau melebihi rata-rata wajar (mis. salah ketik nol `50000000` vs `50000`), tanpa memblokir secara kasar.
   - Saat membuat proyek baru tanpa rincian biaya: menawarkan 1 klik `"Tambahkan rincian anggaran sekarang?"`.
