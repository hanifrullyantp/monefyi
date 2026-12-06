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
