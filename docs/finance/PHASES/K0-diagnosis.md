# Fase K0 — Diagnosis Berbukti: Finance V2 "Akurasi Nyata"

**Tanggal:** 2026-12-06  
**Orchestrator:** Argon (Mode Otonom)  
**Target:** Modul `06` Finance V2 & CFO (baseline `77/100` -> target `>= 90/100`)  
**Status Fase:** `DONE` (Audit baca-saja, SQL diagnostik `docs/finance/sql/diagnostic.sql`, & uji reproduksi independen `k0NegativeRepro.test.ts` lulus)

---

## Ringkasan Eksekutif Akar Masalah

Laporan keuangan minus dan tidak akurat di produksi disebabkan oleh **kombinasi 5 akar masalah struktural**:
1. **Pemotongan diam-diam > 1.000 jurnal (`loadReportData.ts:15-37, 74-93`):** Pada baseline produksi 2026-11-25, organisasi utama (`Intero`) sudah mencatat **`1.721` entri jurnal (`3.444` baris)**, melampaui batas default PostgREST/Supabase 1.000 baris. Query tunggal tanpa loop `.range()` diam-diam menghilangkan **~721+ entri jurnal** (~42% data historis).
2. **Pengakuan pendapatan DP default `'termin'` (`Q-05` & `G0-5`):** DP masuk dicatat ke liabilitas `uang_muka_klien` (belum diakui ke pendapatan), sementara biaya proyek langsung masuk ke `hpp_*` di Laba/Rugi. Pada baseline produksi 2026-11-25 tercatat **`uang_muka_klien = Rp 148.000.000`** belum terakui vs **`laba = -Rp 298.594.878`** dan **`kas = -Rp 179.019.149`**. UI belum menampilkan berdampingan **"Laba Akuntansi"** dan **"Posisi Kas Proyek"**.
3. **Dua sumber kebenaran & heuristik bertentangan antar-laporan:**
   - `profitLossReport.ts` memakai heuristik per-baris + cabang `'laba'` legacy (`L128-L166`) serta `journalRefMap` terbatas rentang tanggal (`L53-L94`).
   - `projectReport.ts:23-26` memakai heuristik mentah baris `kas` yang menghitung **DP `uang_muka_klien` (`+Rp 30jt`) sebagai pendapatan proyek**!
   - `balanceSheetReport.ts:85-111` berganti-ganti antara `accounts.current_balance` (live) vs replay jurnal tergantung tanggal `asOf`, tanpa uji rekonsiliasi P&L vs Neraca.
4. **Ketidaksinkronan zona waktu UTC vs WIB & pembulatan campur:** `overviewCardsService.ts:20-28`, `balanceSheetReport.ts:85`, `cashFlowReport.ts:43-45`, `periodCloseService.ts:10-19`, dan `LaporanPage.tsx:27-39` mencampur `new Date().toISOString().slice(0,10)` (UTC) dengan `new Date().getFullYear()` (lokal browser), sementara `balanceSheetReport.ts`, `cashFlowReport.ts`, dan `projectReport.ts` memakai pembulatan `Math.round(n * 100) / 100` (2 desimal) alih-alih integer rupiah (`toRupiah`).
5. **Tutup bulan (`periodCloseService.ts`) non-atomik & tanpa gerbang:** Mengambil `totalKas` dan `totalHutang` dari saldo **live** (bukan per akhir bulan), tidak mewajibkan bulan sebelumnya ditutup, tidak menjalankan checklist `G2` (`evaluateMonthCloseChecklist`), dan menulis 4 langkah DB terpisah tanpa transaksi atomik.

---

## K0-A — Status Migrasi Repo vs DB Produksi & Baseline SQL Diagnostik

> **Keterbatasan Akses (Kebijakan Keamanan):** Agen tidak mengakses DB produksi secara langsung dan tidak membaca `.env*`. Status di bawah memisahkan bukti historis terverifikasi vs item yang wajib diverifikasi pemilik via [`docs/finance/sql/diagnostic.sql`](file:///Users/user/Documents/GitHub/monefyi/docs/finance/sql/diagnostic.sql).

### 1. Inventaris Migrasi Repo (`my-supabase-project/supabase/migrations/`)

| Rentang Migrasi | Cakupan | Status Produksi (Jujur) |
|---|---|---|
| `20261124100000` – `20261124200000` (16 file F0–G10) | Kebenaran akuntansi F0, COA F1, G0-1..G0-6, G1-1..G1-2, G2, G4, G5, G8, G7, G10 | **TERPASANG** (terverifikasi eksekusi Gate 3 tanggal 2026-11-25) |
| `20261127000000` – `20261203143500` (8 file pasca-G10) | `agent_semantic_search`, `rab_schema`, `rab_app_state_rls`, `rab_price_tables`, `midtrans`, `optimize_disk_io`, `lockdown_public_rls`, `expand_pdf_template_checks` | **BELUM DIVERIFIKASI LOKAL** — jalankan Check 0 di `docs/finance/sql/diagnostic.sql` pada SQL Editor produksi |

### 2. Baseline Angka Produksi Terakhir (`Intero`, Gate 3 — 2026-11-25)
- `total_entries`: **1.721** (`total_lines = 3.444`) -> melebihi batas default 1.000 baris PostgREST!
- `kas_after`: **`-Rp 179.019.149`**
- `uang_muka_after`: **`Rp 148.000.000`** (DP belum diakui sebagai pendapatan)
- `laba_after`: **`-Rp 298.594.878`**
- `needs_review_lines`: **21** baris

### 3. Skrip Diagnostik Produksi (100% Baca-Saja)
Dibuat di [`docs/finance/sql/diagnostic.sql`](file:///Users/user/Documents/GitHub/monefyi/docs/finance/sql/diagnostic.sql) dengan **10 query `SELECT` murni** (`Check 0` s/d `Check 9`):
- `(0)` Status terpasang vs `supabase_migrations.schema_migrations`
- `(1)` Jurnal tidak seimbang (`SUM(debit) <> SUM(credit)`)
- `(2)` Baris jurnal tanpa akun valid (`account_id` orphan / lintas `org_id`)
- `(3)` Akun tipe `'laba'` legacy yang masih bersaldo non-nol
- `(4)` Biaya & pemasukan proyek aktif tanpa `journal_entry_id`
- `(5)` HPP `hpp_uncategorized` & `needs_review`
- `(6)` Kas Proyek / Kas Bisnis bersaldo negatif per akun
- `(7)` Uang Muka Klien (`uang_muka_klien`) belum diakui vs biaya HPP terealisasi per proyek
- `(8)` Selisih `current_balance` vs hasil replay jurnal penuh per akun
- `(9)` Transaksi batas bulan dengan selisih tanggal UTC (`entry_date`) vs WIB (`Asia/Jakarta`)

---

## K0-B — Audit Rumus & Penelusuran Angka Salah -> Penyebab -> Nilai Seharusnya

| Modul / Laporan | Angka / Perilaku Salah | Lokasi Kode (`file:baris`) | Penyebab Teknis | Nilai / Perilaku Seharusnya |
|---|---|---|---|---|
| **3 Kartu Depan — Kartu 1 (Piutang JT)** | `overdueReceivable = Rp 0` padahal ada piutang jatuh tempo tgl 1 pukul `00:30 WIB` | `overviewCardsService.ts:20-28` | `todayIso` memakai `now.toISOString().slice(0,10)` (UTC = kemarin), sedangkan `year`/`month` memakai lokal browser | `overdueReceivable` mencerminkan jatuh tempo per tanggal WIB (`todayWib()`) |
| **3 Kartu Depan — Kartu 2 (Proyek)** | ~42% entri proyek hilang pada org >1.000 jurnal + DP `30jt` dihitung sebagai omzet | `overviewCardsService.ts:53`, `loadReportData.ts:15-37`, `projectReport.ts:23-26` | `loadEnrichedJournalLines` tanpa pagination `.range()`, dan `projectReport.ts:23` fallback membaca baris `kas` | Seluruh halaman dimuat / diagregasi di SQL + pendapatan proyek **hanya** dari akun `pendapatan_proyek` (DP tampil terpisah di `Posisi Kas Proyek`) |
| **Laporan Laba/Rugi (P&L)** | Reversal lintas bulan `opex` masuk `-HPP`, `project_income` kehilangan proyek, `project_close` memotong omzet | `profitLossReport.ts:53-94, 128-166` | `journalRefMap` hanya berisi jurnal dalam rentang filter tanggal; heuristik `'laba'` menebak `referenceType` dan cabang `else` -> `otherExpense` | Reversal & akun dibaca murni dari kategori & tipe akun F1 (`pendapatan` minus `beban`, kecualikan transfer ekuitas) + migrasi reklasifikasi satu kali `'laba'` |
| **Laporan Proyek (`projectReport.ts`)** | `Dr Kas 30jt / Cr Uang Muka Klien 30jt` dilaporkan sebagai `revenue = +Rp 30.000.000` | `projectReport.ts:23-26` | Cabang `else if (line.accountType === 'kas' && !lines.some(...))` menganggap aliran kas non-P&L sebagai pendapatan/biaya proyek | P&L proyek murni `pendapatan_proyek - hpp_*`, disertai angka terpisah **`Posisi Kas Proyek = Kas masuk - Kas keluar`** |
| **Arus Kas (`cashFlowReport.ts`)** | `openingBalance` meleset `Rp 25.000.000` di awal bulan + transaksi historis tanpa `line.project_id` | `cashFlowReport.ts:43-45`, `loadReportData.ts:82-112` | `dayBefore.setDate()` + `.toISOString().slice(0,10)` memundurkan 2 hari di `UTC+7`; `loadAllJournalLinesUpTo` tidak men-select `line.project_id` | `prevDayWib(dateFrom)` kalender murni + `loadAllJournalLinesUpTo` menyeleksi `project_id` & `party_id` dari baris jurnal |
| **Neraca (`balanceSheetReport.ts`)** | Bisa drift dari P&L tanpa deteksi; angka desimal 2 digit; baris akun null dibuang | `balanceSheetReport.ts:33-54, 85-118`, `loadReportData.ts:46, 101` | Sumber ganda (`current_balance` vs replay jurnal) + `today` UTC + `round(n*100)/100` + `if (!acc) continue` | Satu mesin replay buku besar integer rupiah `toRupiah`, pengecekan drift `current_balance === replay`, dan peringatan merah bila ada baris orphan |
| **Tutup Bulan & Laporan Direksi** | Snapshot `totalKas`/`totalHutang` berubah oleh transaksi masa depan; `endingCash` fallback mencampur akrual | `periodCloseService.ts:40-100`, `cfoAnalytics.ts:1270-1272` | Mengambil `getFinanceV2Snapshot` & `loadPayables` **live**; 4 insert terpisah tanpa RPC atomik; tanpa cek checklist G2 / bulan sebelumnya | Satu RPC SQL atomik `planner_finance_close_period_atomic`, saldo snapshot **as-of `periodEnd`**, wajib bulan `N-1` tertutup + lulus checklist G2 |

---

## K0-C — Verifikasi 7 Temuan Kode Teridentifikasi (`file:line`)

| # | Temuan | Bukti Terverifikasi (`file:baris`) | Status K0 |
|---|---|---|---|
| 1 | `loadReportData.ts` tanpa pagination (batas 1.000 baris), akun null dibuang diam-diam, `loadAllJournalLinesUpTo` abai `line.project_id` | [`loadReportData.ts:14-48, 73-118`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/lib/financeV2/reports/loadReportData.ts#L14-L118) | **TERKONFIRMASI 100%** (juga `line.party_id` hilang di `L82-89`) |
| 2 | `profitLossReport.ts` heuristik `'laba'`, cabang `else -> otherExpense`, `journalRefMap` hanya rentang tanggal | [`profitLossReport.ts:53-95, 128-166`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/lib/financeV2/reports/profitLossReport.ts#L53-L166) | **TERKONFIRMASI 100%** (repro menunjukkan `opex` reversal masuk `-HPP`, `project_income` hilang proyek, `project_close` memotong omzet) |
| 3 | P&L (heuristik baris) vs Neraca (`pendapatan - beban`) tanpa cek rekonsiliasi | `profitLossReport.ts` vs [`balanceSheetReport.ts:33-55`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/lib/financeV2/reports/balanceSheetReport.ts#L33-L55) | **TERKONFIRMASI 100%** |
| 4 | `balanceSheetReport.ts` dua sumber saldo & pembulatan campur (`round 2 desimal` vs `toRupiah`) | [`balanceSheetReport.ts:85-118`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/lib/financeV2/reports/balanceSheetReport.ts#L85-L118), [`cashFlowReport.ts:75-77`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/lib/financeV2/reports/cashFlowReport.ts#L75-L77), [`projectReport.ts:50-52`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/lib/financeV2/reports/projectReport.ts#L50-L52) | **TERKONFIRMASI 100%** |
| 5 | `periodCloseService.ts` non-atomik, snapshot live kas/hutang, tanpa wajib bulan N-1 tertutup, checklist G2 tidak dipakai | [`periodCloseService.ts:10-121`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/services/financeV2/periodCloseService.ts#L10-L121) | **TERKONFIRMASI 100%** |
| 6 | `overviewCardsService.ts` & tempat lain memakai `toISOString` (UTC) & `Date` lokal browser | [`overviewCardsService.ts:12-32`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/services/financeV2/overviewCardsService.ts#L12-L32), [`LaporanPage.tsx:27-39`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/pages/finance-v2/LaporanPage.tsx#L27-L39), [`cashFlowReport.ts:43-45`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/lib/financeV2/reports/cashFlowReport.ts#L43-L45) | **TERKONFIRMASI 100%** |
| 7 | Default `'termin'` membuat laba proyek minus saat biaya terjadi & DP belum diakui (`Q-05`) | [`revenueRecognition.ts:60-65`](file:///Users/user/Documents/GitHub/monefyi/packages/domain/src/revenueRecognition.ts#L60-L65) | **TERKONFIRMASI 100%** |

---

## K0-D — Hasil Reproduksi Independen (`k0NegativeRepro.test.ts`)

Dieksekusi oleh Penguji Independen pada [`apps/web/src/lib/financeV2/__tests__/k0NegativeRepro.test.ts`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/lib/financeV2/__tests__/k0NegativeRepro.test.ts):
- Perintah: `npm --prefix apps/web run test -- src/lib/financeV2/__tests__/k0NegativeRepro.test.ts` -> **5/5 PASSED (107ms)** (juga **5/5 PASSED** di `TZ=UTC` + `tsc --noEmit` exit 0).

| Skenario Reproduksi | Angka Dilaporkan Kode Saat Ini | Nilai Seharusnya / Pembanding | Dampak / Selisih Rupiah |
|---|---|---|---|
| **(a) Seed P1 (DP 30jt, Kontrak 100jt, Biaya 65jt, Progres 65%, 2 bulan)** | P&L `netProfit = -Rp 65.000.000` (`revenue = 0`); `computeRecognizableRevenue('termin') = Rp 0` | Dengan `progress_pct`: `Rp 19.500.000` diakui dari DP (`netProfit = -Rp 45.500.000`); Posisi Kas = `-Rp 35.000.000` | **`Rp 19.500.000`** (pengakuan progres) / **`Rp 30.000.000`** (selisih laba akuntansi vs posisi kas) |
| **(b) Reversal lintas bulan (`profitLossReport.ts:53-94`)** | 1. Reversal `project_income` masuk `'Umum'` (atribusi proyek hilang)<br>2. Reversal `opex` legacy masuk `hpp = -20jt`, `opex = 0`<br>3. Reversal `project_close` memotong `revenue = -20jt` | 1. Masuk `'Proyek P1'` (`-20jt`)<br>2. `hpp = 0`, `opex = -20jt`<br>3. `revenue = 0` | **`Rp 20.000.000`** pada masing-masing kasus |
| **(c) `projectReport.ts:23-26` (DP saja & penuh)** | Isolasi DP: `revenue = +Rp 30.000.000`, `net = +Rp 30.000.000`; Penuh: `net = -Rp 35.000.000` | P&L proyek: `revenue = Rp 0` (DP adalah liabilitas), Penuh: `net = -Rp 65.000.000` | **`+Rp 30.000.000`** kelebihan omzet semu |
| **(d) UTC vs WIB (`2026-03-31T17:30:00Z` / `00:30 WIB`)** | `overdueReceivable = Rp 0`; `CashFlow.openingBalance = Rp 0` (`beforeStr = 2026-03-30`) | `overdueReceivable = Rp 15.000.000`; `CashFlow.openingBalance = Rp 25.000.000` | **`-Rp 15.000.000`** piutang JT hilang; **`-Rp 25.000.000`** saldo awal kas hilang |
| **(e) Truncation > 1.000 entri (`1.500` jurnal @ `Rp 100.000`)** | `rangeCalls = 0`, terpotong 1.000 baris -> `hpp = Rp 100.000.000` | Semua `1.500` entri terbaca -> `hpp = Rp 150.000.000` | **`-Rp 50.000.000`** (`500` jurnal hilang diam-diam) |

---

## Penilaian Rubrik Baseline (Setelah Fase K0)

| Kriteria Rubrik | Bobot | Nilai K0 | Justifikasi Jujur |
|---|---:|---:|---|
| 1. Kebenaran akuntansi & klasifikasi | 25 | 13 | COA F1 & RPC atomik sudah ada, tetapi jalur laporan masih penuh heuristik (`profitLossReport`, `projectReport`) & default `'termin'` mendistorsi laba. |
| 2. Integritas data & rekonsiliasi | 20 | 9 | Belum ada cek invarian otomatis di bundle laporan, akun null dibuang diam-diam, P&L vs Neraca belum dikroscek. |
| 3. Laporan bulanan lengkap & tutup bulan | 20 | 10 | `closeFinancePeriod` non-atomik, memakai saldo live, tidak mengecek bulan sebelumnya maupun checklist G2. |
| 4. Kecerdasan & otomatisasi pencatatan | 15 | 8 | Modul domain ada (`proactiveFinance`, `bankStatement`, `anomalyDetection`), belum tersambung ke UI Kas/Dashboard, orphan detector belum ada. |
| 5. Waktu / pembulatan / skala data (`>5.000` entri) | 10 | 3 | Query terpotong pada 1.000 entri, bug UTC vs WIB, pembulatan 2 desimal masih tersisa di beberapa modul laporan. |
| 6. UX keterbacaan (minus dijelaskan) | 5 | 2 | Laba minus akibat DP belum diakui tampil mentah tanpa perbandingan posisi kas; tabel finance belum responsif `< 640px` (`06-R2`). |
| 7. Dokumentasi & audit trail | 5 | 4 | Dokumentasi F0–G11 lengkap dan kini dilengkapi `diagnostic.sql` + `K0-diagnosis.md`. |
| **TOTAL NILAI K0** | **100** | **49** | **BELUM LOLOS (`< 90`, blocker aktif) — Lanjut langsung ke Fase K1.** |

