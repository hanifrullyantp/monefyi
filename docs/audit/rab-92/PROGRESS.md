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
