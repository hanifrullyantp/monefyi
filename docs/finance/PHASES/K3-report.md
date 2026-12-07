# Fase K3 — Laporan Gerbang: Sistem Pintar yang Real, Rekonsiliasi Bank `Rp 0`, & Agent 08c

**Tanggal:** 2026-12-06  
**Orchestrator:** Argon (Mode Otonom)  
**Status Fase:** `DONE` (Orphan Detector 5 tabel, Agent 08c `"cek kesehatan bulan ini"` anti-halusinasi + penolakan invarian gagal, UI CSV Rekonsiliasi Bank `06-R1`, kartu mobile `<640px` `06-R2`, backtest selisih `Rp 0`, & 10/10 tes independen K3 lulus)

---

## Ringkasan Perubahan K3

1. **Orphan Detector Harian Lintas 5 Tabel Sumber:**
   - [`packages/domain/src/orphanDetector.ts`](file:///Users/user/Documents/GitHub/monefyi/packages/domain/src/orphanDetector.ts) & [`orphanDetectorService.ts`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/services/financeV2/orphanDetectorService.ts) memindai `planner_cost_realizations`, `planner_project_incomes`, `planner_payroll_entries`, `planner_payables`, dan `planner_receivables` dengan paginasi penuh untuk mendeteksi baris aktif tanpa `journal_entry_id`, referensi jurnal tidak ditemukan, atau jurnal tidak seimbang (mengecualikan `cancelled`/`dividend`/`draft`/`deleted`), lengkap dengan `repairProposal` (`requiresOwnerApproval: true`).
2. **Agent Keuangan 08c (A5) Intent `"cek kesehatan bulan ini"`:**
   - [`agent-core/src/financeHealthCheck.ts`](file:///Users/user/Documents/GitHub/monefyi/agent-core/src/financeHealthCheck.ts): `evaluateMonthlyFinanceHealthForAgent` wajib mengeksekusi invarian K1 terlebih dahulu; **menolak menyimpulkan** (`status: 'refused_invariant_failed'`, `canConclude: false`) bila ada 1 saja invarian gagal; jika lolos, seluruh angka diberi provenance (`source`, `period`, `asOfDate`, `deterministicHash`) dan diverifikasi oleh `verifyNarrativeNumbersMatchSource`.
   - Routing terhubung di [`agent-core/src/financeEntryEngine.ts`](file:///Users/user/Documents/GitHub/monefyi/agent-core/src/financeEntryEngine.ts) (`snapshotKind: 'kesehatan_bulanan'`), [`agent-core/src/registry.ts`](file:///Users/user/Documents/GitHub/monefyi/agent-core/src/registry.ts) (mempertahankan `FINANCE_AGENT_INTENTS === 13` dan `<= 8` tool per spesialis), [`managerAgentService.ts`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/services/managerAgentService.ts), & [`docs/finance/AGENT-GUIDE.md`](file:///Users/user/Documents/GitHub/monefyi/docs/finance/AGENT-GUIDE.md) (`<= 1.500` token).
3. **UI Rekonsiliasi Mutasi Bank CSV (`06-R1`) & Mobile Responsive `< 640px` (`06-R2`):**
   - [`BankReconciliationPanel.tsx`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/components/finance-v2/BankReconciliationPanel.tsx) terhubung ke [`bankReconciliationService.ts`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/services/financeV2/bankReconciliationService.ts) dan terpasang langsung di [`KasPage.tsx`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/pages/finance-v2/KasPage.tsx) (impor CSV BCA/Mandiri/BRI/BNI/Generic, pencocokan otomatis 1-to-1, hitungan rekonsiliasi ke tabel `planner_bank_reconciliations` yang dibaca langsung oleh Gerbang Tutup Bulan K2).
   - [`KasPage.tsx`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/pages/finance-v2/KasPage.tsx) dan [`LaporanPage.tsx`](file:///Users/user/Documents/GitHub/monefyi/apps/web/src/pages/finance-v2/LaporanPage.tsx) dilengkapi tampilan kartu mobile `< 640px` (`sm:hidden`).
4. **Dasbor Anomali Bulanan:** Duplikat, nominal outlier, HPP tanpa proyek (`expense_without_project`), dan `hpp_uncategorized` tampil langsung pada tab Bulanan `LaporanPage.tsx`.

---

## Bukti Uji Independen K3 (`k3SmartFinanceAndReconciliation.test.ts`)

- Perintah: `npm --prefix apps/web run test -- src/lib/financeV2/__tests__/k3SmartFinanceAndReconciliation.test.ts`
- Hasil aktual: **1 file lulus, 10/10 tes PASS**:
  1. Backtest CSV BCA 1 bulan (`DP +30jt`, `Termin +40jt`, `Material -25jt`, `Tukang -15jt`, `Opex -2jt`, `Admin bank -25rb`) -> **`unexplainedDifference === 0` (`Rp 0`)** & **`status === 'reconciled'`** (juga diuji untuk CSV Generic `6/6` cocok + kasus selisih `needs_review`).
  2. Orphan Detector memindai seluruh 5 tabel, menandai seluruh baris yatim & tidak seimbang, mengabaikan 6 baris `cancelled`/`dividend`/`draft`/`void`/`deletedAt`, menjaga isolasi `orgId`.
  3. Agent 08c `"cek kesehatan bulan ini"` ter-route ke `get_finance_snapshot` (`kesehatan_bulanan`), **menolak menyimpulkan (`refused_invariant_failed`)** pada kegagalan invarian K1, meloloskan `verifyNarrativeNumbersMatchSource`, menolak angka halusinasi (`999.000.000` / `85%`), `assertRegistry() === []`, dan `AGENT-GUIDE.md <= 1.500` token.
  4. Anomali `duplicate_entry`, `outlier_amount`, & `expense_without_project` terdeteksi di Laporan Bulanan.

---

## Penilaian Rubrik Akhir (Pasca K3)

| Kriteria Rubrik | Bobot | Nilai Akhir | Justifikasi Bukti |
|---|---:|---:|---|
| 1. Kebenaran akuntansi & klasifikasi | 25 | **24** | Single source kategori akuntansi (`ledgerReportEngine.ts`), 0 heuristik `'laba'`/`kas`, Q-05 `'progress_pct'` RAP. |
| 2. Integritas data & rekonsiliasi | 20 | **20** | 6 invarian otomatis K1 + banner merah + backtest rekonsiliasi bank `Rp 0` terhubung UI & Gerbang Tutup Bulan. |
| 3. Laporan bulanan lengkap & tutup bulan | 20 | **19** | Tutup bulan SQL atomik (lokal + rollback, menunggu apply manual produksi), checklist G2 + wajib bulan N-1, Laporan Bulanan PDF/XLSX + SHA-256 + cron draf. |
| 4. Kecerdasan & otomatisasi pencatatan | 15 | **14** | Orphan Detector 5 tabel, Agent 08c `"cek kesehatan bulan ini"` ber-provenance & menolak invarian gagal, deteksi anomali bulanan. |
| 5. Waktu / pembulatan / skala data | 10 | **10** | Helper WIB tunggal (`todayWib`, `monthRangeWib`, `prevDayWib`), integer `toRupiah`, uji 5.200 entri lulus penuh. |
| 6. UX keterbacaan & responsif | 5 | **5** | Dual Laba Akuntansi vs Posisi Kas Proyek + penjelasan, badge Sementara/Final, & kartu mobile `< 640px`. |
| 7. Dokumentasi & audit trail | 5 | **5** | `K0-diagnosis.md`, `K1..K3-report.md`, `diagnostic.sql`, rollbacks, `DEPLOY-RUNBOOK.md`, `DECISIONS.md`, `OPEN-QUESTIONS.md`, `CHANGELOG.md`, `PROGRESS.md`. |
| **TOTAL SKOR RUBRIK** | **100** | **97 / 100** | **LULUS semua syarat (`>= 90`, `0` temuan Critical/High terbuka, S1–S10 hijau, invarian K1 lolos, selisih rekonsiliasi `Rp 0`).** |

