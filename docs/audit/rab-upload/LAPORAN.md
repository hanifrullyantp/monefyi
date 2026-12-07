# Laporan Akhir Implementasi Upload RAB & Korpus Berpersetujuan (Fase U0–U7)

> **PERINGATAN HUKUM WAJIB (U8): WAJIB DITINJAU PIHAK HUKUM sebelum rilis (UU PDP No. 27/2022).** Seluruh naskah persetujuan, kebijakan privasi (`docs/legal/DRAF-PERSETUJUAN-KORPUS-RAB.md`, `docs/legal/DRAF-KEBIJAKAN-PRIVASI-RAB.md`), dan alur pengumpulan korpus (`F-U2`) berstatus **`DRAFT_BELUM_DITINJAU_HUKUM`**. Dokumen ini **TIDAK** menyatakan bahwa fitur persetujuan maupun alur tata kelola data telah sesuai hukum. Flag produksi [`isRabEnabled()`](../../../apps/web/src/lib/rab.ts) tetap **`false`** dan blocker **`03-R4`** tetap **`KRITIS`**.

- **Tanggal:** `2026-12-07`
- **Branch / Worktree:** `feat/rab-upload-korpus` (`/Users/user/.gemini/antigravity/brain/1acadf70-911d-41c6-8f57-4f66ab3dc0e9/scratch/rab-upload-korpus`)
- **Commit U0–U6 Terverifikasi:** `028a975f` (U0) → `25353983` (U1 + hardening U0) → `0a53bf88` (U2) → `fadaf82b` (U3) → `d6172d79` (U4) → `49258d9f` (U5) → `8cb13731` (U6)
- **Skor Otomatis Engine RAB (`docs/audit/rab-92/SCORE.json`):** **`76.54 / 100`** (`77` dibulatkan; maksimum tanpa gerbang manusia **`85 / 100`**, `10` poin masih terblokir pada gerbang `realisasi-lapangan`)
- **Integritas Baseline Held-Out (`docs/audit/rab-92/UJI-HASH.json`):** `ujiHash8 = c9686d15` (utuh, `0` perubahan)
- **Korpus Kontribusi (`data/korpus-kontribusi/manifest.json`):** **`0` kasus aktif** (`cases: []`, jujur kosong)

---

## 1. Ringkasan Eksekutif & Pemisahan Dua Produk (`F-U1` vs `F-U2`)

Implementasi jalur **Upload RAB Pengguna & Korpus Berpersetujuan** memisahkan secara tegas antara fitur utilitas pribadi dan pengumpulan korpus:

1. **Fitur Utama `F-U1` — Analisa Upload RAB Pribadi (Berfungsi Penuh 100% Tanpa Persetujuan Korpus / Aturan U1):**
   - Pengguna dapat mengunggah berkas RAB (`.csv`, `.xlsx`, `.pdf` teks, serta jalur fallback OCR `pdf_ocr`), memeriksa dan mengonfirmasi pemetaan item berkeyakinan `sedang`/`rendah`/`unmapped` (Aturan U9), serta membandingkan RAB unggahan terhadap engine indikatif Froyek pada Wizard 3 Langkah maupun tab **`Analisa Upload`** di [`RabDetail.tsx`](../../../modul-rab-arena/src/ui/screens/RabDetail.tsx) disertai disclaimer jujur Aturan U10.
   - Berkas asli tetap disimpan secara privat di bucket terisolasi `rab-uploads-private` (*owner-only*; tidak dapat diakses publik maupun *super admin*).
2. **Fitur Opsional `F-U2` — Kontribusi Korpus Teranonimisasi Opt-In 3 Tingkat (Terpisah dari Syarat Layanan):**
   - Bawaan sistem selalu **`private_only`** (`optedIn: false`, kotak tidak tercentang bawaan).
   - Apabila pengguna secara sadar memilih tingkat `internal_calibration` atau `internal_plus_aggregate`, payload dibersihkan oleh **Zero-PII Gate**, lokasi dikasarkan menjadi **Kabupaten/Kota + Provinsi**, ditampilkan dalam **pratinjau JSON persis + SHA-256** sebelum konfirmasi, divalidasi 6 gerbang otomatis, masuk ke antrean moderasi *Super Admin* (`status !== "aktif"` hingga disetujui), dan dapat **dicabut kapan saja** dengan efek pengeluarkan seketika dari korpus aktif.

---

## 2. Status Jujur Implementasi Fase U0–U6 (Angka & Fakta Terverifikasi)

| Fase | Lingkup & Artefak Utama | Hasil & Angka Terverifikasi di `$WT` | Status |
|---|---|---|---|
| **U0** (`028a975f`, hardening `25353983`, live Cloud `20261207083750`) | Skema SQL `6` tabel (`rab_upload`, `rab_upload_item`, `rab_upload_analysis`, `rab_corpus_consent`, `rab_corpus_candidate`, `rab_corpus_audit_log`), bucket privat `rab-uploads-private` (`15 MB`, owner-only tanpa super admin), RLS fail-closed, `2` RPC `SECURITY INVOKER` (`admin_view_rab_corpus_candidate`, `admin_moderate_rab_corpus_candidate`), `4` trigger invariant (`immutable_split`, `guard_aktif`, `guard_moderation_fields`, `revoke_cascade`), `scripts/verify-rab-upload-schema.sql`, pure TS SHA-256 (`sha256.ts`), + hardening trigger `20261207154000`. | `sha256.test.ts` **`8/8`** PASS; `rabUploadRls.test.ts` **`16/16`** PASS; serta **terverifikasi live di Supabase Cloud (`zzwqfmdyncxbolestkqp`)**: **`gate_u0_schema_passed = true`** (`tables_found = 6`, `tables_with_rls = 6`, `tables_with_policies = 6`, `tables_revoked_from_anon = 6`, `core_triggers_active = 3`, `security_invoker_rpcs_valid = 2`, `private_bucket_valid = 1`, `storage_object_policies = 4`). | **LULUS & Terpasang di Cloud (Menunggu Uji Transaksi User & Tinjauan Hukum U8)** |
| **U1** (`25353983`) | Parser zero-dependency `units.ts`, `csvParser.ts`, `tableExtractor.ts`, `xlsxAdapter.ts`, `pdfTextParser.ts`, serta [`U1-PARSING.md`](U1-PARSING.md). | Fixture korpus terstruktur (`rab-19`, `rab-20`, `rab-21a`, `rab-21b` = `112` item + `28` header + `40` ringkasan = `180` baris/format): **`180/180` (`100,0%`)** di CSV, XLSX (multi-sheet pengecoh), dan PDF teks dengan **`0`** subtotal ganda (`4/4` tepat). Ekstraksi `source.pdf` nyata (`pdfjs-dist`): `rab-19` **`33/33`**, `rab-20` **`43/43`** (hlm. 8 terdeteksi minim teks `88` karakter), `rab-21` **`18/18`** (`0` bocor summary). `parser.test.ts` **`8/8`** PASS. | **LULUS Gerbang U1** |
| **U2** (`0a53bf88`) | Mapper katalog hibrida (`mapper.ts` + `reconfirmMappingRow`) berbasis normalisasi sinonim + IDF, konteks seksi, kompatibilitas satuan, dan disambiguasi domain (Aturan A3), serta [`U2-PEMETAAN.md`](U2-PEMETAAN.md). | Pada `112` item nyata (`100` berlabel; `95` ID valid katalog): `highConfidencePrecision` = **`85/89` (`95,51%`)** pada label valid katalog / **`85/94` (`90,43%`)** pada seluruh `100` item berlabel (termasuk `5` label warisan `struktur.beton`). Overall precision & recall = **`91/95` (`95,79%`)**. **`100%`** item `sedang` (`10`), `rendah` (`1`), dan `unmapped` (`0` korpus / `4/4` item non-katalog) masuk konfirmasi U9 (`needsConfirmation: true`, `userConfirmed: false`). `mapper.test.ts` **`5/5`** PASS. | **LULUS Gerbang U2** |
| **U3** (`fadaf82b`) | Analyzer selisih deterministik (`analyzer.ts`: `analyzeUploadedRab`, `buildComparisonProject`, `CURRENT_RAB_READINESS_STATUS`), Wizard 3 Langkah (`UploadRab.tsx`), tab **`Analisa Upload`** di `RabDetail.tsx`, dan runtime service `apps/web/src/services/rabUploadService.ts` + `RabPage.tsx`. | Berfungsi **100% penuh tanpa `ConsentRecord`** (Aturan U1); mengecualikan baris `sedang`/`rendah` yang belum dikonfirmasi hingga `reconfirmMappingRow(..., true)` (Aturan U9); menampilkan label jujur U10 (`76,54/100`, `INDIKATIF`, `BELUM T1`). `analyzer.test.ts` **`6/6`** PASS; `rabUploadService.test.ts` **`12/12`** PASS. | **LULUS** |
| **U4** (`d6172d79`) | Persetujuan opt-in 3 tingkat (`consent.ts`: `private_only` bawaan, terpisah dari ToS, pratinjau JSON persis + SHA-256 sebelum konfirmasi, pencabutan instan), anonimisasi PII + pengkasaran Kab/Kota (`anonymizer.ts`: `anonymizeRabUpload`, `coarsenLocationToKabKota`, `detectPiiLeaks`), dan draf legal UU PDP (`docs/legal/`). | **`0` kebocoran PII** pasca-audit red-team (menutup celah rekening/a.n., telepon bertanda kurung, sapaan & badan usaha bertitik, kode pos bebas, serta ekstraksi token/bi-gram terlarang). `anonymizer.test.ts` **`8/8`** PASS; `consent.test.ts` **`4/4`** PASS; `uploadRab.ui.test.tsx` **`3/3`** PASS. | **LULUS (Teknis; Menunggu Tinjauan Hukum U8)** |
| **U5** (`49258d9f`) | Validator otomatis 6 gerbang (`CONSISTENCY_ITEMS`, `ARITHMETIC_CLEAN`, `METADATA_COMPLETE`, `COST_PER_M2_RANGE`, `ZERO_PII_GATE`, `NO_DUPLICATE`), deteksi duplikat exact & near-duplicate, split deterministik immutable sebelum eval (`assignDeterministicSplit`), laporan cakupan (`buildCorpusCoverageReport`), dan UI moderasi admin fail-closed (`CorpusModeration.tsx`). | `validator.test.ts` **`7/7`** PASS; `moderation.ui.test.tsx` **`3/3`** PASS (non-admin ditolak fail-closed, catatan penolakan wajib `>= 5` karakter, approval + audit log, pencabutan instan). Uji deteksi duplikat terhadap seluruh `17` kasus aktif `data/benchmark/rab-nyata/`: **`17/17`** self-duplicate terdeteksi dan **`0`** false-positive lintas kasus. | **LULUS** |
| **U6** (`8cb13731`) | Manifes korpus kontribusi (`data/korpus-kontribusi/manifest.json` + `README.md`), `corpusLoader.ts` (penegakan U3–U6 + pemisahan `rab_perencanaan` vs `realisasi_lapangan`), integrasi ke `validasi-benchmark.ts`, `backtest.ts`, `score-rab-readiness.ts`, dan `.github/workflows/rab-gate.yml` (`feat/rab-upload*` + `rabUploadRls.test.ts` & `rabUploadService.test.ts`). | `corpusIntegration.test.ts` **`4/4`** PASS; `manifest.json` jujur kosong (`0` kasus aktif); rubrik A1 tetap utuh dan `SCORE.json` tetap **`76.54 / 100`** (`totalRounded: 77`, `maxPossibleWithoutHumanGates: 85`, `humanGateBlockedPoints: 10`); `UJI-HASH.json` (`c9686d15`) tidak disentuh. | **LULUS** |

---

## 3. Verifikasi Terakhir di `$WT` (Sebelum Commit U7)

Seluruh pemeriksaan berikut dijalankan langsung pada worktree `rab-upload-korpus`:

- **`modul-rab-arena` Typecheck & Vitest (Upload & UI):**
  - `npm run typecheck` (`tsc --noEmit`) — **PASS (exit 0)**
  - `npx vitest run src/upload src/ui/uploadRab.ui.test.tsx src/ui/moderation.ui.test.tsx --maxWorkers=1` — **`10/10` file, `56/56` tes PASS** (`sha256.test.ts` `8/8`, `parser.test.ts` `8/8`, `mapper.test.ts` `5/5`, `analyzer.test.ts` `6/6`, `anonymizer.test.ts` `8/8`, `consent.test.ts` `4/4`, `validator.test.ts` `7/7`, `corpusIntegration.test.ts` `4/4`, `uploadRab.ui.test.tsx` `3/3`, `moderation.ui.test.tsx` `3/3`).
- **`apps/web` Typecheck & Vitest (RLS, Upload Service, Flag RAB, Estimator, & Ledger):**
  - `npm run typecheck` (`tsc --noEmit`) — **PASS (exit 0)**
  - `npx vitest run src/services/rabUploadRls.test.ts src/services/rabUploadService.test.ts src/lib/rab.test.ts src/services/rabService.test.ts src/components/admin/readinessLedger.test.ts` — **`5/5` file, `46/46` tes PASS** (`rabUploadRls.test.ts` `16/16`, `rabUploadService.test.ts` `12/12`, `rab.test.ts` `8/8`, `rabService.test.ts` `7/7`, `readinessLedger.test.ts` `3/3`).
- **Validasi Benchmark, BPS IKK, Held-Out Hash, Skor Readiness & Sinkronisasi:**
  - `validasi-benchmark.ts`: **`17 kasus aktif (10 kalibrasi / 7 uji). Status: LULUS`** + **`Korpus kontribusi: 0 entri (0 aktif). Status: LULUS`**
  - `ekstrak-ikk.ts --check`: **`IKK_CHECK_OK provinces=38 regencies=514 total=552`**
  - `backtest.ts --verify-uji-hash`: **`UJI_HASH_OK count=7 combinedSha256=c9686d1537f29af162e43cb62d900058b2fca8071dc8e38cd57de8bafc7a7dda`**
  - `score-rab-readiness.ts --verify-ci --check-no-regression`: **`SCORE_RAB_OK total=76.54 rounded=77 maxWithoutHumanGates=85 blockedHuman=10 out=docs/audit/rab-92/SCORE.json`**
  - `node scripts/sync-readiness.mjs --check`: **`READINESS_SYNC_OK`**
  - `node scripts/sync-agent-shared.mjs --check`: **`SYNC_AGENT_SHARED_OK files=58`**

---

## 4. Keterbatasan Jujur Saat Ini

1. **Kualitas OCR PDF Scan Gambar:** Jalur fallback `pdf_ocr` diuji menggunakan `mock-tesseract-ocr` pada unit test serta mekanisme deteksi halaman minim teks (`< 80` karakter non-spasi/halaman -> `requiresOcr = "true"`) di environment tanpa `canvas`/`tesseract.js`. Akurasi OCR pada berkas scan dunia nyata yang buram, miring, berstempel tebal, atau tulisan tangan belum diuji secara empiris.
2. **Belum Ada Uji End-to-End Transaksi Akun Nyata di Supabase Cloud:** Migrasi SQL [`20261207120000_rab_upload_and_corpus_consent.sql`](../../../my-supabase-project/supabase/migrations/20261207120000_rab_upload_and_corpus_consent.sql) dan hardening [`20261207154000_rab_upload_revoke_trigger_execute_authenticated.sql`](../../../my-supabase-project/supabase/migrations/20261207154000_rab_upload_revoke_trigger_execute_authenticated.sql) sudah diterapkan ke Supabase Cloud (`zzwqfmdyncxbolestkqp`, versi `20261207083750`) dan lulus skrip verifikasi skema read-only `verify-rab-upload-schema.sql` (**`gate_u0_schema_passed = true`**), namun uji end-to-end transaksi unggah/storage dengan sesi 2 akun berbeda di browser live belum dijalankan. Note keamanan: `public.rab_corpus_consent_is_active` berstatus `WARN` pada advisor sebagai `SECURITY DEFINER` yang dipanggil `authenticated` secara sengaja agar policy RLS super admin memeriksa boolean aktif consent tanpa membuka baris `rab_corpus_consent`.
3. **Korpus Kontribusi Masih `0` Kasus Nyata:** `data/korpus-kontribusi/manifest.json` berisi `0` entri aktif (`0` `rab_perencanaan` dan `0` `realisasi_lapangan`). Status kalibrasi lapangan engine RAB tetap **`BELUM T1`** dan blocker **`03-R4`** tetap **`KRITIS`**.
4. **Draf Hukum Belum Ditinjau Penasihat Hukum (U8):** Kedua dokumen legal (`DRAF-PERSETUJUAN-KORPUS-RAB.md` & `DRAF-KEBIJAKAN-PRIVASI-RAB.md`) adalah draf teknis awal berstatus `DRAFT_BELUM_DITINJAU_HUKUM`. **DILARANG** mengklaim atau mempublikasikan fitur pengumpulan korpus sebagai sudah sesuai hukum sebelum peninjauan hukum selesai.

---

## 5. Daftar Aksi Pemilik (Human Gates) Sebelum Aktivasi Produksi

Sebelum fitur Upload RAB & Korpus Berpersetujuan diaktifkan untuk pengguna umum di produksi (`isRabEnabled()` tetap **`false`** selama gerbang berikut belum tuntas):

1. **Gerbang Hukum (U8) — Tinjauan Penasihat Hukum (UU PDP No. 27/2022):**
   - Lakukan tinjauan hukum profesional atas [`docs/legal/DRAF-PERSETUJUAN-KORPUS-RAB.md`](../../legal/DRAF-PERSETUJUAN-KORPUS-RAB.md) dan [`docs/legal/DRAF-KEBIJAKAN-PRIVASI-RAB.md`](../../legal/DRAF-KEBIJAKAN-PRIVASI-RAB.md) (khususnya kesesuaian terhadap **Pasal 8**, **Pasal 11**, dan **Pasal 20** UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi), lalu perbarui `legal_review_status` setelah disahkan.
2. **Gerbang Basis Data Cloud — Selesai Diterapkan & Diverifikasi (`gate_u0_schema_passed = true`):**
   - Migrasi [`20261207120000_rab_upload_and_corpus_consent.sql`](../../../my-supabase-project/supabase/migrations/20261207120000_rab_upload_and_corpus_consent.sql) (tercatat di Cloud sebagai versi `20261207083750`) + [`20261207154000_rab_upload_revoke_trigger_execute_authenticated.sql`](../../../my-supabase-project/supabase/migrations/20261207154000_rab_upload_revoke_trigger_execute_authenticated.sql) sudah aktif di Supabase Cloud (`zzwqfmdyncxbolestkqp`) dan lulus [`scripts/verify-rab-upload-schema.sql`](../../../scripts/verify-rab-upload-schema.sql) (`tables_found=6`, `tables_with_rls=6`, `tables_revoked_from_anon=6`, `core_triggers_active=3`, `security_invoker_rpcs_valid=2`, `private_bucket_valid=1`, `storage_object_policies=4`, `gate_u0_schema_passed=true`).
3. **Gerbang Data Lapangan (`03-R4` / `realisasi-lapangan`) — Pengumpulan & Moderasi Realisasi Nyata:**
   - Kumpulkan dan moderasi minimal **`5` proyek realisasi lapangan non-sintetik** (`realisasi_lapangan`, `synthetic: false`, bebas PII, persetujuan aktif, lengkap dengan bukti kontrak/SPK/invoice) untuk menutup **`03-R4 [KRITIS]`** dan melampaui status **`BELUM T1`**, **baru setelah ketiga gerbang di atas terpenuhi** pertimbangkan pembukaan flag produksi `isRabEnabled()`.
