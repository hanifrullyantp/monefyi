# Laporan Verifikasi Produksi, Staging, Build, UI, & CI Gate (Fase F7)

- **Branch / Worktree:** `feat/rab-92-jujur`
- **Status Gerbang Manusia `seed-live-verified` (5 poin):** **`MENUNGGU EKSEKUSI PEMILIK`**
- **Keberadaan `docs/audit/rab-92/SEED-LIVE-VERIFIED.json`:** **TIDAK ADA** (diverifikasi langsung via `ls` dan `generate-supabase-seed.ts --check` → `"seedLiveVerifiedJsonExists": false`; patuh **Aturan A6**).
- **Panduan Eksekusi Pemilik:** [`docs/audit/rab-92/EKSEKUSI-SEED-PEMILIK.md`](EKSEKUSI-SEED-PEMILIK.md) dan skrip verifikasi read-only [`scripts/verify-rab-supabase-seed.sql`](../../../scripts/verify-rab-supabase-seed.sql).

---

## 1. Verifikasi Build Produksi & Typecheck

Seluruh build dijalankan secara berurutan (sequential) tanpa mengubah flag `.env*` produksi:

| Paket | Perintah | Status | Output & Ukuran Chunk Utama |
|---|---|---|---|
| `modul-rab-arena` | `npm run typecheck` (`tsc --noEmit`) | **LULUS** (exit `0`) | Tanpa galat tipe TypeScript |
| `modul-rab-arena` | `npm run build` (`vite build`, Vite `v7.3.7`) | **LULUS** (exit `0`) | `2363 modules transformed`; `vite:singlefile` inlining `index-DI3UP9B4.js` + `style-DxWK-CF3.css` → `dist/index.html` **`1,984.24 kB │ gzip: 540.31 kB`** (`17.45s`) |
| `apps/web` | `npm run typecheck` (`tsc --noEmit`) | **LULUS** (exit `0`) | Tanpa galat tipe TypeScript |
| `apps/web` | `npm run build` (`prebuild`: `sync-readiness.mjs` + `vite build`, Vite `v7.3.2`) | **LULUS** (exit `0`) | `prebuild`: `Synced readiness: score=80/100 (raw=80), modules=8, relations=16, docs=51/51, critical=2`; `3682 modules transformed`; `vite:singlefile` inlining `index-B6o2mN3G.js` + `style-DKAVtp7g.css` → `dist/index.html` **`12,308.13 kB │ gzip: 3,825.56 kB`** (`1m 14s`) |

---

## 2. Status Flag Staging & Produksi

Konfigurasi gerbang fitur pada [`apps/web/src/lib/rab.ts`](../../../apps/web/src/lib/rab.ts) dan berkas `.env*` telah dikonfirmasi:

- **`isRabEnabled()` default `false` di produksi:** Membaca `VITE_RAB_ENABLED ?? NEXT_PUBLIC_RAB_ENABLED`. Mengembalikan `false` jika variabel lingkungan tidak disetel (`undefined`/`null`) atau bernilai selain `'true'` (mis. `'false'`, `'0'`, `'1'`, `''`, `'yes'`, `'on'`).
- **Pemeriksaan `.env*`:** Tidak ada berkas `.env*` di root worktree, `apps/web`, maupun `modul-rab-arena` yang mengaktifkan `VITE_RAB_ENABLED` atau `NEXT_PUBLIC_RAB_ENABLED` secara permanen (`NO_ENV_RAB_FLAG`).
- **Akses `canAccessRab(email, emailVerified)`:** Memanggil `isRabSuperAdmin(email, emailVerified)` yang mewajibkan `emailVerified === true` dan `isSuperAdminHanif(email)` (`hanif.rullyant@gmail.com`). Pengguna non-super-admin maupun email belum terverifikasi selalu ditolak (`false`), sementara super admin terverifikasi tetap dapat meninjau `/app/rab` untuk keperluan staging/review meski flag publik produksi `false`.
- **Verifikasi unit test flag (`apps/web/src/lib/rab.test.ts`):** **`8/8` tests LULUS**.

---

## 3. Verifikasi UI, Ekspor, & Unit/Integration Test

### 3.1 Komponen UI & Ekspor yang Diverifikasi

1. **`modul-rab-arena/src/ui/screens/RabDetail.tsx`:**
   - Menampilkan badge status `INDIKATIF` / `RAB DETAIL` serta banner kejujuran `data-testid="rab-honesty-banner"` sesuai kondisi kalibrasi harga lokal, koefisien SE 47, volume, dan konfirmasi struktur (`STATUS INDIKATIF`, `BELUM PENUH TERKALIBRASI LOKAL (RAB DETAIL)`, atau terkalibrasi penuh).
   - Menampilkan blok ketidakpastian `data-testid="p10-p90-range"` berisi `rab-p10`, `rab-p90`, dan `data-testid="rab-p10-p90-spread"` (`Lebar rentang ...% (-...% s.d. +...% terhadap estimasi utama)` beserta keterangan tingkat keyakinan `80%`).
   - Tombol `Buat penawaran` meneruskan metadata komersial (`label`, `confidence`, `indikator`, `commercialProfile`, `markupBasis`, `structureConfirmed`, `isUncalibrated`, `p10`, `p90`) ke host.
2. **`modul-rab-arena/src/ui/screens/Actuals.tsx`:**
   - Menampilkan kartu status kalibrasi lapangan `data-testid="calibration-tier-card"` untuk Tier **T1** (`>= 5` proyek nyata non-sintetik & sumber sah di `>= 1` daerah), **T2** (`>= 10` proyek di `>= 2` daerah), dan **T3** per lokasi aktif.
   - Menolak entri tanpa sumber sah dan menolak/mengabaikan data `synthetic: true` (Aturan A5) pada perhitungan T1 serta ekspor `realisasi-terverifikasi.json`.
3. **Ekspor & Integrasi WhatsApp (`modul-rab-arena/src/integration/exporters.ts`, `apps/web/src/services/rabService.ts`, `apps/web/src/lib/whatsappQuotationMessage.ts`, `apps/web/src/lib/whatsappEstimationPresets.ts`):**
   - `whatsappSummary()` menyertakan `Kisaran P10–P90` serta tag `[PERINGATAN INDIKATIF RAB]` jika `rab.label !== "RAB DETAIL" || rab.indikator.hargaDasar < 100 || !structureConfirmed`.
   - `rabProjectToEstimationDraft()` menyisipkan `[PERINGATAN INDIKATIF RAB]` dan kisaran `P10–P90` pada `notes` bila belum terkalibrasi penuh; `buildRabShareSummary()`, `buildWhatsAppQuotationMessage()`, dan `buildWhatsAppFollowUpMessage()` mempertahankan kedua penanda tersebut lewat `extractRabNoteHighlights()`.

### 3.2 Hasil Exact Vitest `apps/web`

Perintah: `VITE_SUPABASE_URL="https://example.supabase.co" VITE_SUPABASE_ANON_KEY="test-anon-key" npx vitest run src/lib/rab.test.ts src/services/rabService.test.ts src/services/rabPriceService.test.ts src/lib/whatsappEstimationPresets.test.ts`

- **Hasil:** **`Test Files 4 passed (4)` | `Tests 23 passed (23)`** (`4.60s`, exit `0`):
  - `src/services/rabPriceService.test.ts`: `3/3` lulus (`95ms`)
  - `src/services/rabService.test.ts`: `7/7` lulus (`517ms`)
  - `src/lib/whatsappEstimationPresets.test.ts`: `5/5` lulus (`167ms`)
  - `src/lib/rab.test.ts`: `8/8` lulus (`15ms`)

### 3.3 Hasil Exact Vitest `modul-rab-arena` (`--maxWorkers=1`)

Perintah: `./node_modules/.bin/vitest run --maxWorkers=1`

- **Hasil:** **`Test Files 34 passed (34)` | `Tests 303 passed (303)`** (`185.50s`, exit `0`).
- **Perbaikan `src/engine/e02-carport.test.ts` (`4/4` lulus):**
  - Pada temuan awal F7, kasus uji penghapusan carport sempat gagal (`241154815 < 235873573`) karena fixture `modelRemovedCarport` menghapus room `carport` (`3×5 m`) tanpa menyusutkan `levels[0].footprint` (`48 m²`), sehingga aturan F4 pada `derived.ts` (`roofBaseArea = groundArea - groundCarportArea`) menaikkan luas atap utama dari `33 m²` menjadi `48 m²`.
  - Setelah fixture `modelRemovedCarport` diperbaiki menggunakan poligon L `footprintWithoutCarport` (`48 m² → 33 m²`, `area: 33`), `src/engine/e02-carport.test.ts` lulus penuh (`4/4`, `181ms`) dan seluruh suite `modul-rab-arena` hijau penuh (`34/34` files, `303/303` tests).
- **Rincian suite UI, integrasi, cakupan, anti-double-count, & takeoff yang LULUS:**
  - `src/ui/ui.test.tsx`: `6/6` lulus (termasuk verifikasi DOM `rab-p10`, `rab-p90`, `rab-p10-p90-spread`, dan `rab-honesty-banner`)
  - `src/ui/actuals.test.tsx`: `3/3` lulus (status `BELUM T1` / `Siap T1`, validasi sumber, tolak `synthetic: true`, ekspor JSON)
  - `src/ui/auditFixes.test.tsx`: `3/3` lulus
  - `src/ui/commercialSettings.test.tsx`: `2/2` lulus
  - `src/ui/priceBook.test.tsx`: `2/2` lulus
  - `src/ui/phase1.ui.test.tsx`: `1/1` lulus
  - `src/ui/plan/planEditor.test.tsx`: `5/5` lulus
  - `src/integration/houseSceneBridge.test.tsx` (`4/4`), `src/integration/houseScene.test.ts` (`6/6`), `src/integration/houseSceneContract.test.ts` (`2/2`)
  - `src/engine/antiDoubleCount.test.ts` (`5/5`), `src/engine/scopeCheck.test.ts` (`4/4`), `src/engine/e02-carport.test.ts` (`4/4`), `src/geometry/f1-takeoff.test.ts` (`3/3`), `src/geometry/f4-takeoff.test.ts` (`3/3`)

---

## 4. Verifikasi Data Harga, Corpus Benchmark, Split Uji, Readiness Ledger, & CI Gate

| Pemeriksaan | Perintah | Status & Output Exact |
|---|---|---|
| Corpus Benchmark | `./modul-rab-arena/node_modules/.bin/tsx modul-rab-arena/scripts/validasi-benchmark.ts` | **LULUS** (exit `0`) — `Ringkasan: 17 kasus aktif (10 kalibrasi / 7 uji). Status: LULUS` |
| Seed Generator Check | `./modul-rab-arena/node_modules/.bin/tsx modul-rab-arena/scripts/harga/generate-supabase-seed.ts --check` | **LULUS** (exit `0`) — `status: "SEED_CHECK_OK"`, `sources: 10`, `ikk: 552`, `referencesTotal: 268`, `referencesTerbit: 253`, `referencesDraftOutlier: 15`, `verifierReadOnly: true`, `seedLiveVerifiedJsonExists: false` |
| BPS IKK 2025 Check | `./modul-rab-arena/node_modules/.bin/tsx modul-rab-arena/scripts/harga/ekstrak-ikk.ts --check` | **LULUS** (exit `0`) — `IKK_CHECK_OK provinces=38 regencies=514 total=552` |
| Held-Out Uji Hash (A2/A4) | `./modul-rab-arena/node_modules/.bin/tsx modul-rab-arena/scripts/backtest.ts --verify-uji-hash` | **LULUS** (exit `0`) — `UJI_HASH_OK count=7 combinedSha256=c9686d1537f29af162e43cb62d900058b2fca8071dc8e38cd57de8bafc7a7dda` |
| Readiness Ledger Sync | `node scripts/sync-readiness.mjs --check` | **LULUS** (exit `0`) — `READINESS_SYNC_OK score=80/100 modules=8 relations=16 docs=51/51 critical=2` |
| Workflow CI Gate | [`.github/workflows/rab-gate.yml`](../../../.github/workflows/rab-gate.yml) | **HIJAU PENUH** — aktif pada `pull_request` dan `push` (`main`, `feat/rab-92*`); mencakup typecheck & vitest (`modul-rab-arena` `34/34` files, `apps/web`), `validasi-benchmark.ts`, `ekstrak-ikk.ts --check`, `backtest.ts --verify-uji-hash`, `sync-readiness.mjs --check`, dan `score-rab-readiness.ts --verify-ci --check-no-regression` |

---

## 5. Status Gerbang Manusia 5 Poin (`seed-live-verified`)

- **Status:** **`MENUNGGU EKSEKUSI PEMILIK`**
- **Poin Tertahan:** **5 poin** pada kategori *Produksi & kualitas* (`productionQuality.breakdown.seedLiveVerified`) di `scripts/score-rab-readiness.ts` (di luar 10 poin gerbang manusia `realisasi-lapangan`).
- **Tindakan yang Diperlukan Pemilik (Aturan A6):**
  1. Menjalankan [`scripts/supabase-seed-rab-prices.sql`](../../../scripts/supabase-seed-rab-prices.sql) (atau `supabase db push` di `my-supabase-project`) pada Supabase live.
  2. Menjalankan skrip verifikasi read-only [`scripts/verify-rab-supabase-seed.sql`](../../../scripts/verify-rab-supabase-seed.sql) dan memastikan `gate_seed_live_passed = true` (`10` sumber, `552` IKK 2025, `253` referensi `terbit`, `15` outlier tetap `draft`, `0` pelanggaran provenance).
  3. Membuat `docs/audit/rab-92/SEED-LIVE-VERIFIED.json` berisi `"verifiedByOwner": true`, stempel waktu UTC `"verifiedAt"`, `"projectRef"`, dan `"counts"` aktual sesuai [`docs/audit/rab-92/EKSEKUSI-SEED-PEMILIK.md`](EKSEKUSI-SEED-PEMILIK.md).
