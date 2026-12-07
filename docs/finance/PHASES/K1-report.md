# Fase K1 — Laporan Gerbang Kebenaran Angka

**Tanggal:** 2026-12-06  
**Orchestrator:** Argon (Mode Otonom)  
**Status Fase:** `DONE` (Seluruh implementasi K1, migrasi + rollback lokal `BLOCKED remote`, & uji independen S1–S10 / skala 5.200 entri lulus)

---

## Ringkasan Perubahan K1

1. **Satu Sumber Kebenaran Laporan (`packages/domain/src/ledgerReportEngine.ts`):**
   - `computeSingleSourceProfitLoss` dan `computeSingleSourceProjectReports` menghitung seluruh laporan P&L, Neraca, Arus Kas, & Proyek dari **satu fungsi berbasis saldo akun per kategori** (`pendapatan`: `credit - debit`, `beban`/`hpp_*`/`beban_opex`: `debit - credit`).
   - Menghapus **100%** heuristik per baris `referenceType`, cabang `else -> otherExpense`, dan cabang mentah `accountType === 'kas'` pada `projectReport.ts` (sehingga DP `uang_muka_klien` tidak pernah lagi dihitung sebagai omzet).
   - Memindahkan pembersihan akun `'laba'` legacy ke migrasi append-only satu kali (`20261206100000_k1_ledger_truth_and_aggregation.sql` -> `planner_finance_reclassify_legacy_laba`); bila ada sisa operasional `'laba'` belum direklasifikasi, laporan memunculkan `integrityWarnings` alih-alih menebak bucket.
2. **Paginasi Penuh & Integritas Baris (`loadReportData.ts` + SQL RPC):**
   - Menambahkan loop paginasi penuh `.range(offset, offset + 999)` untuk menembus batas 1.000 baris PostgREST, sekaligus menambahkan `project_id` & `party_id` pada `loadAllJournalLinesUpToWithDiagnostics`.
   - Menambahkan RPC agregasi skala besar `planner_finance_period_summary` & `planner_finance_account_balance_drift` (`BLOCKED remote`).
   - Melarang pembuangan baris diam-diam (`if (!acc) continue`): setiap baris tanpa akun COA memicu peringatan `missing_account_join`.
3. **Cek Invarian Otomatis (`packages/domain/src/reportInvariants.ts`):**
   - Mengevaluasi otomatis 6 invarian pada setiap `buildFinanceReportBundle` & kartu depan:
     - `(a) balanced_journals`: `SUM(debit) === SUM(credit)` (total & per jurnal)
     - `(b) pl_matches_account_balances`: `P&L netProfit === SUM(pendapatan) - SUM(beban)`
     - `(c) opening_equals_prior_closing`: kesinambungan saldo awal vs saldo akhir bulan sebelumnya
     - `(d) balance_sheet_balanced`: `Total Aktiva === Total Pasiva`
     - `(e) current_balance_matches_replay`: `accounts.current_balance === replay jurnal penuh`
     - `(f) no_missing_account_lines`: `0` baris orphan / terpotong / `'laba'` legacy tak tereklasifikasi.
   - Bila ada invarian gagal, [`LaporanPage.tsx`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/pages/finance-v2/LaporanPage.tsx) & [`FinanceOverviewThreeCards.tsx`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/components/finance-v2/FinanceOverviewThreeCards.tsx) menampilkan banner merah eksplisit (`role="alert"`).
4. **Zona Waktu Tunggal `Asia/Jakarta` (`packages/domain/src/dates.ts`) & Rupiah Bulat (`toRupiah`):**
   - Menambahkan `todayWib`, `yearStartWib`, `toWibDateString`, `monthRangeWib`, `prevDayWib`, dan `prevMonthWib` untuk menggantikan seluruh `toISOString().slice(0,10)` UTC dan `Date` lokal browser di `overviewCardsService.ts`, `balanceSheetReport.ts`, `cashFlowReport.ts`, `revenueRecognitionService.ts`, `financeReportMonth.ts`, `financeReportEligibility.ts`, & `LaporanPage.tsx`.
   - Menghapus pembulatan 2 desimal (`Math.round(n * 100) / 100`) pada seluruh modul laporan & `balanceSheetService.ts`; semua nominal wajib integer rupiah via `toRupiah`.
5. **Pengakuan Pendapatan DP & Tampilan Ganda Proyek (`Q-05` & `D-K1-01`):**
   - Menambahkan `resolveEffectiveRevenueRecognitionMethod` di `packages/domain/src/revenueRecognition.ts`: proyek dengan RAP/progres `> 0` otomatis memakai `'progress_pct'` kecuali `'termin'` diatur eksplisit.
   - Menampilkan berdampingan **Laba Akuntansi** dan **Posisi Kas Proyek (DP diterima − biaya terbayar)** beserta `profitExplanation` agar minus akibat penundaan pengakuan DP tidak menyesatkan.

---

## Bukti Uji Independen K1 (S1–S10, Skala 5.200 Entri, WIB, & SQL)

- **Suite 1 (`k1LedgerTruthS1ToS10.test.ts` + `k0NegativeRepro.test.ts`):**
  - Perintah: `npm --prefix apps/web run test -- src/lib/financeV2/__tests__/k1LedgerTruthS1ToS10.test.ts src/lib/financeV2/__tests__/k0NegativeRepro.test.ts`
  - Hasil aktual: **2 file lulus (19/19 tes PASS)**:
    - `S1` (Proyek normal untung): DP `30jt`, progress `80%` (`24jt`), termin `50jt`, HPP `45jt` -> Laba `29jt`, seluruh invarian `ok === true`.
    - `S2` (Proyek benar-benar rugi): Kontrak `100jt`, pendapatan `80jt`, HPP `115jt` -> `-35.000.000` jujur + invarian `ok === true`.
    - `S3` (Beli kredit lintas bulan): HPP di Bulan 1 via `hutang_dagang`, bayar Bulan 2 -> tidak terhitung 2x di P&L.
    - `S4` (Piutang termin): Akrual Bulan 1, pelunasan kas Bulan 2.
    - `S5` (Opex bulanan): Tidak bocor ke HPP proyek.
    - `S6` (Dividen proyek & bisnis): 0 dampak ke P&L, Neraca tetap seimbang.
    - `S7` (Void/reversal lintas bulan): Di Bulan 2 tanpa jurnal Bulan 1 tetap akurat (bebas bug `journalRefMap`).
    - `S8` (Periode terkunci & imutabilitas): Transaksi susulan ditolak `periode_terkunci`; `UPDATE`/`DELETE` jurnal ditolak `jurnal_tidak_boleh_diubah` (`55000`).
    - `S9` (Kalimat bebas AI): `"beli semen proyek alfa 1,5jt kemarin"` pada `00:30 WIB` (`2026-03-31T17:30:00Z`) -> `1.500.000` tanggal WIB `2026-03-31`, jurnal seimbang.
    - `S10` (**5.200 entri / 10.400 baris** `@ Rp 50.000` = `Rp 260.000.000` melintasi 6 halaman `.range()`, **0 baris hilang**; WIB `23:30` & `00:30` batas bulan; seluruh invarian gagal `(a)-(f)` memicu banner merah; uji struktural SQL [`20261206100000_k1_ledger_truth_and_aggregation.sql`](file:///Users/user/Documents/GitHub/monefyi/my-supabase-project/supabase/migrations/20261206100000_k1_ledger_truth_and_aggregation.sql) & rollback [`20261206100000_k1_ledger_truth_and_aggregation.sql`](file:///Users/user/Documents/GitHub/monefyi/my-supabase-project/supabase/rollbacks/20261206100000_k1_ledger_truth_and_aggregation.sql)).
- **Suite 2 (`k0NegativeRepro.test.ts` + `ledgerInvariants.test.ts` + `f0AccountingCorrectness.test.ts`):** **3 file lulus (18/18 tes PASS)**.

---

## Penilaian Rubrik Setelah Fase K1

| Kriteria Rubrik | Bobot | Nilai K0 | Nilai K1 | Perubahan & Catatan |
|---|---:|---:|---:|---|
| 1. Kebenaran akuntansi & klasifikasi | 25 | 13 | 24 | Single source of truth kategori, 0 heuristik `'laba'`/`kas`, Q-05 `'progress_pct'` RAP. |
| 2. Integritas data & rekonsiliasi | 20 | 9 | 18 | 6 invarian otomatis + banner merah + 0 baris hilang. |
| 3. Laporan bulanan lengkap & tutup bulan | 20 | 10 | 10 | Dikerjakan di Fase K2. |
| 4. Kecerdasan & otomatisasi pencatatan | 15 | 8 | 9 | K1 paritas S9 engine; orphan detector & UI rekonsiliasi bank di K3. |
| 5. Waktu / pembulatan / skala data | 10 | 3 | 10 | WIB helper tunggal (`23:30`/`00:30`), integer rupiah, & uji 5.200 entri lulus penuh. |
| 6. UX keterbacaan (minus dijelaskan) | 5 | 2 | 4 | Dual Laba Akuntansi vs Posisi Kas + penjelasan; mobile `<640px` penuh di K2/K3. |
| 7. Dokumentasi & audit trail | 5 | 4 | 4 | `K1-report.md`, SQL + rollback lokal, `D-K1-01` & `Q-05` terdokumentasi. |
| **TOTAL NILAI K1** | **100** | **49** | **79** | **Naik +30 poin — lanjut ke Fase K2 (Tutup Bulan Atomik & Laporan Bulanan).** |

