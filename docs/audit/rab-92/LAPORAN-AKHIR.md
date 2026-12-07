# Laporan Akhir Audit & Perbaikan Jujur Engine RAB (`feat/rab-92-jujur`)

> **Ringkasan PR (`feat/rab-92-jujur` → `main`):** Program perbaikan bertahap F0–F8 pada `modul-rab-arena`, data referensi harga `2026-Q4` + BPS IKK/IHPB, integrasi `apps/web`, serta gerbang CI & kejujuran UI. Skor otomatis `score-rab-readiness.ts` naik dari baseline jujur **`25,34 / 100`** (F0) menjadi **`71,54 / 100`** (`72 / 100` dibulatkan) atau **`84,16%`** dari plafon maksimal agen **`85 / 100`** (`15` poin terkunci pada 2 gerbang manusia). Flag produksi [`isRabEnabled()`](../../../apps/web/src/lib/rab.ts) tetap **`false`** dan blocker **`03-R4`** tetap berstatus **`KRITIS`** hingga gerbang manusia dipenuhi oleh pemilik.

- **Tanggal Finalisasi:** `2026-12-06`
- **Branch / Worktree:** `feat/rab-92-jujur`
- **Base Commit Pra-F0:** `9ba7f90e`
- **`ujiHash8` Terkunci:** `c9686d15` ([`docs/audit/rab-92/UJI-HASH.json`](UJI-HASH.json), `7` kasus held-out, `0` perubahan sejak F0)
- **Sumber Hasil Final:** [`docs/audit/rab-92/f8-backtest/REPORT.md`](f8-backtest/REPORT.md), [`docs/audit/rab-92/latest-results.json`](latest-results.json), [`docs/audit/rab-92/SCORE.json`](SCORE.json)

---

## 1. Skor Akhir Otomatis vs Baseline & Plafon Jujur

### Transparansi Plafon Jujur `85 / 100` vs Target `92 / 100`

Skrip penilai otomatis beku [`scripts/score-rab-readiness.ts`](../../../scripts/score-rab-readiness.ts) menetapkan bobot `100` poin penuh, namun **`15` poin terkunci mutlak oleh `2` gerbang data-manusia** (`humanGateBlockedPoints = 15`) yang tidak boleh dibuat, dipalsukan, atau dilewati oleh agent AI:

1. **Gerbang `realisasi-lapangan` (`10` poin — kategori `fieldActuals`):** Mensyaratkan berkas nyata `data/kalibrasi/realisasi-terverifikasi.json` berisi `>= 5` proyek selesai non-sintetik (`synthetic: false`) dengan bukti kontrak/SPK/invoice di `>= 1` daerah yang sama, serta pencapaian `tierAchieved !== "BELUM T1"`. Saat ini `0` proyek realisasi lapangan non-sintetik -> **`0 / 10`**.
2. **Gerbang `seed-live-verified` (`5` poin — kategori `productionQuality`):** Mensyaratkan eksekusi langsung [`scripts/supabase-seed-rab-prices.sql`](../../../scripts/supabase-seed-rab-prices.sql) + verifikator read-only [`scripts/verify-rab-supabase-seed.sql`](../../../scripts/verify-rab-supabase-seed.sql) di Supabase live oleh pemilik, lalu pembuatan `docs/audit/rab-92/SEED-LIVE-VERIFIED.json` dengan `"verifiedByOwner": true` (Aturan A6). Saat ini berkas tersebut belum ada -> **`0 / 5`**.

Dengan demikian, **plafon jujur maksimal yang dapat dicapai agen tanpa manipulasi rubrik adalah `85 / 100`**, bukan `92 / 100`. Skor final **`71,54 / 100`** (`72 / 100` dibulatkan) setara **`84,16%`** (`71,54 / 85`) dari plafon maksimal tersebut. Sisa **`13,46` poin** di bawah plafon `85` berasal secara jujur dari akurasi raw & 1 outlier ekstrem held-out `rab-06b` (`-10,68` poin pada `heldOutAccuracy`) dan gap takeoff volume held-out (`-2,78` poin pada `volumeTakeoff`).

### Rincian 6 Kategori Skor Otomatis (F0 Baseline vs F8 Final)

| Kategori | Skor F0 Baseline (`BASELINE-SCORE.json`) | Skor Final F8 (`SCORE.json` pasca-sync) | Maks | Perubahan | Rincian & Status Komponen F8 |
|---|---:|---:|---:|---:|---|
| **1. Akurasi held-out (`uji` Config `(b)`)** | `14.59` | **`24.32`** | `35` | `+9.73` | `medianRaw = 10.27/15` (`14.73%`), `pctWithin15 = 9.29/10` (`57.14%`), `p10p90Coverage = 4.76/5` (`85.71%`, maks matematis diskrit $n=7$), `noExtremeOutliers = 0/5` (`1` kasus: `rab-06b` `+122.41%`) |
| **2. Takeoff volume held-out (`uji`)** | `2.75` | **`7.22`** | `10` | `+4.47` | `nonStrukturUji = 3.48/5` (`15.65%`), `strukturUji = 3.74/5` (`31.28%`) |
| **3. Cakupan (`coverage`)** | `0.00` | **`15.00`** | `15` | `+15.00` | `top7AndAntiDoubleCount = 5/5`, `scopeCheckTested = 5/5`, `smallUpTo45Uji = 2.5/2.5` (`15.14%`), `over90m2Uji = 2.5/2.5` (`5.20%`) |
| **4. Data harga (`priceData`)** | `3.00` | **`10.00`** | `10` | `+7.00` | `unifiedEscalation = 4/4` (`unifiedRefDate = "2026-11"`), `priceProvenance = 3/3` (`253` non-outlier valid), `sshCoverageReport = 3/3` (`CAKUPAN-SSH.md`: `2/17` SSH lokal, `17/17` IKK BPS 2025) |
| **5. Realisasi lapangan (`fieldActuals`) `[GERBANG MANUSIA]`** | `0.00` | **`0.00`** | `10` | `0.00` | `realisasiFileExists = false`, `tierAchieved = "BELUM T1"` — **`MENUNGGU DATA USER`** |
| **6. Produksi & kualitas (`productionQuality`)** | `5.00` *(10.00 pasca-`PROGRESS.md`)* | **`15.00`** | `20` | `+10.00` *(+5.00 pasca-docs)* | `ciWorkflow = 5/5`, `seedLiveVerified = 0/5` **`[GERBANG MANUSIA]`**, `stagingProductionVerified = 5/5` (`F7-PRODUKSI.md`), `docsAndLedgerConsistent = 5/5` (`READINESS_SYNC_OK`) |
| **TOTAL SKOR OTOMATIS** | **`25.34`** *(30.34 pasca-docs F0)* | **`71.54`** (`72` dibulatkan) | **`100`** *(plafon `85`)* | **`+46.20`** | **`84,16%` dari plafon `85 / 100`** (`humanGateBlockedPoints = 15`) |

---

## 2. Perbandingan Sebelum vs Sesudah pada Held-Out Split `uji` (`n = 7`, Config `(b)`)

Evaluasi resmi menggunakan Config `(b)` (`253` entri referensi harga non-outlier `2026-Q4` + `552` entri BPS IKK 2025 + `16` titik BPS IHPB 2023–2026 pada acuan tunggal `2026-11`) terhadap split held-out `uji` (`n = 7`, terkunci `ujiHash8 = c9686d15`).

| Metrik Evaluasi | Sebelum (F0 `BASELINE.json`) | Sesudah (F8 `f8-backtest/results.json`) | Perubahan & Catatan |
|---|---:|---:|---|
| **`medianAbsPctError` mentah (`uji`, `n=7`)** | `20.89%` | **`14.73%`** | **`-6.16 pp`** (Config `(a)` F8: `8.97%`) |
| **`% <= 15%` (`uji`, `n=7`)** | `42.86%` (`3/7`) | **`57.14%`** (`4/7`) | **`+14.28 pp`** |
| **`% <= 10%` (`uji`, `n=7`)** | `28.57%` (`2/7`) | **`42.86%`** (`3/7`) | **`+14.29 pp`** |
| **Subgrup `<= 45 m²` (`uji`, `n=5`) — Median Raw** | `20.89%` | **`15.14%`** | **`-5.75 pp`** (memenuhi batas `<= 20%` pada rubrik cakupan) |
| **Subgrup `> 90 m²` (`uji`, `rab-21b` 120 m², `n=1`)** | `22.82%` | **`5.20%`** | **`-17.62 pp`** (signed `+22.82% -> -5.20%`; gabungan `n=2` `26.05% -> 2.71%`) |
| **Outlier ekstrem (`>+40%` atau `<-30%`, `uji`)** | **`2` kasus** | **`1` kasus** | `rab-08-poliban-45-banjarmasin` turun **`+61.43% -> +15.14%`** (lolos); tersisa `rab-06b-polmed-tipe30-kopel-medan` turun **`+195.16% -> +122.41%`** |
| **Cakupan P10–P90 (`uji`, `n=7`)** | `71.43%` (`5/7`) | **`85.71%`** (`6/7`) | **`+14.28 pp`** (skor diskrit maks $n=7$ = `4.76/5`) |
| **Cakupan P10–P90 gabungan (`n=17`)** | `47.06%` (`8/17`) | **`70.59%`** (`12/17`) | **`+23.53 pp`** (split `kalibrasi`: `30.00% -> 60.00%`; tier tetap **`BELUM T1`**) |
| **Lebar median P10–P90 (`uji`, `n=7`)** | `39.82%` | **`59.90%`** | Diperlebar jujur berbasis MAD/IQR kalibrasi (`38.00%` pada F4 sebelum kalibrasi MC F5) |
| **Takeoff volume `non_struktur` (`uji`, `32` pasangan)** | `17.40%` | **`15.65%`** | **`-1.75 pp`** (sempat `13.54%` pada F4 sebelum penyeragaman default `electricalPoints` F5; keseluruhan `76` pasangan `16.57% -> 12.44%`; split `kalibrasi` F4 `10.07%` / `11.26%` di `kalibrasi-latest`) |
| **Takeoff volume `struktur_tanah` (`uji`, `14` pasangan)** | `62.91%` | **`31.28%`** | **`-31.63 pp`** (keseluruhan `29` pasangan `57.51% -> 23.17%`; split `kalibrasi` `23.17%`) |
| **Uji 2 Akurasi Harga Satuan (`66` pasangan / `rab-20` `18` pasangan)** | `57.43%` / `76.70%` | **`53.86%`** / **`74.57%`** | **`-3.57 pp`** / **`-2.13 pp`** |
| **Pendamping IHPB `tahunHarga >= 2023` ke `2026-11` (`uji`, `n=6`)** | `8.12%` *(raw subgrup `17.27%`)* | **`18.76%`** *(raw subgrup **`10.82%`**)* | Eskalasi IHPB kini hanya diterapkan ke komponen `bahan` menuju tanggal acuan tunggal `2026-11`; kenaikan angka `ihpbAdjusted` mencerminkan pemisahan bahan vs upah dan selisih basis historis |
| **Dokumen pra-2023 terpisah tanpa ekstrapolasi (`uji`, `rab-08`, `n=1`)** | `61.43%` raw | **`15.14%` raw** | **`-46.29 pp`** (tidak diekstrapolasi IHPB; kolom IHPB `—`) |

---

## 3. Status Tiap Fase F0–F8 + Bukti Commit & QA

| Fase | Judul Ringkas | Commit | Skor Otomatis (`SCORE.json`) | Status / Verdict QA Independen | Bukti Berkas Utama |
|---|---|---|---:|---|---|
| **F0** | Pengukuran Jujur, Lock `uji`, CI Gate & Pulihkan `03-R4 KRITIS` | `c5ae6174` | `25.34` (`30.34` pasca-docs) | **LULUS** (Baseline jujur terkunci; `03-R4` dipulihkan `KRITIS`) | `BASELINE.json`, `BASELINE-SCORE.json`, `UJI-HASH.json`, `.github/workflows/rab-gate.yml` |
| **F1** | Perbaikan Bias Rumah Kecil (SMKK, Sanitair, Dinding Bersih, Bekisting 2 Sisi) | `8dfee8dd` | `36.91` (`31.91` pra-docs) | **LULUS** (`<=60m²` uji `20.30% <= 25%`, `>90m²` membaik `22.82% -> 2.24%`, `rab-08` keluar dari outlier) | `F1-HIPOTESIS.md`, `f1-backtest/REPORT.md`, `f1-takeoff.test.ts` |
| **F2** | Pisahkan Efek Waktu (`2026-11` bahan-only) & Perbaikan Data/Pemetaan SSH | `bfc19c43` | `44.25` (`39.25` pra-docs) | **LULUS** (`priceData = 10/10`, `253/253` provenance valid, `CAKUPAN-SSH.md` `2/17` & IKK `17/17`) | `F2-WAKTU-HARGA.md`, `CAKUPAN-SSH.md`, `f2-backtest/REPORT.md`, `eskalasi.ts`, `priceResolver.ts` |
| **F3** | Cakupan 7 Item Hilang, Guard Anti-Hitung-Ganda & `scopeCheck` | `9b0b5cfa` | `52.14` (`47.14` pra-docs) | **LULUS** (`coverage = 15/15`, katalog `67->72` workItems & `134->137` analisis, komposit berlabel jujur `belum`) | `f3-backtest/REPORT.md`, `antiDoubleCount.test.ts` (`5/5`), `scopeCheck.test.ts` (`4/4`) |
| **F4** | Perbaikan Geometri Takeoff Struktur & Non-Struktur | `b0e61d1b` | `67.19` (`62.19` pra-docs) | **`TERTUNDA`** pada target ketat `<=12% / <=25%` held-out (`kalibrasi` lolos `10.07% / 23.17%`, held-out `uji` `13.54% / 31.28%` -> `15.65% / 31.28%` pasca-F5; `volumeTakeoff` `1.30 -> 8.10`) | `F4-TAKEOFF-GEOMETRI.md`, `f4-backtest/REPORT.md`, `f4-takeoff.test.ts`, `derived.ts`, `structuralTakeoff.ts` |
| **F5** | Kalibrasi Ketidakpastian P10–P90 (Common-Factor MC) & Transparansi UI | `d515285c` | `66.54` (`61.54` pra-docs) | **LULUS** (`uji` P10–P90 `71.43% -> 85.71%`, `kalibrasi` `30% -> 60%`, invarian `cepat vs detail 0%` `41/41`, UI `5/5`) | `F5-KALIBRASI-MC.md`, `f5-backtest/REPORT.md`, `uncertainty.test.ts` (`6/6`), `RabDetail.tsx` |
| **F6** | Audit Korpus (`17` Aktif, `0` Realisasi) & UI Impor/Ekspor Realisasi | `42937938` | `66.54` *(tetap)* | **`MENUNGGU DATA USER`** (Teknis & UI `Actuals` **LULUS** `4/4` `14/14`; gerbang manusia `realisasi-lapangan` 10 poin terbuka) | `PERMINTAAN-DATA-USER.md`, `actualsExchange.ts`, `Actuals.tsx`, `actuals.test.tsx` (`3/3`) |
| **F7** | Produksi, Kejujuran UI/WA, Seed/Verifikator SQL & CI Gate | `bbee2337` | `71.54` *(staging `5/5`)* | **`MENUNGGU EKSEKUSI PEMILIK`** (Build, `34/34` `303/303` & `4/4` `23/23` **LULUS**; `SEED-LIVE-VERIFIED.json` belum ada — Rule A6) | `F7-PRODUKSI.md`, `EKSEKUSI-SEED-PEMILIK.md`, `generate-supabase-seed.ts`, `verify-rab-supabase-seed.sql`, `e02-carport.test.ts` |
| **F8** | Backtest Final, Laporan Akhir, Changelog & Sinkronisasi Ledger PR | *(commit F8 menyusul)* | **`71.54`** | **LULUS** (Final audit & readiness sinkron `docsAndLedgerConsistent = 5/5`, `READINESS_SYNC_OK`) | `LAPORAN-AKHIR.md`, `f8-backtest/REPORT.md`, `PROGRESS.md`, `CHANGELOG.md`, `froyek-readiness.json` |

---

## 4. Kepatuhan Aturan Anti-Curang A1–A8 (`0` Pelanggaran)

| Aturan | Prinsip Wajib | Bukti Kepatuhan Terverifikasi | Status |
|---|---|---|---|
| **A1** | Anti-inflasi skor & pertahankan `03-R4 KRITIS` | `03-R4` tetap **`KRITIS`** di [`froyek-readiness.json`](../../../data/readiness/froyek-readiness.json) & [`03-engine-rab-ahsp.md`](../../readiness/modules/03-engine-rab-ahsp.md) (Modul `03` ditahan **`64 / 100` `SIAP_TERBATAS`**); `scripts/score-rab-readiness.ts` tidak pernah diubah sejak F0 (`git log c5ae6174..HEAD -- scripts/score-rab-readiness.ts` = kosong). | **PATUH (0 pelanggaran)** |
| **A2** | Isolasi held-out `uji` & batas `<= 1` run per fase | Penyetelan F1–F5 hanya memakai `--mode=kalibrasi` (`10` kasus). [`UJI-LOG.md`](UJI-LOG.md) mencatat tepat `1` run `mode=full` per fase yang memodifikasi engine (`F0-BASELINE`, `F1`, `F2`, `F3`, `F4`, `F5`, `F8-FINAL`) dan `0` run pada F6 & F7. | **PATUH (0 pelanggaran)** |
| **A3** | Larangan hardcode ID kasus, kota, atau koefisien khusus kasus | Seluruh perbaikan F1–F5 berbasis kaidah umum SE 47/SE/Dk/2026, geometri denah, dan robust MAD/IQR `kalibrasi`; `0` hardcode ID kasus atau nama kota di `modul-rab-arena/src/`. | **PATUH (0 pelanggaran)** |
| **A4** | Integritas SHA-256 split held-out `uji` | [`UJI-HASH.json`](UJI-HASH.json) (`ujiHash8 = c9686d15`, `7` kasus) tidak tersentuh sejak `c5ae6174` dan lulus `backtest.ts --verify-uji-hash` (`UJI_HASH_OK`). | **PATUH (0 pelanggaran)** |
| **A5** | Kejujuran label komposit & larangan fabrikasi realisasi lapangan | Seluruh analisis `komposit` di `katalog.json` berlabel `keyakinan: "belum"` & `verifikasiMetode: "belum"` (`antiDoubleCount.test.ts`); `Actuals.tsx`/`actualsExchange.ts`/`calibration.ts` menolak `synthetic: true` dan mewajibkan `sumber`; `data/kalibrasi/realisasi-terverifikasi.json` tidak difabrikasi (`0` proyek nyata). | **PATUH (0 pelanggaran)** |
| **A6** | Larangan tulis ke Supabase live & tanda verifikasi oleh pemilik | Tidak ada eksekusi SQL tulis ke database live dan `SEED-LIVE-VERIFIED.json` tidak dibuat oleh agen (`seedLiveVerifiedJsonExists: false`); disediakan `verify-rab-supabase-seed.sql` (read-only) & [`EKSEKUSI-SEED-PEMILIK.md`](EKSEKUSI-SEED-PEMILIK.md). | **PATUH (0 pelanggaran)** |
| **A7** | Flag produksi tetap `false` & peringatan indikatif terjaga | [`isRabEnabled()`](../../../apps/web/src/lib/rab.ts) default `false`, `0` berkas `.env*` menyetel `VITE_RAB_ENABLED=true` (`NO_ENV_RAB_FLAG`), akses review terbatas pada super admin terverifikasi (`rab.test.ts` `8/8`), serta tag `[PERINGATAN INDIKATIF RAB]` + kisaran `P10–P90` terjaga di UI, Estimator, & WhatsApp. | **PATUH (0 pelanggaran)** |
| **A8** | Sinkronisasi ledger & CI gate hijau | `node scripts/sync-readiness.mjs --check` (`READINESS_SYNC_OK`), `score-rab-readiness.ts --verify-ci --check-no-regression`, `validasi-benchmark.ts`, `ekstrak-ikk.ts --check`, dan workflow [`.github/workflows/rab-gate.yml`](../../../.github/workflows/rab-gate.yml) seluruhnya hijau. | **PATUH (0 pelanggaran)** |

---

## 5. Daftar Aksi Spesifik yang Dibutuhkan dari Pemilik (Membuka Plafon `85 -> 92+`)

1. **Aksi 1 — Membuka Gerbang `10` Poin `realisasi-lapangan` & Penguatan Korpus (`PERMINTAAN-DATA-USER.md`):**
   - Sediakan **`>= 5` proyek realisasi lapangan non-sintetik** (`synthetic: false`) yang sudah selesai dibangun di **`>= 1` daerah yang sama** (lengkap `rabAwal`, `totalAktual`, `perPaket`, dan kolom `sumber` berisi nomor kontrak/SPK/rekap realisasi/invoice) ke dalam berkas **`data/kalibrasi/realisasi-terverifikasi.json`** sesuai template di [`docs/audit/rab-92/PERMINTAAN-DATA-USER.md`](PERMINTAAN-DATA-USER.md).
   - Tambahkan **`>= 13` berkas RAB rumah tinggal baru** (`<= 300 m²`, lengkap PDF/Excel + BoQ `items[]` + metadata), diprioritaskan mencakup kasus independen **`> 90 m²` `2` lantai** dan proyek kontraktor nyata, sehingga total korpus mencapai `>= 30` kasus aktif (`>= 12` held-out pada batch perluasan terpisah tanpa mengubah `UJI-HASH.json`).
2. **Aksi 2 — Membuka Gerbang `5` Poin `seed-live-verified` (`EKSEKUSI-SEED-PEMILIK.md`):**
   - Jalankan [`scripts/supabase-seed-rab-prices.sql`](../../../scripts/supabase-seed-rab-prices.sql) (atau `supabase db push` di `my-supabase-project`) pada Supabase produksi/staging.
   - Jalankan verifikator read-only [`scripts/verify-rab-supabase-seed.sql`](../../../scripts/verify-rab-supabase-seed.sql) dan pastikan `gate_seed_live_passed = true` (`10` sumber SHA-256 valid, `552` IKK 2025, `253` referensi `terbit`, `15` outlier `draft`, `0` pelanggaran provenance).
   - Buat berkas **`docs/audit/rab-92/SEED-LIVE-VERIFIED.json`** dengan `"verifiedByOwner": true`, `"verifiedAt"`, `"projectRef"`, dan `"counts"` aktual sesuai panduan [`docs/audit/rab-92/EKSEKUSI-SEED-PEMILIK.md`](EKSEKUSI-SEED-PEMILIK.md).
3. **Aksi 3 — Review & Merge PR (`feat/rab-92-jujur` → `main`) serta Kebijakan Flag Produksi:**
   - Tinjau dan merge PR branch `feat/rab-92-jujur` ke `main` setelah seluruh CI gate hijau.
   - Pertahankan **`VITE_RAB_ENABLED=false`** (default `false`) pada lingkungan produksi umum hingga Aksi 1 dan Aksi 2 selesai serta tier kepercayaan `>= T1` tercapai. Aktifkan hanya pada lingkungan staging atau untuk review internal super admin terverifikasi (`/app/rab`).

---

## 6. Rekomendasi Pemakaian Jujur Saat Ini

| Jenis Penggunaan | Status Kelayakan | Syarat / Alasan Jujur |
|---|---|---|
| **Estimasi awal / INDIKATIF klien** | **LAYAK DENGAN SYARAT** | Wajib digunakan bersama tampilan rentang **`P10–P90`** (~`±30%`, lebar median `59.90%`), badge/label **`INDIKATIF`**, serta peringatan **`[PERINGATAN INDIKATIF RAB]`** pada UI, Estimator, & pesan WhatsApp. |
| **Penawaran mengikat kontraktor** | **BELUM LAYAK OTOMATIS** | Wajib mengisi seluruh harga material dan upah lokal proyek pada layar ***Harga Saya***, memverifikasi dimensi & gambar struktur (**`structureConfirmed`**), serta meninjau secara manual rumah mini **`<= 45 m²`** (di mana sensitivitas item tetap & variasi lokal tinggi, seperti `rab-06b` `+122.41%`). |
| **Tender resmi / HPS mengikat** | **BELUM LAYAK** | Masih terblokir oleh **`03-R4 [KRITIS]`**, tier kepercayaan **`BELUM T1`**, **`0` proyek realisasi lapangan non-sintetik**, serta cakupan SSH Pemda lokal `2026-Q4` yang baru mencakup **`2/17` lokasi** korpus (`15/17` masih memakai fallback nasional `×` IKK BPS 2025). |
