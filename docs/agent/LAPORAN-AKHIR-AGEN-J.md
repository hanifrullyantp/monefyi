# LAPORAN-AKHIR-AGEN-J — Pencatatan Realisasi Proyek & Keuangan via Chat AI Froyek

**Tanggal:** 2026-12-09  
**Branch / Target Rilis:** `feat/fase-j-catat-realisasi` → `main`  
**Org Uji Otomatis:** Demo Mode + Fixture `contoh-whatsapp-30-nov-5-des.txt` (`0` penulisan otomatis pada org `Intero` `072144fe-05e4-45c4-9138-61a62cdb18f8`)

---

## 1. Ringkasan Jujur

Fase J menghadirkan kemampuan mencatat realisasi pengeluaran dari bahasa sehari-hari (ketik 1 baris, tempel daftar bulk WhatsApp, maupun dikte suara Bahasa Indonesia) langsung di Chat AI Froyek, dengan pratinjau tabel/kartu yang bisa diedit, tombol klarifikasi bila ada data kurang, pencocokan RAP & sumber dana hutang pihak, persetujuan bertahap tanpa buntu, dan Undo kelompok penuh.

- **Yang sudah berjalan & terverifikasi kode + tes + migrasi DB + browser Demo:**
  - Parser & pencocok deterministik (`agent-core/src/realization/*`) menghitung pembulatan, proporsi hari antar proyek, normalisasi ucapan Indonesia (`normalizeSpokenIndonesian`), dan pencocokan RAP seluruhnya di kode (nol mengarang nominal dari LLM).
  - Fixture nyata WhatsApp 1 minggu (`29` baris input asli → `31` baris alokasi pratinjau, tepat **Rp 5.890.000**) lolos seluruh invarian wajib.
  - Migrasi SQL [`20261209210000_j_realization_rules_and_batches.sql`](../../my-supabase-project/supabase/migrations/20261209210000_j_realization_rules_and_batches.sql) sudah terpasang di produksi `zzwqfmdyncxbolestkqp` (`rowsecurity = true`, `anon = false`, `get_advisors` `0 ERROR`), Audit Independen menutup seluruh 10 temuan (**`VERDICT: PASS`**), dan gerbang penuh lulus (`tsc --noEmit` `0` error, Vitest `168/168` / `1139/1139` tes, `npm run build` `3829` modul `16,925.73 kB`).
  - Uji keamanan menutup celah kebocoran angka gaji pada peran non-SDM (`worker`/`anon`), menolak prompt injection perusak data, mengunci penulisan ke `Intero` tanpa aksi pemilik UI, dan mendukung idempotensi pengiriman ulang teks yang sama.
  - Uji Penguji Awam pada 5 screenshot Playwright (`1280×800` & `380×812`) menemukan isu dead-end persetujuan sebagian (`sebagian_tercatat`), potongan alasan cek, tanggal ISO, dan kejelasan nominal — seluruhnya sudah diperbaiki dan diverifikasi ulang di browser (`0` overflow, `0` page error).
- **Keterbatasan jujur yang belum diuji live di perangkat pemilik:**
  - Web Speech API (`SpeechRecognition` `id-ID`) diverifikasi di headless Chromium menggunakan simulasi mock `SpeechRecognition` karena headless container tidak memiliki mikrofon fisik; akurasi mikrofon nyata bergantung pada browser Chrome/Edge/Safari perangkat pengguna.
  - Penulisan ke organisasi nyata `Intero` (`072144fe-...`) hanya terjadi ketika pemilik sendiri menekan tombol `Setujui` di sesi login produksi.

---

## 2. Penyebab AI Bingung Sebelumnya (Temuan Audit J0)

Berdasarkan inspeksi di [`docs/agent/J-AUDIT-CATAT-REALISASI.md`](./J-AUDIT-CATAT-REALISASI.md), ada 6 penyebab parser lama (`costParser.ts`, `CommandModal.tsx`, `planner-parse-command`) gagal memahami catatan kontraktor:

1. **Satu baris dipaksa jadi satu proyek tunggal:** Tidak ada mekanisme membagi nominal secara proporsional berdasar hari (`gaji Tyo 4.5 hari Verita, 1 hari kanopi aloevera = 660.000`).
2. **Header tanggal & konteks tidak diwariskan:** Baris `"Senin, 30/11/2026"` dan `"Duit keluar :"` hanya dibaca per baris terpisah sehingga baris di bawahnya kehilangan tanggal.
3. **Salah tafsir keterangan kurung & angka singkat:** `(Indra 100K)` sering terbaca sebagai transaksi kedua Rp 100.000, bukan sumber dana hutang pihak dengan keterangan tambahan untuk ditanyakan.
4. **Prioritas kategori keliru:** `"Tambahan BBM Madil 6 hari"` jatuh ke kategori upah karena ada kata `"hari"`, padahal ini BBM.
5. **Tidak mengenal pencocokan RAP & sumber dana hutang pihak:** Pengeluaran yang dibayar oleh Indra `(Indra)` tidak dihubungkan ke `planner_payables`, dan tidak dibandingkan ke `planner_rap_items`.
6. **Tidak ada pratinjau editable & klarifikasi ber-tombol:** Baris tanpa proyek (`makanan kawan² di lokasi`) langsung gagal atau menebak proyek acak.

---

## 3. Alur Manusia yang Diikuti AI (Acuan `J-ALUR-MANUSIA.md`)

AI memodelkan persis cara pemilik/admin proyek mencatat di UI Proyek (`TabV2Rap.tsx` → `costService.ts`):

1. **Status tercentang RAP tetap turunan realisasi:** `planner_rap_items` **tidak punya** kolom `is_checked` di skema live DB; status tercentang dihitung dari penjumlahan `planner_cost_realizations` yang terhubung ke `rap_item_id`.
2. **Harga berbeda tidak merusak RAP:** Saat realisasi berbeda dari pagu RAP (`engsel 180°` RAP `Rp 200.000` vs realisasi `Rp 215.000`), AI mencatat realisasi `Rp 215.000` dan menampilkan selisih `+Rp 15.000` tanpa mengubah angka RAP.
3. **Item di luar RAP tetap sah sebagai realisasi tanpa RAP:** Ditandai **"Tanpa RAP"** agar mudah ditinjau pemilik.
4. **Hutang pihak menghindari beban kas ganda:** Sumber dana seperti `(Indra)` menautkan atau menawarkan pembuatan `planner_payables` untuk pihak terkait dan mencatat `payment_method = 'payable'`.
5. **Jalur atomik & jurnal otomatis:** Di mode produksi, penulisan tetap lewat `createCostRealization` (`planner_create_cost_realization_atomic` + `postProjectExpenseJournal`), lalu Undo memakai `deleteCostRealization` (`reverseProjectJournal` + soft delete) yang dicatat pada `planner_reversible_actions`.

---

## 4. Hasil Uji Terhadap Data Contoh (`contoh-whatsapp-30-nov-5-des.txt`)

| Skenario Uji | Hasil Terukur | Status |
|---|---|---|
| Total baris sumber & pratinjau | `29` baris masukan → `31` baris alokasi pratinjau | ✅ Lulus |
| Total rupiah pratinjau | Tepat **Rp 5.890.000** (`0` selisih pembulatan) | ✅ Lulus |
| Pembagian gaji Tyo (`660.000`, `4.5 : 1`) | `Verita` = **Rp 540.000** · `kanopi aloevera` = **Rp 120.000** (`upah`) | ✅ Lulus |
| Pembagian BBM Tyo (`65.000`, `5 : 1`) | `Verita` = **Rp 54.167** · `kanopi aloevera` = **Rp 10.833** (`bbm`) | ✅ Lulus |
| Klasifikasi `Tambahan BBM ...` | Seluruh 4 catatan terbaca kategori **`bbm`** (bukan `upah`) | ✅ Lulus |
| Kurung `(Indra)` vs `(Indra 100K)`/`(Indra 100)` | 31 baris bertanda **Hutang: Indra**; 4 baris berketerangan angka ditandai **Perlu dicek** + tombol tanya (tidak membuat transaksi Rp 100.000 kedua) | ✅ Lulus |
| Baris tanpa proyek (`makanan kawan² di lokasi`) | 2 baris dinormalkan identik ke `makanan kawan2 di lokasi`, proyek kosong, muncul tombol pilih proyek (`Verita` / `kanopi aloevera`) | ✅ Lulus |
| Setujui sebagian + selesaikan sisa + Undo | 25 siap dicatat → sisa 6 tetap aktif diklarifikasi → disetujui → Undo memulihkan realisasi ke `0` | ✅ Lulus |
| Idempotensi kirim ulang & deteksi duplikasi | Kirim ulang teks sama diblokir (`duplicateBatch`); baris baru dengan tanggal+nominal+proyek+barang identik ditandai duplikat | ✅ Lulus |
| Keamanan & redaksi SDM gaji | Prompt injection diblokir; peran `worker` mendapat `nominal=0` & `[Catatan gaji terlindungi SDM]`; `Intero` terblokir tanpa konfirmasi UI pemilik | ✅ Lulus |

---

## 5. Aturan Parsing dan Kamus

1. **Header Konteks:** Baris hari/tanggal (`Senin, 30/11/2026`, `d/m/yyyy`) dan `Duit keluar :` / `Proyek : ...` menurunkan tanggal dan proyek ke baris-baris di bawahnya sampai berganti header baru.
2. **Normalisasi Nominal & Lisan (`dictionary.ts`):** Mendukung ribuan bertitik (`215.000`, `1.500`), sufiks `rb`/`ribu`, `jt`/`juta`, `k`/`K` (ditandai untuk cek), angka singkat 3 digit (`100` -> `100.000` perlu cek), dan teks lisan seperti `"seratus dua puluh ribu"` → `120.000` atau `"satu koma lima juta"` → `1.500.000`.
3. **Normalisasi Istilah & Satuan Lokal:** `kawan²` → `kawan2`, `tmbahan` → `tambahan`, serta satuan standar `psg`, `pcs`/`pce` → `pcs`, `mtr` → `m`, `bks`, `kg`, `hari`/`hr` → `hari`, `tube`, `kotak`.
4. **Aturan Kategori & Prioritas:** Kata `bbm`/`bensin`/`solar`/`pertalite` mendahului aturan kata `hari` sehingga `Tambahan BBM ... 5 hari` selalu masuk kategori `bbm`. Koreksi manual di tabel mengusulkan aturan org (`planner_realization_rules`) yang baru aktif jika disetujui pemilik.

---

## 6. Risiko, Keputusan Otonom & Pengamanan

- **Risiko 1 — Akurasi dikte suara lapangan pada logat/kebisingan:** Dimoderasi dengan memasukkan hasil suara ke kotak ketik sebagai teks yang wajib dilihat/diedit pemilik sebelum dikirim, tidak pernah mencatat langsung dari suara.
- **Risiko 2 — Pengiriman ganda akibat salin-tempel ulang chat WhatsApp:** Dimoderasi dua lapis: (a) idempotensi hash batch/subset di `planner_realization_chat_batches`, dan (b) deteksi duplikat per baris berdasar tanggal + nominal + proyek + kemiripan barang.
- **Risiko 3 — Kebocoran nominal upah pekerja ke staf lapangan (`worker`):** Dimoderasi di `matcher.ts` (`canViewSalaryRealization`) dengan memblokir persetujuan sekaligus menolkan nominal & teks gaji sebelum data pratinjau dikembalikan.

---

## 7. 3 Langkah Berikutnya

1. **Uji coba 1 catatan WA nyata oleh pemilik (`08-R6`):** Masuk ke `https://froyek.com/app/chat`, tempel laporan pengeluaran harian nyata pada proyek berjalan, tinjau pratinjau, lalu klik `Setujui` dan uji 1 kali `Undo` jika hanya percobaan.
2. **Tinjau aturan kebiasaan (`planner_realization_rules`):** Saat muncul chip *"Selalu catat X sebagai Kategori Y?"* di pratinjau, setujui istilah lokal tim lapangan Anda agar pengelompokan ke depan makin cepat tanpa input manual.
3. **Integrasi input suara jarak jauh / Telegram:** Gunakan tombol mikrofon Chrome/Safari untuk catatan cepat setelah dari toko bangunan, atau lanjutkan penautan Telegram pemilik (`08-R7`) untuk laporan dua arah.

---

## 8. Panduan Satu Halaman untuk Pemilik

### A. Mengetik Satu Baris Singkat
Tulis langsung nominal, nama barang, jumlah, dan proyek di Chat AI Froyek:
> Contoh: `150.000 edging PVC 20 mtr Verita (Indra)`
- Jika tanggal belum ditulis, AI akan memunculkan tombol **Pakai hari ini** atau **Kemarin** agar tanggal tercatat pasti sebelum tombol **Setujui** aktif.
- `(Indra)` di akhir memberi tahu AI bahwa uangnya berasal dari hutang/talangan ke **Indra**, bukan pengeluaran kas ganda.

### B. Menempel Daftar Bulk dari WhatsApp (Banyak Baris Sekaligus)
1. Salin seluruh pesan laporan pengeluaran (termasuk header tanggal `Senin, 30/11/2026` dan `Duit keluar :`) lalu tempel langsung ke kotak ketik chat dan kirim.
2. AI menampilkan **tabel pratinjau** (di HP otomatis menjadi daftar kartu vertikal agar tidak perlu geser layar):
   - Baris yang butuh perhatian (misalnya belum ada nama proyek seperti `makanan kawan2 di lokasi`, atau ada catatan angka dalam kurung seperti `(Indra 100K)`) muncul sebagai **tombol pilihan cepat** di bagian atas (maksimal 3 pertanyaan per giliran).
   - Anda juga bisa mengedit langsung tanggal, nama barang, proyek, kategori, nominal, maupun beralih antara **Kas ↔ Hutang Pihak** di tiap baris.

### C. Mencatat dengan Suara (Mikrofon)
1. Tekan ikon **Mikrofon** di sebelah kanan kotak ketik (izinkan mikrofon browser bila diminta) dan ucapkan dalam Bahasa Indonesia, misalnya:
   *"seratus dua puluh ribu beli semen proyek verita"*
2. Hasil ucapan langsung dirapikan angkanya (menjadi `120.000 beli semen proyek verita`) dan ditaruh di kotak ketik — **tidak otomatis terkirim atau tercatat**. Periksa sebentar, edit bila ada salah dengar, lalu tekan tombol **Kirim** untuk melihat pratinjau seperti biasa.

### D. Cara Menyetujui & Membatalkan (Undo)
1. Klik **Setujui semua yang siap** untuk mencatat baris-baris yang sudah lengkap ke Proyek & RAP.
2. Jika masih ada baris tersisa yang menunggu pilihan proyek/tanggal (`sebagian tercatat`), pilih tombol klarifikasinya di bagian atas lalu klik **Setujui sisa yang siap** untuk menyelesaikannya.
3. Salah pencet? Klik tombol **Batalkan semua (Undo)** pada banner hijau hasil pencatatan — seluruh realisasi & jurnal pada kelompok tersebut langsung dibatalkan kembali seperti semula.
