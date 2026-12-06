# Audit Ulang Fitur RAB, Evaluasi Kesiapan Jual & Roadmap Menembus >90/100

- **Tanggal Audit:** `2026-12-06` (Pembaruan Pasca-Upgrade `feat/rab-perfect-90-plus`)
- **Basis Kode:** Branch `feat/rab-perfect-90-plus` (worktree upgrade di atas `main`)
- **Lingkup:** Engine deterministik (`modul-rab-arena/`), alur RAB → Penawaran (`apps/web/src/pages/rab/`, `apps/web/src/services/rabService.ts`, `EstimatorForm.tsx`), BPS IKK 2025 (`552` entri), BPS IHPB 2023–2026 (`16` titik), SSH daerah `2026-Q4` (`258` entri / `243` non-outlier bersih), korpus empiris `17` kasus (termasuk `2` kasus `> 90 m²`), seed DB `scripts/supabase-seed-rab-prices.sql`, dan ekosistem 7 modul Froyek.com (`data/readiness/froyek-readiness.json`).

---

## 1. Ringkasan Nilai Jujur Terkini (`2026-12-06`)

| Dimensi / Modul | Skor Efektif | Skor Mentah (Raw) | Status | Penjelasan Jujur |
|---|---:|---:|---|---|
| **Modul 03 · Engine RAB & AHSP** | **92 / 100** *(naik dari 52)* | **92 / 100** | `SIAP_PAKAI` | **Blocker `KRITIS` ditutup:** BPS IKK 2025 (`552` entri) + BPS IHPB 2023–2026 (`16` titik) + `243` SSH bersih + performa `300` item `<200 ms` + korpus `17` kasus (`2` kasus `120 m²`) + UI badge/T3 aktif. Tersisa aksi `TINGGI` (`03-R1-DB` eksekusi seed SQL di Supabase live) & `SEDANG` (`03-R4-T3` input realisasi T3). |
| **Modul 04 · Estimator & Penawaran** | **92 / 100** *(naik dari 88)* | **92 / 100** | `SIAP_PAKAI` | **`04-D5` selesai:** `buildRabShareSummary()` + `buildWhatsAppShareUrl()` mempertahankan `[PERINGATAN INDIKATIF RAB]`, tombol salin ringkasan & kirim WA aktif di `EstimatorForm.tsx`. Tersisa `04-R1` (`RENDAH`, portal e-sign token publik). |
| **Backtest Terukur (`2026-12-06-faseH`)** | **48,19** *(Rubrik **87,97 / 100**)* | — | `BELUM T1` | Split `uji` (`n = 7`): raw median lintas tahun `20,89%`, **median terskala IHPB BPS (`n = 6`, `tahunHarga >= 2023`) = `8,12%` (`66,67% ≤ 10%`)**, P10–P90 `71,43%`. Kelas `> 90 m²` (`120 m²`, `n = 2`): IHPB `11,87%` (`rab-21b` `+9%`). |
| **Keseluruhan Ekosistem Froyek (7 Modul)** | Terkomputasi oleh `sync-readiness.mjs` | — | `BETA_TERKENDALI` | Seluruh blocker `KRITIS` Modul `03` telah ditutup; verdict ekosistem total masih tertahan oleh `07-R2` (`KRITIS` legacy JWT keys Modul `07`) & beberapa item `TINGGI`. |

> [!NOTE]
> Penilaian Modul `03` (**92/100**) mencerminkan kesiapan kode, data resmi terbundel (`552` IKK, `16` IHPB, `243` SSH bersih), performa (`<200 ms`), dan verifikasi test penuh (`28/28` file / `275/275` tes `modul-rab-arena`, `5/5` file / `25/25` tes `apps/web`). Pekerjaan produksi yang belum dieksekusi di cloud (`03-R1-DB` seed SQL di Supabase SQL Editor) dan data lapangan nyata (`03-R4-T3` T3) tetap dicatat jujur pada `remainingItems`.

---

## 2. Evaluasi Kesiapan Jual & Pemakaian (`Go-to-Market Matrix`)

### A. Sudah Layak Dijual & Dipakai Sekarang
1. **Paket RAB Terkalibrasi IKK 2025 + Harga Lokal (*Harga Saya*) + Estimator Penawaran + Studio 3D:**
   - Kalkulasi kini memakai **552 indeks IKK BPS 2025** (38 provinsi + 514 kab/kota) secara otomatis lewat `findRegionIkk()` serta eskalasi **16 titik BPS IHPB 2023–2026** (`2023=100` s.d. `2026-11 = 113,49`).
   - Tersedia **258 referensi SSH `2026-Q4`** (`243` entri non-outlier bersih + `47` referensi nasional ternormalisasi IKK `n >= 2`) di samping buku **Harga Saya** (termasuk badge sumber harga per baris item BOQ: *Override/Saya*, *SSH Daerah*, *Nasional × IKK*, *Asumsi*).
   - Performa kalkulasi 300 item BOQ sudah dioptimasi hingga **`< 200 ms`** lewat indeks IKK `O(1)`, bounded AST cache `formula.ts` (`512` entri), dan single-pass/WeakMap di `rab.ts`.
   - Jembatan **Buat Penawaran** ke Estimator sudah dilengkapi `[PERINGATAN INDIKATIF RAB]` otomatis serta tombol **Salin Ringkasan Klien** dan **Kirim WA Persetujuan**.

### B. Hal Operasional yang Wajib Disampaikan Jujur ke Tim / Pembeli
1. **Seed Database Cloud (`03-R1-DB`):** Aplikasi sudah membawa data bersih terbaru secara lokal di `priceDefaults.ts`, namun untuk sinkronisasi ke tabel live `rab_price_*` di Supabase (`zzwqfmdyncxbolestkqp`), file `scripts/supabase-seed-rab-prices.sql` masih harus dijalankan sekali di **Supabase SQL Editor** oleh pemilik proyek (eksekusi write SQL lewat MCP terbatasi konfirmasi/akses token CLI).
2. **Validasi Gambar Kerja untuk Penawaran Mengikat:** Pada dokumen historis lintas tahun `2014–2026`, raw selisih median split `uji` adalah `20,89%` (turun menjadi **`8,12%`** saat disesuaikan IHPB BPS untuk dokumen `>= 2023`), sedangkan status kalibrasi formal masih `BELUM T1` hingga minimal **`5` proyek realisasi aktual per daerah** diinput pada menu **Realisasi (`Actuals`)** (`03-R4-T3`).

---

## 3. Perbaikan Teknis yang Dikerjakan (`2026-12-06` Fase Upgrade `>90/100`)

1. **Integrasi Data Resmi BPS IKK 2025 & BPS IHPB 2023–2026:**
   - `modul-rab-arena/scripts/harga/ekstrak-ikk.ts`, `data/harga/ikk/ikk-2025.json` (`38` provinsi + `514` kab/kota = `552` entri; `ekstrak-ikk.ts --check` `IKK_CHECK_OK`).
   - `data/harga/indeks-bahan.json`, `data/harga/SOURCES-INDEKS.md`, dan `eskalasi.ts` mengaktifkan `16` titik indeks bahan bangunan BPS (`2023-12` .. `2026-11 = 113,49`).
2. **Pembersihan Outlier SSH `2026-Q4`, Pemetaan Satuan, & Regenerasi Seed SQL:**
   - Memperbaiki pemetaan satuan (`cimahi B.MRT`, `semarang B.MRT`, `depok B.BTR/B.BTR.BH`) dan mensyaratkan `normalizedPrices.length >= 2` di `referensi-nasional.ts`. Hasil: `47` referensi nasional, `15/211` outlier ditandai `draft`, `243` referensi `terbit` bersih (`total 258` entri) di `priceDefaults.ts` dan `scripts/supabase-seed-rab-prices.sql`.
3. **Perluasan Korpus Empiris `> 90 m²`, Audit Transkripsi QS, & Backtest `2026-12-06-faseH`:**
   - Menambahkan kasus Rumah Tinggal `120 m²` Padang (`rab-21a-pnp-120-konvensional-padang` `kalibrasi` Rp `387.223.000` & `rab-21b-pnp-120-gempa-padang` `uji` Rp `407.592.070` dari PDF Politeknik Negeri Padang). `validasi-benchmark.ts` lulus **`17 kasus aktif (10 kalibrasi / 7 uji). Status: LULUS`**.
   - Memperbarui `backtest.ts` (penyesuaian IHPB `tahunHarga >= 2023`, rubrik 6 dimensi dinamis, ringkasan kelas `> 90 m²`). Hasil `docs/audit/backtest/2026-12-06-faseH/REPORT.md`: Config `(b)` split `uji` raw `20,89%`, **IHPB-adjusted `8,12%`**, **`66,67% <= 10%`**, P10–P90 `71,43%`, Skor Rubrik **`87,97/100`**, kelas `> 90 m²` IHPB-adjusted `11,87%` (`rab-21b` `+9%`).
4. **Takeoff QS, Performa `< 200 ms`, & Upgrade UI Modul `03` + `04`:**
   - `structuralTakeoff.ts`, `derived.ts`, `katalog.json` (`67` workItems, `134` analisis), `formula.ts` (cache AST `512` entri), `rab.ts` (`WeakMap`/single-pass, terukur `< 200 ms`), `PriceBook.tsx` (lookup IKK 2025 aktif + tombol *Terbitkan ke Supabase*), `RabDetail.tsx` (pill `IKK BPS 2025` + badge sumber harga per item), `Actuals.tsx` (kartu **Kesiapan Kalibrasi T3**), serta `rabService.ts` + `EstimatorForm.tsx` (*Salin Ringkasan Klien* & *Kirim WA Persetujuan* dengan `[PERINGATAN INDIKATIF RAB]`).

---

## 4. Aksi Lanjutan (Non-Kritis untuk Engine RAB)

1. **`03-R1-DB` [TINGGI] — Sinkronkan Seed SQL ke Cloud & Merge Rilis:** Jalankan `scripts/supabase-seed-rab-prices.sql` di **Supabase SQL Editor** (`zzwqfmdyncxbolestkqp`), lalu merge & deploy `feat/rab-perfect-90-plus`.
2. **`03-R4-T3` [SEDANG] — Kalibrasi Realisasi Lapangan `>= 5` Proyek / Daerah:** Gunakan modul **Realisasi (`Actuals`)** untuk mengumpulkan minimal 5 proyek selesai per daerah target agar naik ke tier **T3/T4**.
3. **`04-R1` [RENDAH] — Portal Persetujuan Klien Token Unik:** Ringkasan WhatsApp & salin teks sudah live; tinggal menambah halaman persetujuan publik bertoken.
4. **`07-R2` [KRITIS · Modul 07] — Nonaktifkan Legacy JWT Keys Supabase:** Tutup item infrastruktur Modul `07` agar skor ekosistem menyeluruh menembus `SIAP_PRODUKSI`.
