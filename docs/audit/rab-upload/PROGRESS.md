# Progress Implementasi Upload RAB & Korpus Berpersetujuan (Fase U0–U7)

> **PERINGATAN HUKUM WAJIB (U8):** **WAJIB DITINJAU PIHAK HUKUM sebelum rilis (UU PDP No. 27/2022).** Fitur pengumpulan korpus dan naskah persetujuan/kebijakan privasi berstatus `DRAFT_BELUM_DITINJAU_HUKUM` dan **belum dinyatakan sesuai hukum**. Flag produksi `isRabEnabled()` tetap **`false`** dan blocker **`03-R4`** tetap **`KRITIS`**.

- **Branch / Worktree:** `feat/rab-upload-korpus` (`/Users/user/.gemini/antigravity/brain/1acadf70-911d-41c6-8f57-4f66ab3dc0e9/scratch/rab-upload-korpus`)
- **Tanggal Finalisasi U7:** `2026-12-07`
- **Status Korpus Kontribusi (`data/korpus-kontribusi/manifest.json`):** `0` kasus aktif (jujur kosong `cases: []`)
- **Skor Otomatis Engine RAB (`docs/audit/rab-92/SCORE.json`):** **`76.54 / 100`** (`77` dibulatkan; maksimum tanpa gerbang manusia **`85 / 100`**, `humanGateBlockedPoints = 10` untuk `realisasi-lapangan`)

---

## Ringkasan Kronologis Fase U0–U7

| Fase | Judul Ringkas | Commit | Status / Verdict | Bukti Utama & Angka Terverifikasi |
|---|---|---|---|---|
| **U0** | Skema SQL, Bucket Privat, RLS Fail-Closed & SHA-256 | `028a975f` *(hardening di `25353983`)* | **LULUS (Lokal/Simulasi; Belum Deploy Cloud)** | `6` tabel (`rab_upload*`, `rab_corpus_*`), bucket privat `rab-uploads-private` (`15 MB`, owner-only), `4` trigger (`immutable_split`, `guard_aktif`, `guard_moderation_fields`, `revoke_cascade`), `2` RPC `SECURITY INVOKER`, `sha256.test.ts` **`8/8`**, `rabUploadRls.test.ts` **`16/16`** |
| **U1** | Parser CSV/XLSX/PDF/OCR & Fixture Korpus Nyata | `25353983` | **LULUS Gerbang U1** | **`180/180` (`100,0%`)** baris terstruktur (CSV/XLSX/PDF teks), **`0`** subtotal ganda; `source.pdf`: `rab-19` **`33/33`**, `rab-20` **`43/43`**, `rab-21` **`18/18`**; `parser.test.ts` **`8/8`**, `U1-PARSING.md` |
| **U2** | Mapper Katalog Hibrida & Konfirmasi U9 | `0a53bf88` | **LULUS Gerbang U2** | `highConfidencePrecision` **`85/89 = 95,51%`** (label valid) / **`85/94 = 90,43%`** (seluruh 100 label); **`100%`** item `sedang`/`rendah`/`unmapped` (`11/11` + `4/4` non-katalog) masuk konfirmasi U9; `mapper.test.ts` **`5/5`**, `U2-PEMETAAN.md` |
| **U3** | Analisa Selisih RAB Engine, Wizard UI & Tab `RabDetail` | `fadaf82b` | **LULUS** | `analyzeUploadedRab`, tab `Analisa Upload` di `RabDetail.tsx`, `UploadRab.tsx`, `rabUploadService.ts`, label jujur U10 (`76,54/100`, `INDIKATIF`, `BELUM T1`), 100% berjalan tanpa `ConsentRecord` (U1); `analyzer.test.ts` **`6/6`**, `rabUploadService.test.ts` **`12/12`** |
| **U4** | Opt-In 3 Tingkat, Zero-PII Gate, Pencabutan & Draf UU PDP | `d6172d79` | **LULUS (Teknis; Menunggu Tinjauan Hukum U8)** | Opt-in bawaan `private_only`, terpisah ToS, pratinjau JSON + SHA-256, pencabutan instan, anonimisasi PII + Kab/Kota (**`0` PII leak** pasca-audit red-team); `anonymizer.test.ts` **`8/8`**, `consent.test.ts` **`4/4`**, `uploadRab.ui.test.tsx` **`3/3`** |
| **U5** | Validator Otomatis, Split Immutable, Duplikat & Moderasi Admin | `49258d9f` | **LULUS** | `6` gerbang validasi, deteksi duplikat (**`17/17`** self-dup & **`0`** false-positive pada korpus benchmark), `assignDeterministicSplit` immutable sebelum eval, `CorpusModeration.tsx` fail-closed; `validator.test.ts` **`7/7`**, `moderation.ui.test.tsx` **`3/3`** |
| **U6** | Integrasi Korpus ke Backtest, Skor Readiness & CI Gate | `8cb13731` | **LULUS** | `manifest.json` (`0` kasus aktif), `corpusLoader.ts`, `validasi-benchmark.ts`, `backtest.ts`, `score-rab-readiness.ts` (rubrik A1 utuh, `SCORE.json` tetap **`76,54/100`**), `.github/workflows/rab-gate.yml` (`feat/rab-upload*` + upload/RLS tests); `corpusIntegration.test.ts` **`4/4`** |
| **U7** | Dokumentasi Akhir, Disclaimer Legal U8 & Sinkronisasi Readiness | *(pending commit pasca-QA)* | **MENUNGGU AUDIT QA U7** | `LAPORAN.md`, `PROGRESS.md`, `CHANGELOG.md`, `03-engine-rab-ahsp.md`, `04-estimator-penawaran.md`, `froyek-readiness.json`, `sync-readiness.mjs --check`, `sync-agent-shared.mjs --check`, `score-rab-readiness.ts --verify-ci --check-no-regression` |

---

## Rincian Tiap Fase

### Fase U0 — Skema SQL, Storage Privat, RLS & SHA-256 (`028a975f`, hardening di `25353983`)
- **Apa & Mengapa:** Membangun fondasi isolasi data unggahan RAB pribadi vs kandidat korpus teranonimisasi agar berkas asli pengguna tidak pernah bocor ke publik maupun ke *super admin*, sementara kandidat korpus hanya dapat masuk setelah validasi otomatis dan persetujuan aktif.
- **Artefak:** `my-supabase-project/supabase/migrations/20261207120000_rab_upload_and_corpus_consent.sql`, `scripts/verify-rab-upload-schema.sql`, `modul-rab-arena/src/upload/types.ts`, `modul-rab-arena/src/upload/sha256.ts`, `modul-rab-arena/src/upload/sha256.test.ts`, `apps/web/src/services/rabUploadRls.test.ts`.
- **Verifikasi:** `sha256.test.ts` **`8/8`** PASS; `rabUploadRls.test.ts` **`16/16`** PASS (termasuk 4 hardening red-team: blokir mutasi field moderasi oleh owner, blokir FK lintas-owner, kunci `actor_role = 'owner'` di audit log, dan trigger cascade pencabutan pada `opted_in -> false` maupun `consent_tier -> 'private_only'`).
- **Status Deploy:** Migrasi SQL belum dieksekusi di Supabase Cloud (menunggu gerbang pemilik + tinjauan hukum U8).

### Fase U1 — Parser Multi-Format (`25353983`)
- **Apa & Mengapa:** Mem-parsing berkas RAB `.csv`, `.xlsx`, `.pdf` teks, dan jalur fallback OCR (`pdf_ocr`) secara deterministik tanpa ketergantungan runtime eksternal di `modul-rab-arena/src/upload/`, dengan jaminan anti-hitung-ganda pada baris `subtotal`, `overhead`, `ppn`, dan `grand_total`.
- **Artefak:** `units.ts`, `csvParser.ts`, `tableExtractor.ts`, `xlsxAdapter.ts`, `pdfTextParser.ts`, `parser.test.ts`, `docs/audit/rab-upload/U1-PARSING.md`.
- **Angka Terukur:** **`180/180` (`100,0%`)** akurasi baris pada fixture korpus terstruktur (`112` item + `28` section header + `40` ringkasan) di CSV, XLSX (multi-sheet dengan sheet pengecoh `Cover`/`AHSP`), dan PDF teks dengan **`0`** subtotal ganda; ekstraksi `source.pdf` nyata: `rab-19` **`33/33`**, `rab-20` **`43/43`** (mendeteksi hlm. 8 minim teks `88` karakter), `rab-21` **`18/18`** (`0` baris summary bocor ke `items[]`). `parser.test.ts` **`8/8`** PASS.

### Fase U2 — Pemetaan Hibrida Katalog & Konfirmasi (`0a53bf88`)
- **Apa & Mengapa:** Memetakan uraian bebas RAB pengguna ke `workItemId` dan `analisisId` katalog `SE-47-2026-v2.1` menggunakan normalisasi sinonim konstruksi Indonesia + IDF, konteks seksi/paket, kompatibilitas satuan, dan disambiguasi domain tanpa hardcode kasus (Aturan A3).
- **Artefak:** `mapper.ts`, `mapper.test.ts`, `docs/audit/rab-upload/U2-PEMETAAN.md`.
- **Angka Terukur:** Pada `112` item korpus nyata (`100` berlabel, `95` ID valid katalog, `5` label warisan `struktur.beton`): `highConfidencePrecision` = **`85/89` (`95,51%`)** pada label katalog valid dan **`85/94` (`90,43%`)** pada seluruh `100` item berlabel; overall precision/recall = **`91/95` (`95,79%`)**; **`100%`** baris `sedang` (`10`), `rendah` (`1`), dan `unmapped` (`0` korpus / `4/4` uji non-katalog) bertanda `needsConfirmation: true` dan `userConfirmed: false` (Aturan U9). `mapper.test.ts` **`5/5`** PASS.

### Fase U3 — Analisa Selisih RAB Engine & Tab `RabDetail` (`fadaf82b`)
- **Apa & Mengapa:** Menyediakan fitur utama F-U1 (analisis selisih RAB unggahan terhadap engine Froyek per total, per paket, per item, harga satuan, dan volume) yang berfungsi penuh tanpa memerlukan persetujuan korpus (Aturan U1), disertai disclaimer jujur Aturan U10.
- **Artefak:** `analyzer.ts`, `analyzer.test.ts`, `UploadRab.tsx`, `RabDetail.tsx` (tab `Analisa Upload`), `Home.tsx`, `Shell.tsx`, `context.tsx`, `EstimatorModule.tsx`, `apps/web/src/services/rabUploadService.ts`, `apps/web/src/services/rabUploadService.test.ts`, `apps/web/src/pages/rab/RabPage.tsx`.
- **Verifikasi:** `analyzer.test.ts` **`6/6`** PASS (deterministik 100% tanpa `ConsentRecord`, mengecualikan baris `sedang`/`rendah` yang belum dikonfirmasi hingga `reconfirmMappingRow(..., true)`, dan menyertakan status `76,54/100` `INDIKATIF` `BELUM T1`), `rabUploadService.test.ts` **`12/12`** PASS (termasuk `isRabEnabled()` default `false`).

### Fase U4 — Opt-In 3 Tingkat, Anonimisasi Zero-PII & Draf Hukum UU PDP (`d6172d79`)
- **Apa & Mengapa:** Membangun gerbang privasi & persetujuan sukarela (F-U2): pilihan bawaan `private_only`, pemisahan eksplisit dari Syarat Layanan, pratinjau JSON + SHA-256 sebelum konfirmasi, pencabutan instan, serta pembersihan PII + pengkasaran lokasi ke Kab/Kota + Provinsi sebelum kandidat korpus dibentuk.
- **Artefak:** `anonymizer.ts`, `anonymizer.test.ts`, `consent.ts`, `consent.test.ts`, `uploadRab.ui.test.tsx`, `docs/legal/DRAF-PERSETUJUAN-KORPUS-RAB.md`, `docs/legal/DRAF-KEBIJAKAN-PRIVASI-RAB.md`.
- **Verifikasi:** **`0`** kebocoran PII pasca-audit red-team (`anonymizer.test.ts` **`8/8`** PASS mencakup 5 penutupan celah red-team: rekening/a.n., telepon bertanda kurung, sapaan/badan usaha bertitik, kode pos bebas, dan token/bi-gram terlarang); `consent.test.ts` **`4/4`** PASS; `uploadRab.ui.test.tsx` **`3/3`** PASS.

### Fase U5 — Validator Otomatis, Deteksi Duplikat, Split Immutable & Moderasi Admin (`49258d9f`)
- **Apa & Mengapa:** Menjamin kandidat yang masuk antrean moderasi bersih dari item tak konsisten, duplikat, kebocoran PII, atau manipulasi split `kalibrasi`/`uji`, serta memastikan tidak ada kandidat yang aktif tanpa review Super Admin (Aturan U3/U4/U6).
- **Artefak:** `validator.ts`, `validator.test.ts`, `CorpusModeration.tsx`, `moderation.ui.test.tsx`, `context.tsx`, `Shell.tsx`, `EstimatorModule.tsx`, `repository.ts`, `RabPage.tsx`.
- **Verifikasi:** `validator.test.ts` **`7/7`** PASS; `moderation.ui.test.tsx` **`3/3`** PASS (fail-closed untuk non-admin, penolakan catatan `< 5` karakter, approval + audit log, serta pencabutan langsung mengurangi `activeCount`); pemeriksaan silang terhadap `17` kasus aktif `data/benchmark/rab-nyata/` mencatat **`17/17`** self-duplicate terdeteksi dan **`0`** false-positive lintas kasus.

### Fase U6 — Integrasi Korpus ke Backtest, Skor Readiness & CI Gate (`8cb13731`)
- **Apa & Mengapa:** Menghubungkan korpus kontribusi tervalidasi ke pipeline evaluasi (`validasi-benchmark.ts`, `backtest.ts`, `score-rab-readiness.ts`) secara terisolasi dari baseline `UJI-HASH.json` (`c9686d15`), sambil menjaga kejujuran rubrik A1 (tidak memanipulasi bobot maupun mengarang kasus).
- **Artefak:** `data/korpus-kontribusi/manifest.json`, `data/korpus-kontribusi/README.md`, `modul-rab-arena/src/upload/corpusLoader.ts`, `modul-rab-arena/src/upload/corpusIntegration.test.ts`, `modul-rab-arena/scripts/validasi-benchmark.ts`, `modul-rab-arena/scripts/backtest.ts`, `scripts/score-rab-readiness.ts`, `.github/workflows/rab-gate.yml`, `docs/audit/rab-92/SCORE.json`.
- **Verifikasi:** `corpusIntegration.test.ts` **`4/4`** PASS; `manifest.json` jujur kosong (`0` entri aktif); `SCORE.json` tetap **`76.54 / 100`** (`totalRounded: 77`, `maxPossibleWithoutHumanGates: 85`, `humanGateBlockedPoints: 10`, `realisasi-lapangan` tertunda); `UJI-HASH.json` (`c9686d15`) tidak berubah.

### Fase U7 — Dokumentasi Akhir, Disclaimer Legal U8 & Sinkronisasi Readiness (`2026-12-07`)
- **Apa & Mengapa:** Menyusun laporan akhir `LAPORAN.md` & `PROGRESS.md`, memperbarui `modul-rab-arena/CHANGELOG.md`, mendaftarkan dokumen audit & draf legal ke `contextualDocs[]` pada `froyek-readiness.json`, memperbarui dokumen modul `03` dan `04` tanpa inflasi skor (mempertahankan `03-R4 KRITIS`, Modul `03` = `64/100`), serta memverifikasi penuh `sync-readiness.mjs`, `sync-agent-shared.mjs`, `score-rab-readiness.ts`, dan suite uji U0–U6.
