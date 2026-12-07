# DESIGN-DECISIONS — Rancangan Perbaikan UX & Kebenaran Data (Tahap B)

Dokumen ini mengikat implementasi Tahap C (`B1`–`B8`) agar pemilik usaha awam ("Bu Rina") memahami kondisi usahanya dalam 5 detik dan tidak takut salah menekan tombol.

---

## B1 — Beranda 3 Lapis (Tenang, Terarah, Maksimal 3 Klik)

1. **Header Ringkas + 3 Tombol Aksi Cepat (Paling Atas):**
   - Sapaan bersih tanpa nama terpotong: `"Selamat pagi/siang/sore, <Nama Depan>."` + ringkasan status 1 kalimat (`"Ada X hal yang perlu dicek"` atau `"Usaha Anda berjalan tertib hari ini"`).
   - 3 tombol cepat berlabel hasil:
     1. **`Catat belanja`** -> membuka form belanja 1 layar (`QuickExpenseModal`, T4 selesai <= 2 klik).
     2. **`Siapa belum bayar?`** -> membuka daftar tagihan jatuh tempo + nominal tepat (`UnpaidReceivablesDrawer`, T2 selesai <= 2 klik).
     3. **`Rapikan data bisnis`** -> membuka pemandu `RapikanBisnisWizard` (T6 & B5).
2. **Lapis 1 — "Yang perlu Anda lakukan hari ini":**
   - Maksimal **3 kartu aksi** prioritas tampil langsung; sisanya diringkas dalam tombol `"Lihat X tugas lainnya"`.
   - Kartu ringkas **Rapikan Data Bisnis** (jika skor kerapian < 80 atau ada data lama kotor) langsung menjelaskan: *"Ditemukan N hal yang perlu dirapikan: X bisa dirapikan otomatis dengan aman, Y butuh jawaban Anda."*
3. **Lapis 2 — "Kondisi bisnis" (4 Angka Kunci `<Metric>`):**
   - Kartu 1: **Uang bersih 30 hari** (`cash_net_30d`) — menampilkan Masuk vs Keluar periode **30 hari terakhir** (konsisten 100% dengan grafik!), plus catatan total sejak awal di popover `ⓘ`.
   - Kartu 2: **Proyek berjalan** (`projects_active`) — bertuliskan `"X proyek berjalan dari Y total proyek"` + rata-rata progres khusus proyek yang sedang berjalan (`projects_active_avg_progress`).
   - Kartu 3: **Tagihan belum dibayar** (`receivables_overdue_total`) — jumlah rupiah belum lunas & jumlah catatan; klik langsung membuka daftar pelanggan belum bayar (T2).
   - Kartu 4: **Kehadiran hari ini** (`attendance_today`) — menampilkan `"Belum ada data"` (bukan `0/12`) jika belum ada absensi hari ini.
4. **Lapis 3 — Rincian Dilipat (Collapsible, Tertutup Default):**
   - **Daftar proyek (`X berjalan · Y lainnya`):** menggunakan label **`Kelengkapan data`** (bukan `Akurasi`), sorotan proyek bermasalah di paling atas (T5 <= 2 klik).
   - **Grafik uang masuk & keluar:** selalu memiliki label **sumbu Y nilai Rupiah** dan periode eksplisit (`30 hari terakhir` / `7 hari terakhir`).
   - **Asisten otomatis (6 bidang):** terlipat default, dengan legenda titik warna dan angka berlabel `"X dari Y"` (tanpa persentase misterius).
   - **Riwayat aktivitas & pembatalan:** kalimat manusia, dikelompokkan, tanggal + jam, tombol `"Batalkan"` dengan pratinjau konfirmasi Undo (T7 <= 2 klik).

---

## B2 — Metric Registry & Komponen `<Metric>`
- Setiap angka di Beranda dirender melalui `<Metric id={...} ... />` yang mengambil definisi dari `METRIC_REGISTRY` (`apps/web/src/lib/dashboard/metricRegistry.ts`).
- Setiap kartu `<Metric>` selalu menampilkan:
  1. Nama awam
  2. Nilai terformat jujur (`"Belum ada data"` bila `null`)
  3. Periode eksplisit (`30 hari terakhir`, `Hari ini`, `Saat ini`)
  4. Penanda pembaruan (`Diperbarui baru saja` / `X menit lalu` / penanda `Data lama` bila > 60 menit)
  5. Ikon **`ⓘ`** yang membuka popover **"Dari mana angka ini?"** berisi penjelasan awam, rumus sederhana, sumber tabel, periode, dan catatan kewajaran.
- Build/test gate gagal bila ada metrik Beranda yang tidak terdaftar di `METRIC_REGISTRY`.

---

## B3 — Aturan Angka Jujur & Definisi Ulang "Dampak"
- **Format Rupiah Seragam (`formatHonestIdr`):**
  - `< Rp 1.000.000` -> tampil **penuh** (`Rp 50.000`, `Rp 500.000`, `Rp 850.000`).
  - `Rp 1.000.000 .. Rp 999.999.999` -> tampil **1 desimal jujur** (`1.504.000` -> `Rp 1,5 jt`, BUKAN `Rp 2 jt`).
  - `>= Rp 1.000.000.000` -> tampil **2 desimal** (`Rp 1,25 M`).
  - Pada kartu keputusan/tagihan, selalu tampilkan **nominal tepat penuh** (`Rp 1.504.000`).
- **Penjaga Kewajaran (`checkMetricSanity`):**
  - Jika nilai turunan (mis. total dampak audit) melebihi induknya (total uang masuk sepanjang waktu), komponen `<Metric>` menampilkan peringatan transparan serta memecah rincian per kategori.
- **Deduplikasi "Dampak" (`businessAuditor.ts`):**
  - `totalRupiahImpact` dihitung dari **nilai maksimum per entitas unik** `(entityType, entityId)` — mencegah piutang atau proyek yang sama dihitung 2–3 kali!
  - Rincian dampak dipisahkan jelas: tagihan jatuh tempo, sisa pagu proyek terlambat, selisih biaya vs anggaran, dan catatan tanpa bukti foto (tidak lagi mencampuradukkan biaya tanpa foto struk sebagai "kerugian" bersama saldo akun kas proyek!).

---

## B4 — Prinsip Tidak Takut Salah
Setiap kartu aksi di Lapis 1 WAJIB memiliki 6 unsur:
1. **Judul kalimat awam** + nominal Rupiah tepat.
2. **Alasan mengapa perlu dicek** terlihat langsung (tanpa disembunyikan di accordion).
3. **Lencana tingkat risiko:** `Aman` (hanya catat tugas/draf, tidak mengubah uang/pesan) atau `Perlu dicek` (mengubah angka/jadwal).
4. **Kotak pratinjau `"Yang akan terjadi:"`** — mencantumkan secara tegas `"Tidak mengirim pesan ke pelanggan atau siapa pun"` bila memang tidak mengirim pesan.
5. **Tombol berlabel HASIL konkret:** mis. `"Buat tugas tagih (tidak kirim pesan)"`, `"Catat pengingat jadwal"`, `"Setujui kasbon karyawan"` — **DILARANG** label `"Setujui & Jalankan"`.
6. **Jaminan pembatalan + bantuan:** label `"Bisa dibatalkan kapan saja"` + tombol **`Tidak yakin? Tanya AI`** + **`Lihat rencana`** + **`Nanti`** / **`Tolak`**.

---

## B5 & B6 — Pemandu "Rapikan Bisnis" & Rencana v1 Terpadu
- **Tahap 1 (Rapikan Data Lama):** `RapikanBisnisWizard` menganalisa snapshot bisnis -> membagi menjadi `safeAutoItems` (aman diperbaiki otomatis tanpa menghapus) dan `ownerQuestionItems` (1 pertanyaan per layar dengan jawaban tebakan terbaik terpilih otomatis + tombol `"Nanti"` + progres `"Pertanyaan X dari Y · sekitar Z menit"`). Didahului **dry-run diff** sebelum eksekusi, menyimpan snapshot sebelum/sesudah, skor naik langsung, dan 100% bisa di-Undo.
- **Tahap 2 (Jaga Data Baru):** ringkasan pagi maks **3 pertanyaan**, batas harian anti-spam, tombol snooze `"Ingatkan besok"`, dan validasi lembut saat input data baru.
- **Rencana v1 (`OrchestratorPlanPage` & `PlanExecutionResultPage`):** menyatu dengan komponen yang sudah ada, mengganti istilah teknis `Kelas A/B/C/D` menjadi label awam, dan tidak membuat sistem paralel.

---

## B7 & B8 — Navigasi Bersih, Aksesibilitas & Keadaan Kosong
- Hapus bilah kedua `FROYEK COMMAND OS` & `SUPABASE LIVE` dari Beranda.
- Pindahkan tombol `Keluar` ke menu profil (`Layout.tsx`); satu titik ikon `Pengaturan`; bedakan jelas `Pengingat` (lonceng) vs `Menunggu persetujuan`.
- Teks penting Beranda minimal **`14px`** dengan kontras **WCAG AA (>= 4.5:1)**; hapus huruf kapital monospace abu-abu kecil untuk informasi inti.
- Jika organisasi baru masih kosong (T8), tampilkan kartu **Langkah Pertama** 3 item jelas (Buat proyek pertama -> Isi anggaran -> Catat belanja/uang masuk).
