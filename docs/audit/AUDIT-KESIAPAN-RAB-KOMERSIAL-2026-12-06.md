# Audit Ulang Fitur RAB, Evaluasi Kesiapan Jual & Roadmap Menembus >90/100

- **Tanggal Audit:** `2026-12-06`
- **Basis Kode:** `origin/main` (`13bf85cd`) + paket penyempurnaan kesiapan komersial (`feat/rab-audit-commercial-readiness`)
- **Lingkup:** Engine deterministik (`modul-rab-arena/`), alur RAB → Penawaran (`apps/web/src/pages/rab/`, `apps/web/src/services/rabService.ts`, `EstimatorForm.tsx`), data harga daerah `2026-Q4` (`data/harga/2026-Q4/`), database live Supabase (`zzwqfmdyncxbolestkqp`), dan ekosistem 7 modul Froyek.com (`data/readiness/froyek-readiness.json`).

---

## 1. Ringkasan Nilai Jujur Saat Ini (`2026-12-06`)

| Dimensi / Modul | Skor Efektif | Skor Mentah (Raw) | Status | Penjelasan Jujur |
|---|---:|---:|---|---|
| **Modul 03 · Engine RAB & AHSP** | **52 / 100** | **80 / 100** *(naik dari 71)* | `INDIKATIF_BETA` | Logika deterministik, SE 47 v2.1, struktur per elemen, SMKK, profil komersial UI, *Harga Saya*, & tabel DB + RLS live sudah siap. Nilai efektif masih ditahan oleh `2` blocker `KRITIS`: `03-R1` & `03-R4`. |
| **Modul 04 · Estimator & Penawaran** | **88 / 100** *(naik dari 82)* | **88 / 100** | `SIAP_PAKAI` | **`04-R2` DITUTUP:** Penawaran yang dibuat dari RAB kini otomatis membawa profil komersial, PPN, overhead/profit, serta banner & catatan `[PERINGATAN INDIKATIF RAB]`. |
| **Backtest Terukur (`2026-12-02-faseFG`)** | **27,54 / 100** | — | `BELUM T1` | Split `uji` (`n = 6`): median selisih total `19,14%`, cakupan P10–P90 `50%`, subset `rab_ahsp` median `10,6%` (`50% ≤ 10%`). |
| **Keseluruhan Ekosistem Froyek (7 Modul)** | **76 / 100** | **83 / 100** | `BETA_TERKENDALI` | Seluruh 4 domain produksi LIVE (`HTTP 200`); `3` blocker `KRITIS` tersisa (`03-R1`, `03-R4`, `07-R2`). |

> [!IMPORTANT]
> Secara hukum perhitungan (`AGENTS.md`: `>= 2` blocker `KRITIS` dibatasi maks `52/100`), skor efektif Modul `03` **tidak boleh** dinaikkan ke `>80` atau `>90` sebelum blocker data nyata (`03-R1` dan `03-R4`) benar-benar tertutup dengan bukti terukur.

---

## 2. Evaluasi Kesiapan Jual & Pemakaian (`Go-to-Market Matrix`)

### A. Sudah Layak Dijual & Dipakai Sekarang
1. **Produk Studio 3D + Estimator Penawaran + RAB Indikatif dengan Buku Harga Sendiri ("Harga Saya"):**
   - Pemilik/kontraktor membuat denah & model 3D (`3d.froyek.com`), mengecek BOQ SE 47/SE/Dk/2026 (`modul-rab-arena`), **mengisi/menyalin harga material & upah lokal** di menu **Harga Saya** (termasuk impor CSV atau salin draf SSH daerah), memilih **Profil Komersial** (*HPS Pemerintah SE 47*, *Kontraktor Swasta*, atau *Borongan Tukang*), lalu mengekspor ke **Estimator Penawaran** dengan satu klik.
   - Setiap penawaran yang berasal dari RAB yang harga lokal/strukturnya belum `100%` terkonfirmasi kini otomatis mendapat peringatan `[PERINGATAN INDIKATIF RAB]` di catatan penawaran & banner form agar tidak disalahartikan sebagai harga kontrak mengikat tanpa review estimator.
2. **Keamanan & Infrastruktur Live:**
   - Keempat tabel harga Supabase (`rab_price_source`, `rab_price_reference`, `rab_region_index`, `rab_price_book`) beserta kebijakan RLS-nya (`is_super_admin()` & `owner_id = auth.uid()`) telah terverifikasi **aktif live** di project `zzwqfmdyncxbolestkqp`.
   - Gerbang akses `RabGuard`, `rab-api` Edge Function (`v57`), dan fallback IndexedDB tetap utuh; di Production tanpa akun super admin terverifikasi, `NEXT_PUBLIC_RAB_ENABLED=false` menjaga agar fitur eksperimental tidak terekspos sembarangan.

### B. Belum Layak Dijual Sebagai "RAB Otomatis Siap Kontrak Tanpa Review"
- **Jangan menjanjikan harga otomatis akurat di seluruh kota tanpa input harga lokal.** Selama BPS IKK belum terunduh (`03-R1`), `0/186` referensi `2026-Q4` masih berstatus `draft` (belum diterbitkan admin), dan `0` kasus korpus rumah `> 90 m²` terkalibrasi (`03-R4`), akurasi backtest resmi masih `BELUM T1` (`median 19,14%` pada split `uji`, `10,6%` khusus subset `rab_ahsp`).

---

## 3. Perbaikan Teknis yang Dikerjakan pada Audit `2026-12-06`

1. **Sinkronisasi Profil Komersial SE 47 & `markupBasis` ke UI (`Settings.tsx` & `RabDetail.tsx`):**
   - Menambahkan pemilih profil cepat (`HPS / Pemerintah (SE 47)`, `Kontraktor Swasta / Turnkey`, `Borongan Jasa / Tukang Lokal`) yang langsung menyinkronkan overhead, profit, PPN, status kontingensi/indirect `0%`, serta pilihan basis `Biaya Langsung (D+E)` vs `RAP`.
   - `RabDetail.tsx` menampilkan badge profil & basis markup aktif, informasi SMKK (`0%` O&P per SE 47 Lampiran III hlm. 234), banner jujur berbasis `indikator` (koefisien, harga dasar, volume), dan tombol cepat **Lengkapi Harga Daerah (Harga Saya)** saat `hargaDasar < 100%`.
2. **Perluasan Data Harga Daerah `2026-Q4` & Fitur Salin ke *Harga Saya* (`PriceBook.tsx`, `SOURCES.md`):**
   - Menambahkan dokumen resmi **Kota Pontianak** (*Perwali 27/2025*, `11/168` komponen terekstrak), **Kota Banjarmasin** (*Perwali 66/2024*, `9/168`), dan **Kota Medan** (*Perwali 16/2025* HSPK) sehingga bundel draf `referensi-draft.json` kini berisi **`186` entri** di **8 daerah + nasional** (tetap berstatus `draft`).
   - Menambahkan tombol **Salin Draf Kota Ini ke Harga Saya** di `PriceBook.tsx` untuk menyalin entri non-outlier daerah sebagai titik awal buku harga pengguna tanpa melewati alur persetujuan admin.
3. **Penutupan `04-R2` — Peringatan Indikatif Otomatis di Jembatan "Buat Penawaran" (`RabDetail.tsx`, `RabPage.tsx`, `rabService.ts`, `EstimatorForm.tsx`):**
   - `QuotationRequest` kini membawa metadata `meta` (`label`, `confidence`, `indikator`, profil komersial, `overheadPercent`, `profitPercent`, `ppnPercent`, `structureConfirmed`, `isUncalibrated`).
   - `rabProjectToEstimationDraft` otomatis meneruskan parameter komersial ke Estimator dan menyisipkan tag `[PERINGATAN INDIKATIF RAB]` beserta banner amber di `EstimatorForm.tsx` bila RAB belum terkalibrasi penuh.
4. **Upgrade Tata Letak Halaman Developer Admin (`AdminHelicopterReadinessTab.tsx` & `apps/landing/src/app/admin/readiness/page.tsx`):**
   - Mengubah halaman panjang menjadi **5 tab terstruktur** (*Ringkasan & Kesiapan Jual*, *Audit 7 Modul*, *Blocker & Roadmap >90*, *Arsitektur & Relasi*, *Pusat Dokumen & Audit*) lengkap dengan meter jalur `>90/100`.

---

## 4. Arahan Konkret Untuk Menembus `> 90 / 100` (3 Aksi Penutup Cap)

1. **Aksi 1 — Lepas Cap `52 → 74` (Tutup `03-R1` · Harga Resmi & IKK BPS):**
   - Unduh manual publikasi **BPS IKK 2025 (`06200.25020`)** dari `bps.go.id` (karena terhalang Cloudflare Turnstile) ke `data/harga/ikk/` dan tabel seri bulanan **BPS IHPB** ke `data/harga/indeks-bahan.json`.
   - Tinjau dan terbitkan draf `referensi-draft.json` (`186` entri `2026-Q4`) dari layar Admin *Harga Saya* / Supabase (`status = 'terbit'`), serta tambah SSH lokal untuk sisa kota korpus (*Bogor*, *Samarinda*, *Pekanbaru*, *Minahasa Utara*, *Lombok Barat*, *Pagar Alam*).
2. **Aksi 2 — Lepas Cap `74 → 88–92+` & Capai T1/T2/T3 (Tutup `03-R4` · Korpus `>90 m²` & Kalibrasi Empiris):**
   - Tambahkan minimal **5 kasus RAB rumah nyata `> 90 m²`** (dengan denah & total terverifikasi, bukan template contoh) ke `data/benchmark/rab-nyata/`.
   - Input **≥ 5 realisasi biaya proyek nyata per daerah/pengguna** ke fitur **Realisasi (`Actuals`)** dan jalankan ulang `backtest.ts` hingga median selisih total turun ke **`≤ 8%`** dan **`≥ 70%` proyek dalam `±10%`** (syarat **T2 = 90/100**; **T3 = 95/100** bila median **`≤ 5%`** per daerah/pengguna terkalibrasi).
3. **Aksi 3 — Angkat Skor Ekosistem Total ke `> 90 / 100` (Tutup `07-R2` & Blocker Tinggi Tersisa):**
   - Nonaktifkan legacy JWT `anon` & `service_role` keys di Supabase Dashboard setelah masa transisi (`07-R2` — melepas cap Modul `07` dari `74` ke `84–90`).
   - Selesaikan item `TINGGI` non-kritis: form input langsung di `OwnerWizard` langkah 2–3 (`01-R1`), deploy `planner-push-notify` (`05-R2`), dan rekonsiliasi jurnal otomatis proyek → Finance V2 (`06-R1`).
