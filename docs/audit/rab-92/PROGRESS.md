# Progress Audit & Perbaikan Jujur Engine RAB (`rab-92-jujur`)

> Catatan kronologis per fase untuk menaikkan kesiapan Engine RAB secara terukur, anti-inflasi (Aturan A1), bebas kebocoran split held-out `uji` (Aturan A2), dan patuh plafon `85/100` selama 2 gerbang data-manusia belum dipenuhi.

---

## Fase F0 — Pengukuran Jujur, Lock Held-Out, CI Gate & Pemulihan Blocker `03-R4 [KRITIS]`

- **Tanggal:** `2026-12-06`
- **Branch / Worktree:** `feat/rab-92-jujur` (`/Users/user/.gemini/antigravity/brain/1acadf70-911d-41c6-8f57-4f66ab3dc0e9/scratch/rab-92-jujur`)
- **Base Commit:** `9ba7f90e` (commit khusus F0 menyusul setelah seluruh berkas F0 lolos verifikasi)
- **`ujiHash8` Terkunci:** `c9686d15` (`combinedSha256`: `c9686d1537f29af162e43cb62d900058b2fca8071dc8e38cd57de8bafc7a7dda`, 7 kasus held-out)
- **Status Gerbang Manusia:** `0/2` terpenuhi (`humanGateBlockedPoints = 15`; plafon skor otomatis tanpa gerbang manusia = **`85 / 100`**)

### Apa & Mengapa Dilakukan
1. **Pemisahan Mode `kalibrasi` vs `full` & Penguncian Split `uji` (`modul-rab-arena/scripts/backtest.ts`, `docs/audit/rab-92/UJI-HASH.json`, `docs/audit/rab-92/UJI-LOG.md`):**
   - Menambahkan mode `--mode=kalibrasi` (hanya menjalankan 10 kasus kalibrasi untuk iterasi F1–F6) dan `--mode=full` (menjalankan seluruh 17 kasus termasuk 7 kasus held-out `uji` serta mencatat log otomatis ke `UJI-LOG.md`).
   - Mengunci integritas 7 kasus held-out `uji` via hash SHA-256 (`UJI-HASH.json`, flag `--verify-uji-hash`) agar data uji tidak dapat diubah diam-diam (Aturan A2/A4).
2. **Skrip Penilai Otomatis Beku (`scripts/score-rab-readiness.ts`) & Baseline (`docs/audit/rab-92/BASELINE.json`, `BASELINE-SCORE.json`, `BASELINE-SCORE.md`):**
   - Membekukan bobot 100 poin (35 held-out accuracy + 10 volume takeoff + 15 cakupan + 10 data harga + 10 realisasi lapangan + 20 produksi & kualitas) dengan pemblokiran otomatis 15 poin untuk 2 gerbang data-manusia (`realisasi-lapangan` 10 poin & `seed-live-verified` 5 poin).
   - Menolak perhitungan skor dari `mode=kalibrasi` dan memverifikasi `--check-no-regression` terhadap `BASELINE-SCORE.json`.
3. **CI Gate Otomatis (`.github/workflows/rab-gate.yml`):**
   - Menjalankan `modul-rab-arena` (`npm run typecheck`, `vitest run --maxWorkers=1`), `validasi-benchmark.ts`, `ekstrak-ikk.ts --check`, `backtest.ts --verify-uji-hash`, `node scripts/sync-readiness.mjs --check`, `score-rab-readiness.ts --verify-ci --check-no-regression`, dan `apps/web` (`npm run typecheck`, `rab.test.ts`, `rabService.test.ts`, `readinessLedger.test.ts`).
4. **Pemulihan `03-R4` sebagai Blocker `KRITIS` (`data/readiness/froyek-readiness.json`, `docs/readiness/modules/03-engine-rab-ahsp.md`):**
   - Mengoreksi klaim sebelumnya (`92/100 SIAP_PAKAI` di `froyek-readiness.json`) yang menutup `03-R4` sebelum akurasi raw held-out, takeoff struktur uji, dan realisasi lapangan T1/T3 terpenuhi.
   - Memulihkan `03-R4` sebagai `KRITIS` (dibatasi maks. `74/100`, `SIAP_TERBATAS` sesuai `AGENTS.md`), menurunkan `subScores` Modul `03` ke nilai jujur `{ stabilitas: 82, akurasiData: 30, kelengkapanFitur: 65, keamananDeploy: 75, pengujianOtomatis: 75 }` (`rawScore = 64`, `score = 64`), dan mempertahankan `03-R1-DB [TINGGI]` untuk eksekusi seed SQL cloud.

### Angka Baseline F0 (`BASELINE.json` & `BASELINE-SCORE.json`)

| Metrik / Kategori | Nilai F0 Baseline | Skor / Batas | Keterangan |
|---|---:|---:|---|
| **Skor Otomatis Total (`BASELINE-SCORE.json`)** | **25.34 / 100** (dibulatkan **25 / 100**) | Maks tanpa gerbang manusia: **85 / 100** | `docsAndLedgerConsistent` = `0/5` sebelum `PROGRESS.md` dibuat (`SCORE.json` pasca-`PROGRESS.md`: `30.34/100`) |
| **1. Akurasi Held-Out (`uji` Config `(b)`, `n=7`)** | **14.59 / 35** | Maks **35** | Tier saat ini: **`BELUM T1`** |
| — Median Raw Abs Error (`uji`) | **20.89%** | `4.11 / 15` | Target penuh `<= 10%` |
| — `% Kasus <= 15%` (`uji`) | **42.86%** | `5.72 / 10` | Target penuh `>= 60%` |
| — Cakupan P10–P90 (`uji`) | **71.43%** | `4.76 / 5` | Target `75%–85%` (lebar median `39.82%`) |
| — Outlier Ekstrem (`> +40%` atau `< -30%`) | **2 kasus** | `0 / 5` | `rab-06b-polmed-tipe30-kopel-medan` (**+195.16%**) & `rab-08-poliban-45-banjarmasin` (**+61.43%**) |
| **2. Takeoff Volume Held-Out (`uji`, 105 pasangan korpus)** | **2.75 / 10** | Maks **10** | |
| — Non-Struktur (`uji`) | **17.4%** | `2.75 / 5` | Gabungan `16.57%` |
| — Struktur & Tanah (`uji`) | **62.91%** | `0 / 5` | Gabungan `57.51%` |
| **3. Cakupan (`coverage`)** | **0 / 15** | Maks **15** | Top 7 di katalog=`true`, tes anti-double=`0`, tes `scopeCheck`=`0`, `<=45m²` (`n=5`)=`20.89%`, `>90m²` (`n=1`)=`22.82%` |
| **4. Data Harga (`priceData`)** | **3 / 10** | Maks **10** | Eskalasi tunggal=`0/4` (`F2-WAKTU-HARGA.md` belum ada, `unifiedRefDate=null`), provenance=`3/3` (`243` non-outlier valid), laporan `CAKUPAN-SSH.md` (`2/17` ada SSH 2026-Q4)=`0/3` |
| **5. Realisasi Lapangan (`fieldActuals`, GERBANG MANUSIA)** | **0 / 10** | Maks **10** | `data/kalibrasi/realisasi-terverifikasi.json` belum ada, `tierAchieved = BELUM T1` |
| **6. Produksi & Kualitas (`productionQuality`)** | **5 / 20** | Maks **20** | CI gate=`5/5`, `seed-live-verified` [GERBANG MANUSIA]=`0/5`, `F7-PRODUKSI.md`=`0/5`, `docsAndLedgerConsistent`=`0/5` pada snapshot `BASELINE-SCORE.json` (menjadi `5/5` setelah `PROGRESS.md` & `sync-readiness` sinkron) |
| **Readiness Ledger Modul `03` (`froyek-readiness.json`)** | **64 / 100** (`SIAP_TERBATAS`) | Plafon **74 / 100** (1 `KRITIS`) | Turun jujur dari klaim `92 / 100` (`SIAP_PAKAI`) setelah `03-R4 [KRITIS]` dipulihkan |

### Verdict QA Fase F0
- **LULUS sebagai Baseline Pengukuran Jujur (F0):** `BASELINE.json`, `BASELINE-SCORE.json`, `UJI-HASH.json` (`c9686d15`), `UJI-LOG.md`, `.github/workflows/rab-gate.yml`, `score-rab-readiness.ts`, `03-engine-rab-ahsp.md`, dan `froyek-readiness.json` (`03-R4 [KRITIS]`) sinkron dan lolos gerbang verifikasi.

---

## Fase F1 — Bias Rumah Kecil

- **Tanggal:** `2026-12-06`
- **Branch / Worktree:** `feat/rab-92-jujur` (`/Users/user/.gemini/antigravity/brain/1acadf70-911d-41c6-8f57-4f66ab3dc0e9/scratch/rab-92-jujur`)
- **Commit Dasar F0:** `c5ae6174` (commit F1 menyusul setelah seluruh dokumentasi & sinkronisasi readiness terverifikasi)
- **`ujiHash8` Terkunci:** `c9686d15` (`UJI-LOG.md` baris `F1`, `mode=full`, `2026-12-06T15:15:55.823Z`)
- **Sumber Data Eksak:** `docs/audit/rab-92/F1-HIPOTESIS.md`, `docs/audit/rab-92/f1-backtest/REPORT.md`, `docs/audit/rab-92/f1-backtest/results.json`, `docs/audit/rab-92/SCORE.json`

### Apa & Mengapa Dilakukan
1. **Perbaikan Non-Geometri Berbasis Regulasi & Cakupan (`F1-HIPOTESIS.md`, `modul-rab-arena/src/engine/smkk.ts`, `rab.ts`, `data/config.ts`):**
   - **H1 SMKK (`smkk.ts`):** `computeSmkk` menerima `commercialProfile`. Profil `borongan_tukang` dan rumah tinggal 1 lantai `<= 60 m²` (non-tender mikro) dinolkan biaya SMKK tender terpisahnya (`Rp 0`); `kontraktor_swasta` hanya memuat keselamatan lapangan inti (`C`, `F`, `G`, `I`); `hps_pemerintah`/`kustom` menyelaraskan durasi `Math.max(2, Math.ceil(area / 30))`, `workerCount = Math.max(4, Math.min(18, Math.ceil(area / 12)))`, serta menolkan komponen `D` (Asuransi) dan `H` (Konsultasi Ahli) sesuai SE 47/SE/Dk/2026 Lampiran III Tabel III.1 Risiko Kecil (hlm. 240 & 243).
   - **H2 Sanitair & Bug Model (`rab.ts`, `config.ts`):** Menghilangkan hitung ganda `sanitair.bak_mandi` saat `sanitair.set` aktif (kecuali di-override); membatasi `sanitair.toren_pompa` ke `floors > 1 || totalFloorArea >= 75` bila `siteScope.torenPompa` tidak disetel eksplisit; menerapkan `scopeScaleFactor = 0.6` pada `sanitair.set`, `sanitair.septictank`, dan `sanitair.kran` untuk rumah `standar` `<= 45 m²`; serta memperbaiki `createBuildingModel` agar `doors`, `windows`, dan `waterPoints` memakai `bedrooms`/`bathrooms` hasil resolusi.
   - **H3 Eksterior & Utilitas Kerja (`rab.ts`):** Melewati `eksterior.carport` bila `!model.carport || scope.carport === false`, `lantai.paving` bila `!model.carport && !model.siteScope?.pagar`, serta `persiapan.air_listrik_kerja` pada `borongan_tukang` dan `kontraktor_swasta` 1 lantai `<= 45 m²` (kecuali di-override).
2. **Perbaikan Takeoff Geometri & Katalog (`derived.ts`, `structuralTakeoff.ts`, `data/katalog/se-47-2026/katalog.json`, `f1-takeoff.test.ts`):**
   - **Dinding Bersih & Ruang Terbuka (`derived.ts`):** Mengecualikan sisi terbuka `teras`/`carport` dan sekat interior zona *open-plan* (`ruang_tamu`, `ruang_makan`, `ruang_keluarga`, `koridor`, `tangga`, `dapur`) dari pasangan dinding bata neto sambil mempertahankan kontinuitas grid struktur pada bangunan `> 1` lantai; menambahkan `roomCompactFactor` untuk ruang sempit; mengurangi tinggi balok puncak lantai (`0.20 m` lantai teratas / `0.28 m` lantai bawah); serta menolkan `panjangTalang` pada atap pelana 1 lantai.
   - **Bekisting Kolom 1 Lantai (`structuralTakeoff.ts`):** Kolom struktur & kolom praktis rumah 1 lantai yang dicor di antara pasangan bata memakai bekisting 2 sisi terbuka (`ksBekistingSidesFactor = floors === 1 ? 1 : 2` dan `1 * (w + d)` untuk praktis), sedangkan kolom struktur portal `>= 2` lantai tetap 4 sisi.
   - **Anti-Hitung-Ganda Katalog (`katalog.json`):** `dinding.keramik_basah` memakai tinggi `1,2 m` (`standar`) vs `2,0 m` + backsplash (`menengah+`), `lantai.keramik` menggunakan `luas_bangunan_tertutup + luas_teras` agar tidak bertumpuk dengan `eksterior.carport`, dan `lantai.paving` menambahkan syarat `luas_luar * (1 - finishing_standar)`.

### Angka Sebelum vs Sesudah (`BASELINE.json` F0 vs `f1-backtest/results.json` F1, Config `(b)`)

| Split / Metrik | Sebelum (F0 Baseline) | Sesudah (F1) | Perubahan / Target |
|---|---:|---:|---|
| **`kalibrasi` (`n = 10`) — Median Raw Abs Error** | **56.06%** | **28.08%** | **-27.98 pp** |
| **`kalibrasi` `<= 60 m²` (`n = 7`) — Median Raw** | **76.84%** | **30.99%** | **-45.85 pp** |
| **`kalibrasi` — Outlier Ekstrem (`>+40%`/`<-30%`)** | 6 kasus | **2 kasus** | `rab-04` (`-48.09%`), `rab-06a` (`+104.98%`) |
| **`uji` (held-out, `n = 7`) — Median Raw Abs Error** | **20.89%** | **15.37%** | **-5.52 pp** (target akhir `<= 10%`) |
| **`uji` — `% <= 10%`** | **28.57%** | **42.86%** | **+14.29 pp** (`2/7 -> 3/7`) |
| **`uji` — `% <= 15%`** | 42.86% | **42.86%** | Tetap `3/7` (target `>= 60%`) |
| **`uji` `<= 60 m²` (`n = 5`) — Median Raw** | **20.89%** | **20.30%** | **Memenuhi target gate F1 `<= 25%`** |
| **`uji` `> 90 m²` (`rab-21b` 120 m² Padang) — Abs Error** | **22.82%** | **2.24%** | Signed `+22.82% -> -2.24%` (**membaik, tidak memburuk**) |
| **`uji` — Outlier Ekstrem (`>+40%`/`<-30%`)** | **2 kasus** | **1 kasus** | `rab-08` turun **`+61.43% -> +20.30%`** (lolos); tersisa `rab-06b` (`+195.16% -> +119.44%`) |
| **`uji` — Cakupan P10–P90 / Lebar Median** | 71.43% / 39.82% | **71.43% / 40.47%** | Tier tetap **`BELUM T1`** |
| **Takeoff Volume `uji` — Non-Struktur / Struktur** | 17.4% / 62.91% | **20.89% / 64.49%** | Akan ditangani pada Fase Takeoff (F3) |
| **Skor Otomatis `SCORE.json` (sebelum -> sesudah re-score docs)** | **25.34 / 100** (`BASELINE-SCORE.json`, `30.34` pasca-docs F0) | **31.91 / 100** (`32 / 100`) -> **36.91 / 100** (`37 / 100`) | `heldOutAccuracy` `14.59 -> 20.11/35`, `coverage` `0 -> 2.5/15` (`>90m²` `2.5/2.5`), `volumeTakeoff` `2.75 -> 1.3/10`, `docsAndLedgerConsistent` `0/5 -> 5/5` setelah `sync-readiness` & `--check-no-regression` |

### Alasan Status `03-R4` Tetap **`KRITIS`** di Ledger Kesiapan
1. **Masih ada 1 outlier ekstrem held-out (`rab-06b-polmed-tipe30-kopel-medan` `+119.44%`)** dan median raw held-out **`15.37%`** belum mencapai target `<= 10%` (`% <= 15%` masih `42.86% < 60%`).
2. **Takeoff volume held-out belum terkalibrasi penuh:** non-struktur `uji` `20.89%` dan struktur & tanah `uji` `64.49%` masih di atas ambang target.
3. **Gerbang manusia & tier kepercayaan belum terpenuhi:** status masih **`BELUM T1`** (`P10–P90 uji = 71.43% < 80%`, `0` proyek realisasi lapangan non-sintetik di `data/kalibrasi/realisasi-terverifikasi.json`, gerbang `10` poin tertunda) dan skor otomatis `SCORE.json` (`31.91 / 100` sebelum re-score docs) masih berada di bawah plafon tanpa gerbang manusia (`85 / 100`). Oleh karena itu `03-R4` wajib tetap **`KRITIS`** dan skor Modul `03` pada ledger kesiapan tetap ditahan di **`64 / 100` (`SIAP_TERBATAS`, maks. `74/100`)**.

### Verdict QA Fase F1
- **LULUS Gerbang F1 (`<= 60 m²` held-out `<= 25%` tercapai di `20.30%`, tanpa regresi `> 90 m²` `22.82% -> 2.24%`), tetapi `03-R4` tetap `KRITIS`:** Menunggu penyelarasan harga/waktu (F2), takeoff struktur/non-struktur (F3), kasus spesifik & outlier `rab-06b` (F4–F6), serta gerbang data manusia.

---

## Fase F2 — Pisahkan Efek Waktu & Data

- **Tanggal:** `2026-12-06`
- **Branch / Worktree:** `feat/rab-92-jujur` (`/Users/user/.gemini/antigravity/brain/1acadf70-911d-41c6-8f57-4f66ab3dc0e9/scratch/rab-92-jujur`)
- **Commit Dasar F1:** `8dfee8dd` (commit F2 menyusul setelah `PROGRESS.md`, `sync-readiness`, dan verifikasi `score-rab-readiness.ts` lolos)
- **`ujiHash8` Terkunci:** `c9686d15` (`UJI-LOG.md` baris `F2`, `mode=full`, `2026-12-06T16:04:08.689Z`)
- **Sumber Data Eksak:** `docs/audit/rab-92/F2-WAKTU-HARGA.md`, `docs/audit/rab-92/CAKUPAN-SSH.md`, `docs/audit/rab-92/f2-backtest/REPORT.md`, `docs/audit/rab-92/f2-backtest/results.json`, `docs/audit/rab-92/SCORE.json`

### Apa & Mengapa Dilakukan
1. **Tanggal Acuan Tunggal & Eskalasi IHPB Khusus `bahan` (`modul-rab-arena/src/engine/eskalasi.ts`, `priceResolver.ts`, `backtest.ts`):**
   - Menetapkan `UNIFIED_PRICE_REF_DATE = "2026-11"` (`BPS IHPB` basis `2023=100`, titik `2026-11 = 113,49`) dan membatasi eskalasi IHPB hanya pada `jenis === "bahan"` (`IHPB_APPLICABLE_JENIS` / `isIhpbEligibleJenis`), sehingga komponen `tenaga` (`L.01–L.05`) dan `alat` tidak lagi dinaikkan `+11,11%` memakai indeks material.
   - Mempertahankan `sumberJenis` asli (`"ssh_daerah"` / `"riset_resmi"`) pada `maybeApplyEskalasi` di `priceResolver.ts` (tidak lagi menimpa menjadi `"eskalasi"`), menetapkan `tanggalBerlaku = "${esc.periodeTujuan}-01"` (`2026-11-01`), serta mencatat jejak formula di `sumber` agar indikator `hargaDasar` dan provenance tetap jujur (`0% -> 35%–42%` pada `kalibrasi`).
   - Memperbarui pelaporan `backtest.ts` agar menyertakan `unifiedRefDate: "2026-11"`, memisahkan `pre2023` (`tahunHarga < 2023`) tanpa ekstrapolasi IHPB, dan menjaga headline resmi pada skor mentah (`raw`) split `uji`.
2. **Perbaikan Pemetaan Komponen, Ekstraksi SSH & Validitas Provenance (`data/harga/pemetaan-komponen.json`, `modul-rab-arena/scripts/harga/ekstrak-ssh.ts`, `referensi-nasional.ts`):**
   - Memperbaiki pola pencocokan umum di `pemetaan-komponen.json` (mengecualikan box MCB kosong dari `B.PNL`, kayu kelas I/II/Meranti Batu dari `B.KYU.BKS` + menambah ejaan `begesting`, memisahkan cat eksterior/dasar & kemasan massa `kg` untuk `B.CAT*`/`B.WPF`, memulihkan `Batu Bata` untuk `B.BTR*`, menyaring panjang `B.DLK`, menyamakan `requirePattern` `zak` pada `B.SMN*`, dan mengecualikan genteng aksesori dari `B.GTG.BTN.BH`).
   - Menambahkan dukungan token satuan `bt`/`galon` dan pembacaan baris prefix spesifikasi tabel multi-baris Cimahi di `ekstrak-ssh.ts`, serta memakai median `tanggalBerlaku` (`2025-01-01`) di `referensi-nasional.ts` agar eskalasi antar-komponen konsisten.
   - Hasil ekstraksi `2026-Q4` (`referensi-draft.json`): **`268`** entri total dengan **`253` entri non-outlier** (`+10` dari `243` di F1) yang **`100%` (`253/253`)** memiliki sumber + nomor halaman valid (atau `lokasi: "nasional"` dengan `sourceId: "median-ssh-ikk-2025"` terhubung IKK BPS 2025).
3. **Dokumentasi Cakupan SSH & Analisis Waktu vs Data (`docs/audit/rab-92/CAKUPAN-SSH.md`, `F2-WAKTU-HARGA.md`):**
   - `CAKUPAN-SSH.md` membuktikan kecocokan IKK BPS 2025 = **`17/17` kasus** (`552` entri = `38` provinsi + `514` kab/kota), sedangkan kecocokan SSH Pemda lokal `2026-Q4` = **`2/17` kasus** (Kota Banjarmasin pada `rab-07` & `rab-08`); **`15/17` kasus** lainnya jatuh ke `Ref nasional × IKK BPS 2025` untuk `47` komponen terpetakan (`121` komponen lain tetap di default `katalog.json`).
   - `F2-WAKTU-HARGA.md` mendokumentasikan dekomposisi eksperimen `kalibrasi` (`(a)` vs `(b0)` vs `(b1)` vs `(b_curr)`) sebelum pembukaan hasil held-out `uji`.

### Angka Held-Out F2 (`uji`, Config `(b)` vs `(a)` & Progres F1 -> F2)

| Metrik Held-Out `uji` (`n = 7` kecuali disebut) | Config `(a)` F2 (Tanpa `2026-Q4`) | Config `(b)` F1 | Config `(b)` F2 | Keterangan / Perbandingan |
|---|---:|---:|---:|---|
| **Raw Median Abs Error (`uji`)** | `14.21%` | `15.37%` | **`16.58%`** | `(b)` +2.37 pp vs `(a)` |
| **Raw Mean Abs Error (`uji`)** | `30.33%` | `27.84%` | **`28.71%`** | `(b)` **membaik** `-1.62 pp` dari `(a)` (`30.33%`) |
| **`uji` `ihpb2023Plus` (`n = 6`) — Median Raw** | `18.11%` | `12.15%` | **`15.51%`** | `(b)` **membaik** `-2.60 pp` vs `(a)` (`18.11%`) |
| **`uji` Luas `<= 45 m²` (`smallUpTo45`, `n = 5`)** | `22.01%` | `20.30%` | **`18.69%`** | `(b)` **membaik** vs `(a)` (`22.01%`) & F1 (`20.30%`); lolos ambang `<= 20%` (`2.5/2.5` skor cakupan) |
| **`uji` Luas `> 90 m²` (`rab-21b` 120 m², `n = 1`)** | `4.78%` | `2.24%` | **`6.27%`** | Tetap kuat di bawah target `<= 10%` (`2.5/2.5` skor cakupan) |
| **`uji` Tahun `< 2023` (`pre2023`, `rab-08`, `n = 1`)** | `9.36%` | `20.30%` | **`16.58%`** | Dilaporkan terpisah secara mentah tanpa ekstrapolasi IHPB (`rab-08` membaik dari F1 `20.30%`) |
| **Uji 2 — Akurasi Harga Satuan (`66` pasangan, 4 kasus)** | — | `57.43%` | **`53.86%`** | **Membaik `-3.57 pp`** (`priceOverrides` `rab-20`: `76.70% -> 74.57%`) |
| **`uji` Outlier Ekstrem (`>+40%`/`<-30%`) & P10–P90** | `1` / `57.14%` | `1` / `71.43%` | **`1` / `57.14%`** | Outlier `rab-06b` turun `+119.44% -> +111.94%`; tier tetap **`BELUM T1`** |
| **Skor Otomatis `SCORE.json` (F1 -> F2 pasca-sync)** | — | `36.91 / 100` (`37`) | **`44.25 / 100` (`44`)** | `39.25` sebelum `PROGRESS.md` & `sync-readiness`; setelah sinkronisasi menjadi **`44.25`** (`priceData` penuh **`10/10`**, `<=45m² & >90m²` **`5/5`**, `docsAndLedgerConsistent` **`5/5`**) |

### Keterbatasan Terdokumentasi & Status `03-R4 [KRITIS]`
1. **Selisih waktu harga material `2026-11` terhadap korpus historis `2020–2025` (gabungan `2014–2026`):** Eskalasi IHPB ke `2026-11` menaikkan tingkat harga komponen `bahan` menjadi acuan akhir 2026, sehingga saat dibandingkan mentah terhadap RAB historis `2020–2025` (termasuk `rab-08` tahun `2020` & `rab-07` tahun `2022`) timbul selisih inflasi lintas-tahun yang melebar pada metrik `raw` meski kasus `2024–2025` berIKK akurat dan `mean` membaik (`28.71%` vs `30.33%`).
2. **Cakupan SSH Pemda lokal masih `2/17` kasus:** Hanya **Kota Banjarmasin** (`rab-07`, `rab-08`) yang punya SSH Pemda lokal `2026-Q4`; **`15/17`** kasus lainnya memakai `47` komponen nasional `× IKK BPS 2025` dan `121` komponen katalog masih memakai harga default `katalog.json`.
3. **Blocker `03-R4` wajib tetap `KRITIS`:** Held-out raw median `16.58%` (`> 10%`), `% <= 15%` = `42.86%` (`< 60%`), masih ada `1` outlier ekstrem (`rab-06b` `+111.94%`), takeoff struktur `uji` = `64.49%` (non-struktur `20.89%`), `0` realisasi lapangan non-sintetik (`BELUM T1`), dan skor otomatis `44.25 / 100` (plafon `85/100` tanpa 2 gerbang manusia).

### Verdict QA Fase F2
- **LULUS Gerbang F2 (pemisahan efek waktu IHPB bahan-only ke `2026-11`, provenance `253/253` `100%` valid, `CAKUPAN-SSH.md` `2/17` & IKK `17/17`, Uji 2 `57.43% -> 53.86%`, skor otomatis naik `36.91 -> 44.25`), `03-R4` tetap `KRITIS`:** Siap melangkah ke Fase Takeoff Struktur & Non-Struktur (F3).

---

## Fase F3 — Cakupan 7 Item Hilang & Guard Anti-Hitung-Ganda

- **Tanggal:** `2026-12-06`
- **Branch / Worktree:** `feat/rab-92-jujur` (`/Users/user/.gemini/antigravity/brain/1acadf70-911d-41c6-8f57-4f66ab3dc0e9/scratch/rab-92-jujur`)
- **Commit Dasar F2:** `bfc19c43` (commit F3 menyusul setelah `PROGRESS.md`, `sync-readiness`, dan verifikasi `score-rab-readiness.ts` lolos)
- **`ujiHash8` Terkunci:** `c9686d15` (`UJI-LOG.md` baris `F3`, `mode=full`, `2026-12-06T16:25:39.650Z`)
- **Sumber Data Eksak:** `docs/audit/rab-92/f3-backtest/REPORT.md`, `docs/audit/rab-92/f3-backtest/item-hilang.json`, `docs/audit/rab-92/f3-backtest/results.json`, `docs/audit/rab-92/SCORE.json`, `docs/audit/rab-92/SCORE.md`

### Apa & Mengapa Dilakukan
1. **Penutupan 7 Kategori Item Hilang & Kejujuran Label Komposit (`data/katalog/se-47-2026/katalog.json`, `types.ts`, `variables.ts`, `derived.ts`, `config.ts`):**
   - Menambahkan `SiteScope` di `modul-rab-arena/src/data/types.ts` (`drainase`, `panjangDrainase`, `railingBalkon`, `panjangRailingBalkon`, `pilarFasad`, `kanopi`, `luasKanopi`, `platTipis`, `volPlatTipis`) dan meneruskan `siteScope` pada `createBuildingModel` (`modul-rab-arena/src/data/config.ts`).
   - Menambahkan variabel turunan di `modul-rab-arena/src/geometry/variables.ts` dan `derived.ts` (`panjang_railing_balkon`, `atap_datar`, `panjang_drainase`, `luas_drainase_aktif`, `jumlah_pilar_fasad`, `luas_kanopi_aktif`, `vol_plat_tipis`, `tampak_kanopi`, `tampak_balkon`, `tampak_kolom`) agar item eksterior/balkon/plat tipis hanya aktif sesuai kondisi bangunan (`finishing !== "standar"` atau `siteScope` eksplisit) tanpa menggelembungkan rumah standar 1 lantai.
   - Memperluas `data/katalog/se-47-2026/katalog.json` dari **`67 -> 72` `workItems`** dan **`134 -> 137` analisis** (menutup 7 kategori temuan: drainase `eksterior.drainase` / `A.EKS.DRAINASE`, pilar fasad `eksterior.pilar_fasad` / `A.EKS.PILAR_FASAD`, kanopi `eksterior.kanopi`, railing balkon `tangga.railing_balkon`, plat beton tipis `struktur.plat_beton_tipis` / `A.STR.PLAT_TIPIS`, serta pemetaan `pondasi.aanstamping`, `tanah.urug_pasir_pondasi`, `lantai.rabat_kerja`, `dapur.meja_beton`, `listrik.sambungan_utilitas`, `sanitair.septictank`).
   - **Aturan A5:** Seluruh analisis `komposit` di `katalog.json` (termasuk `A.SNT.PRN_RUMAH`, `A.SNT.SEPTIK_RUMAH`, `A.DPR.MEJA_BETON`, `A.EKS.DRAINASE`, `A.EKS.PILAR_FASAD`, `A.STR.PLAT_TIPIS`) diberi label jujur **`keyakinan: "belum"`** & **`verifikasiMetode: "belum"`** sehingga tidak pernah diklaim `verified: true` atau `Akurat`.
2. **Guard Anti-Hitung-Ganda & `scopeCheck` (`modul-rab-arena/src/engine/rab.ts`):**
   - Menambahkan `seenWorkItemIds` di `prepare()` (untuk `[...catalog.workItems, ...facadeItems]` dan `extraItems`) guna mencegah `workItemId` duplikat masuk ke `rab.items`, serta guard saling eksklusif antara paket katalog dan elemen tampak/facade: `eksterior.kanopi` vs `tampak.kanopi`, `tangga.railing_balkon` vs `tampak.balkon`, `eksterior.carport` vs `tampak.carport`, dan `sanitair.bak_mandi` vs `sanitair.set`.
   - Mengaktifkan `scopeCheck(model)` di `computeRab()` (`ok` untuk `1–2` lantai `<= 300 m²` tanah `baik`/`sedang`; `warning` untuk `3` lantai atau tanah `buruk`; `out_of_scope` untuk `> 300 m²` atau `>= 4` lantai yang menurunkan `label` dari `"RAB DETAIL"` menjadi `"INDIKATIF"` meski kelengkapan `100%` dan menyertakan alasan di `warnings`).
3. **Suite Pengujian Otomatis Baru (`antiDoubleCount.test.ts`, `scopeCheck.test.ts`, `se47Accuracy.test.ts`):**
   - `modul-rab-arena/src/engine/antiDoubleCount.test.ts`: **`5/5`** tes lulus (kanopi facade vs katalog, balkon vs railing balkon, carport/keramik/sanitair/aanstamping-pasir pondasi, dedupe `seenWorkItemIds`, dan Rule A5 komposit `verified === false`).
   - `modul-rab-arena/src/engine/scopeCheck.test.ts`: **`4/4`** tes lulus (`ok`, `warning`, `out_of_scope`, serta penurunan label `"INDIKATIF"` di `computeRab`).
   - `modul-rab-arena/src/data/se47Accuracy.test.ts`: ditambah uji cakupan 7 kategori item hilang + kejujuran label komposit `belum`.

### Angka Sebelum vs Sesudah (`f2-backtest` F2 vs `f3-backtest` F3, Held-Out `uji` Config `(b)`)

| Metrik / Kategori | Sebelum (F2 Pasca-Sync) | Sesudah (F3 Pra-Sync) | Perubahan / Keterangan |
|---|---:|---:|---|
| **Katalog (`workItems` / `analisis`)** | `67` / `134` | **`72` / `137`** | `+5 workItems`, `+3 analisis` (`keyakinan: "belum"`, `verifikasiMetode: "belum"`) |
| **`uji` (`n = 7`) — Median Raw Abs Error `(b)`** | `16.58%` | **`18.69%`** | `+2.11 pp` karena aktivasi item nyata baru (drainase/kanopi/railing balkon/plat tipis) pada kasus `menengah`/tambahan; sementara `% <= 10%` naik **`14.29% -> 42.86%`** (`1/7 -> 3/7`) dan `ihpb2023Plus` membaik **`15.51% -> 13.41%`** |
| **`uji` — `heldOutAccuracy` (`SCORE.json`)** | `17.95 / 35` | **`15.84 / 35`** | `medianRaw = 6.31/15`, `% <= 15% = 42.86%` (`5.72/10`), `P10-P90 = 57.14%` (`3.81/5`), outlier ekstrem `1` (`rab-06b` `+111.94%`, `0/5`) |
| **`uji` — Takeoff Volume (`non-struktur` / `struktur`)** | `20.89%` / `64.49%` | **`20.89%` / `64.49%`** | `volumeTakeoff = 1.3 / 10` (belum disentuh; masuk fase takeoff berikutnya) |
| **Kategori `Cakupan` (`coverage`, `SCORE.json`)** | **`5 / 15`** | **`15 / 15`** | **`+10 poin` penuh:** `top7AndAntiDoubleCount = 5/5`, `scopeCheckTested = 5/5`, `smallUpTo45Uji = 2.5/2.5` (`18.81% <= 20%`), `over90m2Uji = 2.5/2.5` (`6.27% <= 10%`) |
| **Kategori `Data Harga` (`priceData`)** | `10 / 10` | **`10 / 10`** | `unifiedRefDate = "2026-11"`, `253` non-outlier valid, `CAKUPAN-SSH.md` `2/17` |
| **Kategori `Realisasi Lapangan` [GERBANG MANUSIA]** | `0 / 10` | **`0 / 10`** | `realisasiFileExists = false`, `tierAchieved = BELUM T1` |
| **Kategori `Produksi & Kualitas` (`productionQuality`)** | `10 / 20` | **`5 / 20`** pra-sync -> **`10 / 20`** pasca-sync | `ciWorkflow = 5/5`, `docsAndLedgerConsistent = 0/5 -> 5/5` (`syncReadinessOk = true`) |
| **Skor Otomatis Total (`SCORE.json`)** | `44.25 / 100` (`44`) | **`47.14 / 100`** (`47`) -> **`52.14 / 100`** (`52`) | Terverifikasi `score-rab-readiness.ts --verify-ci --check-no-regression` setelah `sync-readiness` |
| **Readiness Ledger Modul `03` (`froyek-readiness.json`)** | **`64 / 100`** (`SIAP_TERBATAS`) | **`64 / 100`** (`SIAP_TERBATAS`) | `03-R4` tetap **`KRITIS`** (plafon `74/100` di ledger, `85/100` pada skor otomatis tanpa 2 gerbang manusia) |

### Alasan Status `03-R4` Tetap **`KRITIS`** (Rule A1)
1. **Realisasi lapangan masih `0` proyek non-sintetik** (`data/kalibrasi/realisasi-terverifikasi.json` belum ada) dan tier kepercayaan tetap **`BELUM T1`** (`P10–P90 uji = 57.14% < 80%`).
2. **Held-out raw median `18.69%` (`> 10%`) & takeoff struktur `uji` masih `64.49%`**, serta masih ada `1` outlier ekstrem held-out (`rab-06b-polmed-tipe30-kopel-medan` `+111.94%`).
3. **Plafon skor otomatis tanpa 2 gerbang manusia adalah `85/100`** dan `03-R4` sebagai 1 blocker `KRITIS` menahan skor Modul `03` di **`64/100` (`SIAP_TERBATAS`, maks. `74/100`)**.

### Verdict QA Fase F3
- **LULUS Gerbang Cakupan F3 (`coverage = 15/15`, `antiDoubleCount.test.ts` `5/5`, `scopeCheck.test.ts` `4/4`, katalog `67 -> 72` workItems & `134 -> 137` analisis dengan seluruh komposit berlabel jujur `keyakinan: "belum"` & `verifikasiMetode: "belum"`), `03-R4` tetap `KRITIS`.**

---

## Fase F4 — Takeoff Struktur & Non-Struktur

- **Tanggal:** `2026-12-06`
- **Branch / Worktree:** `feat/rab-92-jujur` (`/Users/user/.gemini/antigravity/brain/1acadf70-911d-41c6-8f57-4f66ab3dc0e9/scratch/rab-92-jujur`)
- **Commit Dasar F3:** `9b0b5cfa` (commit F4 menyusul setelah `PROGRESS.md`, `sync-readiness`, dan verifikasi `score-rab-readiness.ts` lolos)
- **`ujiHash8` Terkunci:** `c9686d15` (`UJI-LOG.md` baris `F4`, `mode=full`, `2026-12-06T16:45:31.783Z`, 1× eksekusi held-out sesuai Rule A2)
- **Sumber Data Eksak:** `docs/audit/rab-92/F4-TAKEOFF-GEOMETRI.md`, `docs/audit/rab-92/f4-backtest/REPORT.md`, `docs/audit/rab-92/f4-backtest/results.json`, `docs/audit/rab-92/SCORE.json`, `docs/audit/rab-92/SCORE.md`

### Apa & Mengapa Dilakukan
1. **Perbaikan Umum Berbasis Geometri & SNI Tanpa Hardcode ID/Kota (`Rule A3: 0 hardcode`, disetel hanya pada split `kalibrasi` dalam 3 iterasi):**
   - **`modul-rab-arena/src/geometry/derived.ts`:** Melacak `groundCarportArea` dan mengecualikan area carport lantai dasar dari `roofProjectedArea` rumah 1 lantai agar tidak terjadi hitung ganda antara rangka/penutup atap utama dan `eksterior.carport`/`eksterior.kanopi`; menerapkan `effectiveOverhang = overhang * 0.75` pada atap `pelana` (sopi-sopi memiliki tritisan lebih pendek); menyesuaikan penampang galian & pondasi menerus SNI (`lebar_galian_pondasi = 0.85 m` batu kali / `0.60 m` footplat, `dalam_galian = 0.90 m` 1 lt / `0.95 m` 2 lt / `0.55 m` footplat, `penampang_pondasi = 0.24 m²` 1 lt / `0.30 m²` 2 lt / `0.14 m²` footplat); serta menghitung `jumlah_titik_listrik` berbasis jumlah ruang/kamar/lantai bila `!assumptions.electrical?.confirmed` (dan menghormati input pengguna saat `confirmed === true`).
   - **`modul-rab-arena/src/geometry/structuralTakeoff.ts`:** Menaikkan `panjangPondasiMenerus` `batu_kali` menjadi `groundPerimeter + groundInteriorWallLength * 0.65`, menyelaraskan dimensi `aanstampingM3` (`0.75 × 0.15 m`) dan `urugPasirPondasiM3` (`0.65 × 0.06 m`), serta mengecualikan `groundCarportArea` dari `lantaiKerjaM3` (`max(0, groundArea - groundCarportArea) * 0.05`).
   - **`data/katalog/se-47-2026/katalog.json`:** Menyelaraskan `persiapan.bersih` ke `"luas_tanah"` (konsisten dengan `persiapan.pembersihan_akhir`), memperbarui `tanah.urug` menjadi `"(panjang_pondasi_menerus * lebar_galian_pondasi * dalam_galian + vol_galian_footplat) * 0.32"`, serta membulatkan titik listrik ke bilangan bulat (`listrik.lampu = "round(jumlah_titik_listrik * 0.63)"`, `listrik.stop_kontak = "jumlah_titik_listrik - round(jumlah_titik_listrik * 0.63)"`).
   - **`modul-rab-arena/src/geometry/f4-takeoff.test.ts`:** Menambahkan suite regresi properti fisis-geometris (konservasi volume galian > pasangan + aanstamping + pasir + urugan kembali, monotonisitas skala 36/60/120 m², pengecualian carport dari atap 1 lt & rabat lantai kerja, proporsi `luas_dinding_luar + luas_dinding_dalam_cat === 2 * luas_dinding_bersih`, bilangan bulat titik listrik, dan penghormatan override pengguna saat `confirmed: true`).

### Angka Sebelum vs Sesudah (`kalibrasi` & 1× Eksekusi Held-Out `uji` Config `(b)`)

| Split / Metrik | Sebelum (F3 Pasca-Sync) | Sesudah (F4) | Perubahan / Status |
|---|---:|---:|---|
| **`kalibrasi` Volume `non_struktur` (44 pairs)** | `13.09%` | **`10.07%`** | **-3.02 pp** (mean `19.73% -> 15.11%`; lolos target `<= 12%` di `kalibrasi`) |
| **`kalibrasi` Volume `struktur_tanah` (15 pairs)** | `60.06%` | **`23.17%`** | **-36.89 pp** (mean `55.12% -> 30.68%`; lolos target `<= 25%` di `kalibrasi`) |
| **`kalibrasi` Volume Total (59 pairs)** | `16.57%` | **`11.96%`** | **-4.61 pp** (mean `28.73% -> 19.07%`) |
| **`kalibrasi` Total Config `(b)` `> 90 m²` (`rab-21a`, n=1)** | `1.34%` | **`0.21%`** | **-1.13 pp** (`-0.21%` signed; `meanPackageMape` `34.46% -> 23.92%`) |
| **`kalibrasi` Total Config `(b)` (`n=10`)** | `27.05%` | **`28.31%`** | Outlier ekstrem tetap `2` (`rab-04` `-47.29%`, `rab-06a` `+107.06%`); `skorRubrik` `89.57 -> 91.49` |
| **`uji` Volume `non_struktur` (`nonStrukturUjiMedianPctDiff`, 32 pairs)** | `20.89%` | **`13.54%`** | **-7.35 pp** (`4.36 / 5`; selisih `+1.54 pp` di atas target ketat `<= 12%`) |
| **`uji` Volume `struktur_tanah` (`strukturUjiMedianPctDiff`, 14 pairs)** | `64.49%` | **`31.28%`** | **-33.21 pp** (`3.74 / 5`; selisih `+6.28 pp` di atas target ketat `<= 25%`) |
| **Skor Kategori `volumeTakeoff` (`SCORE.json`)** | `1.30 / 10` | **`8.10 / 10`** | **`+6.80 poin`** (gabungan 105 pairs: `22.14% -> 12.44%`) |
| **`uji` (`n=7`) Config `(b)` — `medianRawPctError`** | `18.69%` | **`14.96%`** | **-3.73 pp** (`10.04 / 15`; `ihpb2023Plus` `n=6` membaik `13.41% -> 10.85%`) |
| **`uji` Config `(b)` — `pctWithin15` (`<= 15%`)** | `42.86%` | **`57.14%`** | **`+14.28 pp`** (`3/7 -> 4/7`, `9.29 / 10`; `% <= 10%` tetap `42.86%`) |
| **`uji` Config `(b)` — `pctInP10P90` (`P10–P90`)** | `57.14%` | **`71.43%`** | **`+14.29 pp`** (`5/7`, `4.76 / 5`, lebar median `38%`) |
| **`uji` Config `(b)` — `<= 45 m²` (`n=5`) & `> 90 m²` (`n=1`)** | `18.81%` / `6.27%` | **`15.35%` / `5.20%`** | Keduanya membaik dan tetap memenuhi skor `coverage` penuh (`15 / 15`) |
| **`uji` Config `(b)` — Outlier Ekstrem (`>+40%`/`<-30%`)** | `1` (`+111.94%`) | **`1` (`+121.67%`)** | `rab-06b-polmed-tipe30-kopel-medan` (`0 / 5`); tier tetap **`BELUM T1`** |
| **Skor Kategori `heldOutAccuracy` (`SCORE.json`)** | `15.84 / 35` | **`24.09 / 35`** | **`+8.25 poin`** |
| **Skor Otomatis Total (`SCORE.json`, pra-sync -> pasca-sync)** | `52.14 / 100` | **`62.19 / 100`** (`62`) -> **`67.19 / 100`** (`67`) | `+5` dari `docsAndLedgerConsistent` pasca-`sync-readiness`; plafon tanpa 2 gerbang manusia = `85 / 100` |
| **Readiness Ledger Modul `03` (`froyek-readiness.json`)** | `64 / 100` (`SIAP_TERBATAS`) | **`64 / 100` (`SIAP_TERBATAS`)** | `03-R4` wajib tetap **`KRITIS`** (maks. `74/100` di ledger sesuai Rule A1) |

### Status Jujur Gerbang F4 (`TERTUNDA`) & Penyebab Selisih Held-Out `uji`
- **Status Gerbang Ketat F4 (`non_struktur <= 12%` & `struktur_tanah <= 25%` pada held-out `uji`):** **`TERTUNDA`**. Meskipun split `kalibrasi` lolos kedua target (`10,07% <= 12%` dan `23,17% <= 25%`), hasil 1× eksekusi held-out `uji` berhenti di **`13,54%`** (`+1,54 pp` di atas `12%`) dan **`31,28%`** (`+6,28 pp` di atas `25%`). Sesuai Rule A2, split `uji` hanya dijalankan 1× per fase dan **dilarang** melakukan penyetelan ulang terhadap korpus uji.
- **Penyebab & Hipotesis Teknis:**
  1. **Perbedaan kedalaman pondasi telapak / tanah keras lokal & kontur antar dokumen:** Dokumen di daerah berkontur atau tanah aluvial lunak (seperti `rab-09b` Pagar Alam dengan galian `91 m³` / pasangan batu `32,76 m³` dan `rab-18b` Samarinda) membutuhkan pondasi lebih dalam/lebar dibanding tanah sedang (`rab-21b` Padang), sedangkan `rab-08` Banjarmasin memakai tipologi galian dangkal (`7 m³`) dengan porsi beton struktural besar (`12,60 m³`).
  2. **Proporsi galian vs pasangan di daerah bervariasi tanpa data sondir/gambar pondasi:** Tanpa input terkonfirmasi pengguna (`sondir`, kedalaman tanah keras, atau gambar pondasi), satu asumsi default tanah sedang menjaga keseimbangan lintas daerah agar tidak menggelembungkan proyek normal, sehingga selisih struktural lokal baru dapat ditutup melalui input konfirmasi geometri/tanah pengguna serta kalibrasi per daerah pada fase berikutnya.
- **Alasan `03-R4` Tetap `KRITIS`:** Gerbang ketat F4 di `uji` masih `TERTUNDA`, `medianRawPctError` `uji` `14,96%` (`> 10%`), masih ada `1` outlier ekstrem `rab-06b` (`+121,67%`), `0` proyek realisasi lapangan non-sintetik (`BELUM T1`), dan `2` gerbang manusia masih terbuka (plafon otomatis `85/100`).

### Verdict QA Fase F4
- **PROGRES SIGNIFIKAN (`volumeTakeoff` `1,30 -> 8,10/10`, `heldOutAccuracy` `15,84 -> 24,09/35`, `SCORE.json` `52,14 -> 67,19/100` pasca-sync, `kalibrasi` lolos `10,07%` & `23,17%`), tetapi Gerbang Ketat F4 (`<=12%` & `<=25%` pada `uji`) berstatus `TERTUNDA` (`13,54%` & `31,28%`) dan `03-R4` wajib tetap `KRITIS`.**

---

## Fase F5 — Kalibrasi Ketidakpastian P10–P90 & Transparansi UI

- **Tanggal:** `2026-12-06`
- **Branch / Worktree:** `feat/rab-92-jujur` (`/Users/user/.gemini/antigravity/brain/1acadf70-911d-41c6-8f57-4f66ab3dc0e9/scratch/rab-92-jujur`)
- **Commit Dasar F4:** `b0e61d1b` (commit F5 menyusul setelah `PROGRESS.md`, `sync-readiness`, dan verifikasi `score-rab-readiness.ts` lolos)
- **`ujiHash8` Terkunci:** `c9686d15` (`UJI-LOG.md` baris `F5`, `mode=full`, `2026-12-06T17:07:25.402Z`, 1× eksekusi held-out sesuai Rule A2)
- **Sumber Data Eksak:** `docs/audit/rab-92/F5-KALIBRASI-MC.md`, `docs/audit/rab-92/kalibrasi-latest/REPORT.md`, `docs/audit/rab-92/f5-backtest/REPORT.md`, `docs/audit/rab-92/f5-backtest/results.json`, `docs/audit/rab-92/SCORE.json`, `docs/audit/rab-92/SCORE.md`

### Apa & Mengapa Dilakukan
1. **Model Faktor Bersama (*Common-Factor* Monte Carlo) Terkalibrasi MAD/IQR (`modul-rab-arena/src/data/config.ts`, `modul-rab-arena/src/engine/rab.ts`, `modul-rab-arena/src/engine/uncertainty.test.ts`):**
   - Mengatasi penyempitan variansi semu (*artificial variance collapse*, $\sqrt{H} \approx 0,21$) akibat penarikan acak independen antar item pekerjaan dan antar jenis komponen (`tenaga`, `bahan`, `alat`) dengan memperbarui `CONFIG.uncertainty` di `config.ts` (`hargaBelum = 0.17`, `hargaIkkNasional = 0.105`, `hargaTerverifikasi = 0.06`, `hargaBasiTambahan = 0.05`, `koefisienBelum = 0.11`, `koefisienTerverifikasi = 0.05`, `volumeTerkonfirmasi = 0.04`, `luasBelumKonfirmasi = 0.12`, `lokasiBelumKonfirmasi = 0.06`, `strukturBelumKonfirmasi = 0.20`, `strukturTerkonfirmasi = 0.04`, `korelasiHarga = 0.58`, `korelasiVolume = 0.58`, `korelasiKoefisien = 0.60`).
   - Memperbarui `prepare()` dan `monteCarloRange()` di `rab.ts` untuk membedakan harga referensi nasional berindeks `IKK` (`sumberJenis === "riset_resmi"` & pola `\bIKK\b` -> `hargaIkkNasional`) dari harga lokal terverifikasi, serta mendekomposisi guncangan menjadi faktor pasar/takeoff/produktivitas bersama + faktor struktur/tanah bersama (`!model.structureConfirmed`).
   - Seluruh parameter dikalibrasi **murni dari sebaran robust MAD/IQR residual split `kalibrasi`** (`n = 10`, non-ekstrem `n = 8` dengan $\text{SD}(y_i) = 23,59\% \implies$ lebar teoritis 80% $= 60,47\%$; tanpa hardcode kasus/kota dan tanpa menyentuh `uji` maupun rubrik `score-rab-readiness.ts`): cakupan `kalibrasi` Config `(b)` naik **`30,00% -> 60,00%`** (`3/10 -> 6/10`) dengan lebar median **`38,51% -> 60,06%`** (Config `(a)`: `30,00% -> 60,00%`, lebar `40,47% -> 60,88%`).
   - Menambahkan `modul-rab-arena/src/engine/uncertainty.test.ts` (**`6/6`** tes lulus): memverifikasi `P10 < total < P90` dengan lebar realistis `15%–90%` (`36`/`70`/`120` m²), determinisme seed tetap, proyek asumsi lebih lebar daripada proyek terkonfirmasi & harga lokal terverifikasi, serta penurunan lebar interval saat `area` dan `structureConfirmed` dikonfirmasi.
2. **Peningkatan Transparansi UI Rentang P10–P90 (`modul-rab-arena/src/ui/screens/RabDetail.tsx`, `modul-rab-arena/src/ui/ui.test.tsx`):**
   - Memperbarui kartu total pada `RabDetail.tsx` (`data-testid="p10-p90-range"`) untuk menampilkan nilai rupiah exact `P10` (`rab-p10`) dan `P90` (`rab-p90`), persentase lebar rentang & penyimpangan terhadap estimasi utama (`rab-p10-p90-spread`), serta keterangan eksplisit tingkat keyakinan **`80%`** berdasarkan konfirmasi data proyek dan sumber harga.
   - Menambahkan tes DOM pada `modul-rab-arena/src/ui/ui.test.tsx` (`5/5` tes pada `ui.test.tsx` lulus).
3. **Penyelarasan Invarian `cepat vs detail` (`0%` Selisih Total) & Dampak Jujur pada Takeoff Non-Struktur (`modul-rab-arena/src/geometry/derived.ts`, `modul-rab-arena/src/data/config.ts`):**
   - Memindahkan estimasi default `electricalPoints` dari cabang `assumptions.electrical?.confirmed` di `derived.ts` ke `createBuildingModel` (`config.ts`: `Math.max(6, Math.ceil(fp.total / 7), Math.round(bedrooms * 2.5 + bathrooms * 1.5 + (floors > 1 ? 5 : 3)))`), dan menyederhanakan `derived.ts` menjadi `const jumlahTitikListrik = model.electricalPoints;`.
   - Perbaikan ini menghilangkan perbedaan volume `listrik.titik` saat `confirmAll(quick)` mengubah `assumptions.electrical.confirmed` dari `false` ke `true`, sehingga seluruh **`41/41`** tes `engine.test.ts` lulus (termasuk `cepat vs detail 0%` selisih total untuk `100/150/200` m² dan `listrik.titik = 11` saat `electricalPoints: 11`).
   - **Dampak jujur pada `nonStrukturUjiMedianPctDiff`:** Penyeragaman rumus default `electricalPoints` di `createBuildingModel` sedikit menggeser estimasi jumlah titik listrik pada kasus `uji` yang tidak menetapkan `electricalPoints` secara eksplisit, sehingga `nonStrukturUjiMedianPctDiff` bergeser **`13,54% -> 15,65%`** (`volumeTakeoff` `8,10 -> 7,22 / 10`), sementara `medianRawPctError` keseluruhan justru membaik **`14,96% -> 14,73%`**.

### Angka Sebelum vs Sesudah (`f4-backtest` F4 vs `f5-backtest` F5, Held-Out `uji` Config `(b)`)

| Split / Metrik | Sebelum (F4 Pasca-Sync) | Sesudah (F5) | Perubahan / Keterangan |
|---|---:|---:|---|
| **`kalibrasi` (`n = 10`) — `pctInP10P90` Config `(b)`** | `30.00%` (`3/10`) | **`60.00%`** (`6/10`) | Lebar median `38.51% -> 60.06%` (Config `(a)`: `40.47% -> 60.88%`) |
| **`uji` (`n = 7`) — `pctInP10P90` Config `(b)`** | `71.43%` (`5/7`) | **`85.71%`** (`6/7`) | Outlier ekstrem `rab-06b` (`+122.41%`) tetap di luar; gabungan 17 kasus naik **`47.06% -> 70.59%`** |
| **`uji` (`n = 7`) — Lebar Median P10–P90 Config `(b)`** | `38.00%` | **`59.90%`** | Config `(a)`: `40.31% -> 61.02%` |
| **Skor Rubrik P10–P90 (`p10p90Coverage`, `SCORE.json`)** | `4.76 / 5` | **`4.76 / 5`** | Keterbatasan diskrit $n = 7$: `5/7 = 71.43%` & `6/7 = 85.71%` sama-sama `4.76 / 5` |
| **`uji` (`n = 7`) Config `(b)` — `medianRawPctError`** | `14.96%` | **`14.73%`** | **Membaik `-0.23 pp`** (`10.04 -> 10.27 / 15`) |
| **`uji` Config `(b)` — `pctWithin15` (`<= 15%`)** | `57.14%` (`4/7`) | **`57.14%`** (`4/7`) | Tetap `9.29 / 10` (`% <= 10%` tetap `42.86%`) |
| **`uji` Config `(b)` — Outlier Ekstrem (`>+40%`/`<-30%`)** | `1` (`+121.67%`) | **`1` (`+122.41%`)** | `rab-06b-polmed-tipe30-kopel-medan` (`0 / 5`); tier tetap **`BELUM T1`** |
| **Skor Kategori `heldOutAccuracy` (`SCORE.json`)** | `24.09 / 35` | **`24.32 / 35`** | **`+0.23 poin`** |
| **`uji` Volume `non_struktur` (`nonStrukturUjiMedianPctDiff`)** | `13.54%` | **`15.65%`** | Pergeseran akibat penyelarasan default `electricalPoints` di `createBuildingModel` (`4.36 -> 3.48 / 5`) |
| **`uji` Volume `struktur_tanah` (`strukturUjiMedianPctDiff`)** | `31.28%` | **`31.28%`** | Tetap (`3.74 / 5`) |
| **Skor Kategori `volumeTakeoff` (`SCORE.json`)** | `8.10 / 10` | **`7.22 / 10`** | `-0.88 poin` (gabungan 105 pasangan: `12.44% -> 14.29%`) |
| **Kategori `coverage` & `priceData` (`SCORE.json`)** | `15 / 15` & `10 / 10` | **`15 / 15` & `10 / 10`** | `<=45 m²` membaik `15.35% -> 15.14%`, `>90 m²` tetap `5.20%`, `253` non-outlier valid |
| **Skor Otomatis Total (`SCORE.json`, pra-sync -> pasca-sync)** | `67.19 / 100` (`67`) | **`61.54 / 100`** (`62`) -> **`66.54 / 100`** (`67`) | `+5` dari `docsAndLedgerConsistent` pasca-`sync-readiness`; plafon tanpa 2 gerbang manusia = **`85 / 100`** |
| **Readiness Ledger Modul `03` (`froyek-readiness.json`)** | `64 / 100` (`SIAP_TERBATAS`) | **`64 / 100` (`SIAP_TERBATAS`)** | `03-R4` wajib tetap **`KRITIS`** (maks. `74 / 100` di ledger sesuai Rule A1) |

### Keterbatasan Diskrit $n = 7$ (`4,76 / 5`) & Alasan `03-R4` Tetap `KRITIS` (Rule A1)
1. **Keterbatasan diskrit ukuran sampel `uji` ($n = 7$):** Pada rubrik beku `scripts/score-rab-readiness.ts` (Rule A1, bobot maks. `5` poin), nilai penuh `5,00 / 5` mensyaratkan $75\% \le p \le 85\%$. Karena $p = \frac{k}{7} \times 100\%$ hanya dapat mengambil nilai diskrit $5/7 = 71,43\%$ atau $6/7 = 85,71\%$, **tidak ada bilangan bulat $k$ yang dapat jatuh tepat di dalam rentang $[75\%, 85\%]$**. Skor maksimal matematis yang mungkin dicapai pada split `uji` ($n=7$) tanpa melanggar Rule A1 adalah **`4,76 / 5`**.
2. **`03-R4` tetap `KRITIS`:** `medianRawPctError` `uji` **`14,73%`** (`> 10%`), `% <= 15%` = `57,14%` (`< 60%`), masih ada `1` outlier ekstrem held-out (`rab-06b` `+122,41%`), takeoff volume `uji` (`15,65%` & `31,28%`) masih di atas target ketat (`<= 12%` & `<= 25%`), `0` proyek realisasi lapangan non-sintetik di `data/kalibrasi/realisasi-terverifikasi.json` (`BELUM T1`), dan `2` gerbang manusia masih terbuka (`humanGateBlockedPoints = 15`, plafon `85/100`). Oleh karena itu `03-R4` wajib tetap **`KRITIS`** dan skor Modul `03` tetap **`64 / 100` (`SIAP_TERBATAS`)**.

### Verdict QA Fase F5
- **LULUS Kalibrasi Ketidakpastian P10–P90 & UI Transparansi F5 (`kalibrasi` P10–P90 `30% -> 60%`, lebar `38,51% -> 60,06%`; held-out `uji` P10–P90 `71,43% -> 85,71%` dengan skor maksimal matematis `4,76/5`; `uncertainty.test.ts` `6/6`, `engine.test.ts` `41/41` termasuk invarian `cepat vs detail 0%`, `ui.test.tsx` `5/5`, `SCORE.json` pasca-sync `66,54/100`), dan `03-R4` tetap `KRITIS`.**

---

## Fase F6 — Audit Korpus & Realisasi Lapangan (`MENUNGGU DATA USER`)

- **Tanggal:** `2026-12-06`
- **Branch / Worktree:** `feat/rab-92-jujur` (`/Users/user/.gemini/antigravity/brain/1acadf70-911d-41c6-8f57-4f66ab3dc0e9/scratch/rab-92-jujur`)
- **Commit Dasar F5:** `d515285c` (commit F6 menyusul setelah `PROGRESS.md`, `03-engine-rab-ahsp.md`, `froyek-readiness.json`, `sync-readiness`, dan verifikasi `score-rab-readiness.ts` lolos)
- **`ujiHash8` Terkunci:** `c9686d15` (tidak ada eksekusi ulang split `uji` pada F6 sesuai Rule A2; skor otomatis tetap merujuk `docs/audit/rab-92/latest-results.json` & `SCORE.json` F5)
- **Status Gerbang F6:** **`MENUNGGU DATA USER`** (gerbang manusia `realisasi-lapangan` tetap tertutup, `fieldActuals = 0 / 10`, plafon skor otomatis tetap **`85 / 100`**, dan `03-R4` tetap **`KRITIS`**)

### Apa & Mengapa Dilakukan
1. **Audit Penuh Korpus & Realisasi Lapangan di Repo (Rule A5 — nol fabrikasi data):**
   - **Korpus benchmark `data/benchmark/rab-nyata/` (`29` folder total; tanpa `index.json`, diindeks langsung dari `rab-*/meta.json` + `boq.json`):**
     - **`17` kasus aktif (`status: "aktif"`):** `10` split `kalibrasi` + `7` split `uji` (terkunci SHA-256 di `UJI-HASH.json`, `ujiHash8 = c9686d15`), seluruhnya berasal dari `12` publikasi ilmiah / tugas akhir *open-access* (bukan proyek kontrak nyata pengguna internal).
     - **Sebaran kelas luas kasus aktif:** `<= 45 m²` = **`11`** (`6 kalibrasi` + `5 uji`), `46–90 m²` = **`4`** (`3 kalibrasi` + `1 uji`), dan **`> 90 m²` = `2`** (`1 kalibrasi` `rab-21a` `120 m²` + `1 uji` `rab-21b` `120 m²` — keduanya berasal dari 1 PDF Padang yang sama & 1 lantai, sehingga masih kurang minimal `1` kasus independen `> 90 m²` `2` lantai; seluruh rumah `2` lantai saat ini hanya `3` kasus di kelas `46–90 m²`: `rab-01` `78 m²`, `rab-04` `67 m²`, `rab-20` `70 m²`).
     - **`5` folder induk PDF bersama (bukan kasus terpisah):** `rab-03-itka-anaya-lombok`, `rab-06-polmed-30-75-medan`, `rab-09-poltekbang-36-pagaralam`, `rab-18-poltekbang-36-samarinda`, `rab-21-pnp-120-padang`.
     - **`7` folder dikecualikan (`status: "dikecualikan"`, tanpa `boq.json`):** `4` out-of-scope / non-rumah / `> 300 m²` (`rab-02-unsrat-2lt-manado` kost `~442 m²`, `rab-05-unmas-tabanan` rumah dinas `374 m²`, `rab-11-unsur-struktur` gedung kuliah, `rab-16-uajy-2lt` gedung kantor 3 lt), `1` parsial (`rab-12-nusaputra-ahsp2022`), dan `2` tertunda autentikasi HTTP `401` (`rab-13-pnj-bim-36`, `rab-14-tridinanti-prita`).
   - **Realisasi proyek lapangan non-sintetik:** **`data/kalibrasi/realisasi-terverifikasi.json` belum ada** (`0` proyek nyata non-sintetik -> status tetap **`BELUM T1`**). Audit terhadap `data/harga/` (`8` SSH Pemda, `268` draf / `253` non-outlier, `552` BPS IKK 2025, `16` BPS IHPB), `scripts/fixtures/` & `docs/testing/GOLDEN_DATASET.json` (fixture keuangan Monefyi), dan `modul-rab-arena/src/data/seed.ts` (`SEED_PROJECTS` berlabel contoh `source: "seed"`) memastikan tidak ada data realisasi lapangan tersembunyi.
2. **Pembuatan Dokumen Permintaan Data Pemilik (`docs/audit/rab-92/PERMINTAAN-DATA-USER.md`):**
   - Merumuskan syarat gerbang `10` poin `realisasi-lapangan` dan template JSON siap-salin **`data/kalibrasi/realisasi-terverifikasi.json`** (`schemaVersion: 1`, `synthetic: false`, `isSynthetic: false`, `>= 5` proyek selesai non-sintetik di `>= 1` kota/kabupaten yang sama, wajib kolom `id`, `daerah`/`lokasi`, `luasBangunanM2`, `lantai`, `finishing`, `tanggalSelesai`, `rabAwal`, `totalAktual`, `perPaket`, `sumber`, `synthetic: false`).
   - Menyusun daftar kebutuhan ekspansi korpus minimal **`>= 13` berkas RAB rumah tinggal baru** (`<= 300 m²`, lengkap PDF/Excel + BoQ `items[]` + metadata) untuk mencapai **`>= 30` kasus aktif** dan **`>= 12` kasus held-out** (ditahan pada batch perluasan held-out terpisah tanpa menggeser `7` kasus yang terkunci di `UJI-HASH.json`), dengan prioritas utama **`1–2`+ kasus independen `> 90 m²` (`2` lantai)**, `4–5` kasus `46–90 m²`, serta `4–6` kasus `<= 45 m²` dari kontraktor/developer nyata.
3. **Peningkatan UI Input/Impor/Ekspor Realisasi & Penegakan Rule A5 (`Actuals.tsx`, `actualsExchange.ts`, `calibration.ts`, `types.ts`, `context.tsx`):**
   - **`modul-rab-arena/src/data/types.ts` & `src/engine/calibration.ts`:** Menambahkan `projectName`, `actualTotal`, `sumber`, dan `synthetic?: boolean` pada `ActualRecord`; `proposeCalibration()` menyaring `actuals.filter((a) => a.synthetic !== true)` sehingga data sintetik tidak pernah memengaruhi faktor kalibrasi maupun `sampleCounts.total` serta membaca fallback `actualTotal` vs `estimateAtRecord.total`.
   - **`modul-rab-arena/src/integration/actualsExchange.ts` & `src/ui/context.tsx`:** Menyediakan `isVerifiedRealisasiRecord`, `summarizeCalibrationReadiness`, `buildVerifiedRealisasiPayload`, dan `parseRealisasiImport` (JSON/CSV) beserta `importActuals` di `EstimatorProvider`. Data `synthetic: true` / `isSynthetic: true` **otomatis ditolak** pada impor maupun ekspor & perhitungan tier, kolom **`sumber` wajib diisi**, dan status T1/T2/T3 ditampilkan secara jujur (`BELUM T1 (0/5 proyek nyata di 1 daerah)` hingga ada `>= 5` proyek nyata bersumber sah di `1` daerah).
   - **`modul-rab-arena/src/ui/screens/Actuals.tsx`:** Menambahkan kartu status *Tier T1 / T2 / T3*, mode form **Proyek Mandiri** (tanpa harus membuat proyek estimator dulu) & **Proyek Estimator** dengan validasi wajib `sumber`, panel **Impor JSON/CSV** massal lengkap template & pratinjau error, serta tombol **Ekspor JSON** yang menghasilkan payload `realisasi-terverifikasi.json` (`synthetic: false`).

### Angka Sebelum vs Sesudah & Verifikasi F6

| Metrik / Gerbang | Sebelum (F5) | Sesudah (F6) | Status & Keterangan |
|---|---:|---:|---|
| **Kasus Aktif Korpus Benchmark** | `17` (`10 kalibrasi` + `7 uji`) | **`17`** (`10 kalibrasi` + `7 uji`) | `<=45 m² = 11`, `46–90 m² = 4`, `>90 m² = 2` (kurang `>=1` independen `2` lt); `7` folder `dikecualikan` |
| **Proyek Realisasi Lapangan Non-Sintetik** | `0` (`file tidak ada`) | **`0`** (`BELUM T1`) | `data/kalibrasi/realisasi-terverifikasi.json` belum ada — **`MENUNGGU DATA USER`** |
| **Skor Kategori `fieldActuals` (`SCORE.json`)** | `0 / 10` | **`0 / 10`** | Gerbang manusia `realisasi-lapangan` belum terpenuhi |
| **Skor Otomatis Total (`SCORE.json`)** | `66.54 / 100` (`67`) | **`66.54 / 100`** (`67`) | Plafon maksimal tanpa 2 gerbang manusia tetap **`85 / 100`** (`humanGateBlockedPoints = 15`) |
| **Readiness Ledger Modul `03` (`froyek-readiness.json`)** | `64 / 100` (`SIAP_TERBATAS`) | **`64 / 100`** (`SIAP_TERBATAS`) | `03-R4` wajib tetap **`KRITIS`** (Rule A1, plafon ledger `74 / 100`) |
| **Verifikasi Typecheck & Tes UI/Kalibrasi (`modul-rab-arena`)** | — | **`typecheck` & `4/4` file (`14/14` tes) LULUS** | `actuals.test.tsx` (`3/3`), `ui.test.tsx` (`5/5`), `auditFixes.test.tsx` (`3/3`), `phaseFG.test.ts` (`3/3`) + `tsc --noEmit` |

### Verdict QA Fase F6
- **`MENUNGGU DATA USER` (Gerbang Teknis & UI Impor/Ekspor Realisasi LULUS, Gerbang Data Manusia `realisasi-lapangan` TERBUKA):** Audit korpus lengkap, `PERMINTAAN-DATA-USER.md`, dan kesiapan `Actuals.tsx` + `actualsExchange.ts` + `calibration.ts` (`synthetic === true` ditolak, `sumber` wajib, indikator jujur `BELUM T1`) telah terverifikasi lulus `typecheck` & `4/4` suite (`14/14` tes). Karena belum ada berkas `data/kalibrasi/realisasi-terverifikasi.json` (`>= 5` proyek nyata non-sintetik) dan tambahan `>= 13` RAB rumah tinggal (termasuk `> 90 m²` `2` lantai independen), `fieldActuals` tetap **`0 / 10`**, plafon skor otomatis tetap **`85 / 100`**, dan **`03-R4` wajib tetap `KRITIS`** (Modul `03` tetap **`64 / 100` `SIAP_TERBATAS`**).

---

## Fase F7 — Produksi, Kejujuran UI, Seed/Verifikator SQL & CI Gate (`MENUNGGU EKSEKUSI PEMILIK`)

- **Tanggal:** `2026-12-06`
- **Branch / Worktree:** `feat/rab-92-jujur` (`/Users/user/.gemini/antigravity/brain/1acadf70-911d-41c6-8f57-4f66ab3dc0e9/scratch/rab-92-jujur`)
- **Commit Dasar F6:** `42937938` (commit F7 menyusul setelah `PROGRESS.md`, `03-engine-rab-ahsp.md`, `04-estimator-penawaran.md`, `froyek-readiness.json`, `sync-readiness`, dan verifikasi `score-rab-readiness.ts` lolos)
- **`ujiHash8` Terkunci:** `c9686d15` (`UJI_HASH_OK count=7 combinedSha256=c9686d1537f29af162e43cb62d900058b2fca8071dc8e38cd57de8bafc7a7dda`; tidak ada perubahan atau eksekusi ulang split `uji` pada F7 sesuai Rule A2)
- **Status Gerbang Manusia 5 Poin (`seed-live-verified`):** **`MENUNGGU EKSEKUSI PEMILIK`** (`docs/audit/rab-92/SEED-LIVE-VERIFIED.json` **belum ada** — patuh Rule A6)
- **Sumber Data Eksak:** `docs/audit/rab-92/F7-PRODUKSI.md`, `docs/audit/rab-92/EKSEKUSI-SEED-PEMILIK.md`, `docs/audit/rab-92/SCORE.json`, `docs/audit/rab-92/SCORE.md`, `scripts/verify-rab-supabase-seed.sql`

### Apa & Mengapa Dilakukan
1. **Sinkronisasi Seed SQL Deterministik, Perbaikan SHA-256 `SOURCES.md`, Verifikator Read-Only & Runbook Pemilik:**
   - Menambahkan generator deterministik `modul-rab-arena/scripts/harga/generate-supabase-seed.ts` (termasuk mode `--check`) serta memperbaiki 1 digit berlebih pada SHA-256 `Perwali Malang No. 14 Tahun 2025` di `data/harga/2026-Q4/SOURCES.md` menjadi 64-heksadesimal valid (`276fe3030e3624e06219540f1e7505f84d4f9b7d1ad8354b26a979b972a334a2`).
   - Memperbarui `scripts/supabase-seed-rab-prices.sql` dan migrasi `my-supabase-project/supabase/migrations/20261206220000_rab_price_seed_2026q4_ikk2025.sql` secara sinkron terhadap data bersih F2: **`10`** sumber dengan SHA-256 & URL resmi valid, **`552`** entri BPS IKK 2025 (`38` provinsi + `514` kab/kota), dan **`268`** entri referensi `2026-Q4` (**`253`** non-outlier berstatus `'terbit'` + **`15`** outlier terisolasi sebagai `'draft'`, plus pengarsipan idempoten 7 entri pra-F2).
   - Menambahkan skrip verifikasi read-only `scripts/verify-rab-supabase-seed.sql` (5 query `SELECT`, nol operasi tulis) dan panduan eksekusi pemilik `docs/audit/rab-92/EKSEKUSI-SEED-PEMILIK.md` agar pemilik dapat mengeksekusi seed ke Supabase live, memverifikasi `gate_seed_live_passed = true`, dan menulis `docs/audit/rab-92/SEED-LIVE-VERIFIED.json` secara mandiri (Rule A6).
2. **Audit & Penguatan Kejujuran UI, Flag Produksi, Ekspor/WhatsApp, & Perbaikan Fixture Poligon L:**
   - Mengonfirmasi flag produksi `isRabEnabled()` di `apps/web/src/lib/rab.ts` default **`false`** (`VITE_RAB_ENABLED ?? NEXT_PUBLIC_RAB_ENABLED` harus persis `'true'`), tanpa variabel `.env*` yang mengaktifkannya secara permanen (`NO_ENV_RAB_FLAG`), sementara `canAccessRab(email, emailVerified)` membatasi review staging hanya untuk super admin terverifikasi (`apps/web/src/lib/rab.test.ts` `8/8` lulus).
   - Memverifikasi & memperkuat alur kejujuran UI serta ekspor komersial lintas paket:
     - `modul-rab-arena/src/ui/screens/RabDetail.tsx` menampilkan badge status `INDIKATIF`/`RAB DETAIL`, banner kejujuran 3 kondisi (`data-testid="rab-honesty-banner"`), blok `data-testid="p10-p90-range"` (`rab-p10`, `rab-p90`, `rab-p10-p90-spread`, keyakinan `80%`), dan meneruskan metadata komersial + `p10`/`p90` saat membuat penawaran.
     - `modul-rab-arena/src/integration/exporters.ts` (`whatsappSummary()`), `apps/web/src/pages/rab/RabPage.tsx`, `apps/web/src/services/rabService.ts` (`rabProjectToEstimationDraft()`, `buildRabShareSummary()`, `extractRabNoteHighlights()`), `apps/web/src/lib/whatsappQuotationMessage.ts` (`buildWhatsAppQuotationMessage()`), dan `apps/web/src/lib/whatsappEstimationPresets.ts` (`buildWhatsAppFollowUpMessage()`) selalu mempertahankan tag **`[PERINGATAN INDIKATIF RAB]`** dan kisaran **`P10–P90`** bila RAB belum terkalibrasi penuh.
   - Memperbaiki fixture `modelRemovedCarport` pada `modul-rab-arena/src/engine/e02-carport.test.ts` menggunakan poligon L `footprintWithoutCarport` (`48 m² -> 33 m²`) agar aturan F4 `roofBaseArea = groundArea - groundCarportArea` di `derived.ts` tidak menaikkan luas atap saat carport dihapus (`e02-carport.test.ts` `4/4` lulus).

### Hasil Eksekusi Berurutan CI, Build, & Skor F7

| Pemeriksaan / Paket | Perintah & Cakupan | Hasil Exact | Keterangan |
|---|---|---|---|
| **`modul-rab-arena` Typecheck & Build** | `npm run typecheck` & `npm run build` (Vite `v7.3.7`) | **LULUS** (`dist/index.html` **`1,984.24 kB`** / gzip `540.31 kB`, `2363 modules`) | Nol galat tipe TypeScript |
| **`modul-rab-arena` Vitest** | `./node_modules/.bin/vitest run --maxWorkers=1` | **`34/34 files, 303/303 tests` LULUS** (`185.50s`) | Termasuk `e02-carport.test.ts` (`4/4`), `ui.test.tsx` (`6/6`), `actuals.test.tsx` (`3/3`), `antiDoubleCount.test.ts` (`5/5`), `scopeCheck.test.ts` (`4/4`) |
| **`apps/web` Typecheck & Build** | `npm run typecheck` & `npm run build` (Vite `v7.3.2`) | **LULUS** (`dist/index.html` **`12,308.13 kB`** / gzip `3,825.56 kB`, `3682 modules`) | `prebuild` readiness sync hijau |
| **`apps/web` Vitest** | `npx vitest run src/lib/rab.test.ts src/services/rabService.test.ts src/services/rabPriceService.test.ts src/lib/whatsappEstimationPresets.test.ts` | **`4/4 files, 23/23 tests` LULUS** (`4.60s`) | `rab.test.ts` (`8/8`), `rabService.test.ts` (`7/7`), `whatsappEstimationPresets.test.ts` (`5/5`), `rabPriceService.test.ts` (`3/3`) |
| **Corpus Benchmark** | `./modul-rab-arena/node_modules/.bin/tsx modul-rab-arena/scripts/validasi-benchmark.ts` | **LULUS** | `Ringkasan: 17 kasus aktif (10 kalibrasi / 7 uji). Status: LULUS` |
| **Seed & IKK Check** | `generate-supabase-seed.ts --check` & `ekstrak-ikk.ts --check` | **`SEED_CHECK_OK` & `IKK_CHECK_OK`** | `sources: 10`, `ikk: 552` (`38` prov + `514` kab/kota), `referencesTotal: 268` (`253` terbit + `15` draft outlier), `seedLiveVerifiedJsonExists: false` |
| **Held-Out Hash & Readiness Sync** | `backtest.ts --verify-uji-hash` & `node scripts/sync-readiness.mjs --check` | **`UJI_HASH_OK` & `READINESS_SYNC_OK`** | `count=7`, `ujiHash8=c9686d15`; `score=80/100 modules=8 relations=16 docs=53/53 critical=2` (`docs=51/51` sebelum registrasi `F7-PRODUKSI.md` & `EKSEKUSI-SEED-PEMILIK.md`) |
| **Skor Otomatis (`SCORE.json`)** | `score-rab-readiness.ts --verify-ci --check-no-regression` | **`66.54 -> 71.54 / 100`** (dibulatkan **`72 / 100`**) | `+5` dari `stagingProductionVerified = 5/5` (`F7-PRODUKSI.md`); **`15` poin** tetap terblokir oleh 2 gerbang manusia (`realisasi-lapangan` 10 + `seed-live-verified` 5) di bawah plafon **`85 / 100`** |
| **Readiness Ledger Modul `03` (`froyek-readiness.json`)** | `03-engine-rab-ahsp` | **`64 / 100`** (`SIAP_TERBATAS`) | **`03-R4` wajib tetap `KRITIS`** (Rule A1, plafon ledger `74 / 100`) |

### Verdict QA Fase F7
- **LULUS Gerbang Teknis, UI Kejujuran, Build, & CI (`SCORE.json` `66.54 -> 71.54 / 100`, `stagingProductionVerified = 5/5`), tetapi Gerbang Manusia 5 Poin (`seed-live-verified`) berstatus `MENUNGGU EKSEKUSI PEMILIK`:** `SEED-LIVE-VERIFIED.json` belum ada sesuai Rule A6, `realisasi-lapangan` (10 poin) juga masih menunggu data user, sehingga total `15` poin tetap terblokir di bawah plafon `85 / 100` dan **`03-R4` wajib tetap `KRITIS`** (Modul `03` dipertahankan di **`64 / 100` `SIAP_TERBATAS`**).

---

## Fase F8 — Final Audit, Laporan Akhir, & Sinkronisasi Readiness PR

- **Tanggal:** `2026-12-06`
- **Branch / Worktree:** `feat/rab-92-jujur` (`/Users/user/.gemini/antigravity/brain/1acadf70-911d-41c6-8f57-4f66ab3dc0e9/scratch/rab-92-jujur`)
- **Commit Dasar F7:** `bbee2337` (commit final F8 menyusul setelah `LAPORAN-AKHIR.md`, `PROGRESS.md`, `CHANGELOG.md`, `sync-readiness`, dan `score-rab-readiness.ts` lulus penuh)
- **`ujiHash8` Terkunci:** `c9686d15` (`UJI-LOG.md` baris `F8-FINAL`, `mode=full`, `2026-12-06T18:19:21.109Z`, `1×` verifikasi akhir prasyarat PR sesuai Rule A2)
- **Sumber Data Eksak:** `docs/audit/rab-92/LAPORAN-AKHIR.md`, `docs/audit/rab-92/f8-backtest/REPORT.md`, `docs/audit/rab-92/f8-backtest/results.json`, `docs/audit/rab-92/latest-results.json`, `docs/audit/rab-92/SCORE.json`, `docs/audit/rab-92/SCORE.md`

### Apa & Mengapa Dilakukan
1. **Verifikasi Akhir Held-Out Split `uji` (`docs/audit/rab-92/f8-backtest/REPORT.md` & `UJI-LOG.md`):**
   - Menjalankan 1× `backtest.ts --mode=full --verify-uji-hash --phase=F8-FINAL` untuk memastikan reproduksibilitas deterministik seluruh metrik terhadap split `uji` (`n = 7`) tanpa kebocoran data dan dengan `ujiHash8 = c9686d15` utuh.
2. **Penyusunan Laporan Akhir & Deskripsi PR (`docs/audit/rab-92/LAPORAN-AKHIR.md`):**
   - Mendokumentasikan perbandingan penuh Baseline F0 (`25.34 / 100`, `30.34` pasca-docs) vs Skor Final F8 (**`71.54 / 100`**, `72 / 100` dibulatkan, atau **`84,16%`** dari plafon jujur **`85 / 100`**), transparansi `15` poin yang terkunci oleh 2 gerbang manusia (`realisasi-lapangan` 10 poin + `seed-live-verified` 5 poin), tabel sebelum-vs-sesudah held-out `uji` Config `(b)`, status kronologis F0–F8, audit kepatuhan Aturan A1–A8 (`0` pelanggaran), daftar aksi pemilik, serta rekomendasi pemakaian jujur saat ini.
3. **Pembaruan Changelog & Sinkronisasi Ledger Readiness (`modul-rab-arena/CHANGELOG.md`, `03-engine-rab-ahsp.md`, `04-estimator-penawaran.md`, `froyek-readiness.json`):**
   - Mendaftarkan `LAPORAN-AKHIR.md` & `f8-backtest/REPORT.md` ke `contextualDocs` Modul `03` (dan `LAPORAN-AKHIR.md` ke Modul `04`), memperbarui `CHANGELOG.md`, menjaga Modul `03` tetap di **`64 / 100` (`SIAP_TERBATAS`)** serta **`03-R4` berstatus `KRITIS`** (Rule A1), dan menjalankan `sync-readiness.mjs` + `score-rab-readiness.ts --verify-ci --check-no-regression`.

### Angka Akhir F0 Baseline vs F8 Final (`SCORE.json` & Held-Out `uji` Config `(b)`)

| Metrik / Kategori | F0 Baseline (`BASELINE.json`) | F8 Final (`SCORE.json` pasca-sync) | Keterangan |
|---|---:|---:|---|
| **Skor Otomatis Total** | `25.34 / 100` *(30.34 pasca-docs)* | **`71.54 / 100`** (`72` dibulatkan) | **`84,16%`** dari plafon `85 / 100` (`15` poin terkunci 2 gerbang manusia) |
| — `heldOutAccuracy` | `14.59 / 35` | **`24.32 / 35`** | `medianRaw = 14.73%`, `<=15% = 57.14%`, `P10-P90 = 85.71%` (`4.76/5`), outlier `1` (`rab-06b` `+122.41%`) |
| — `volumeTakeoff` | `2.75 / 10` | **`7.22 / 10`** | `nonStrukturUji = 15.65%` (`3.48/5`), `strukturUji = 31.28%` (`3.74/5`) |
| — `coverage` | `0.00 / 15` | **`15.00 / 15`** | Top 7 + anti-double `5/5`, `scopeCheck` `5/5`, `<=45m²` `15.14%` (`2.5/2.5`), `>90m²` `5.20%` (`2.5/2.5`) |
| — `priceData` | `3.00 / 10` | **`10.00 / 10`** | `unifiedRefDate = "2026-11"`, `253` non-outlier valid, `CAKUPAN-SSH.md` (`2/17` SSH lokal, `17/17` IKK) |
| — `fieldActuals` `[GERBANG MANUSIA]` | `0.00 / 10` | **`0.00 / 10`** | `realisasiFileExists = false`, `tierAchieved = BELUM T1` (`MENUNGGU DATA USER`) |
| — `productionQuality` | `5.00 / 20` | **`15.00 / 20`** | `ciWorkflow = 5/5`, `seedLiveVerified = 0/5` `[GERBANG MANUSIA]`, `stagingProductionVerified = 5/5`, `docsAndLedgerConsistent = 5/5` |
| **Readiness Ledger Modul `03`** | `64 / 100` (`SIAP_TERBATAS`) | **`64 / 100` (`SIAP_TERBATAS`)** | `03-R4` wajib tetap **`KRITIS`** (Rule A1, maks. `74 / 100` di ledger) |

### Verdict QA Fase F8
- **LULUS Final Audit & PR Readiness (`SCORE.json = 71.54 / 100` / `84,16%` plafon `85`, `docsAndLedgerConsistent = 5/5`, `READINESS_SYNC_OK`, `0` pelanggaran Aturan A1–A8):** Branch `feat/rab-92-jujur` siap diajukan sebagai PR ke `main` dengan `isRabEnabled() === false` di produksi dan `03-R4` tetap **`KRITIS`** hingga pemilik mengeksekusi Aksi 1 (`realisasi-terverifikasi.json` + `>=13` RAB) dan Aksi 2 (`SEED-LIVE-VERIFIED.json`).
