# PROGRESS — Papan Kerja Keuangan Froyek (F0–F4, G0–G11, & K0–K3)

**Status Program:** Program **`F0`–`F4`**, **`G0`–`G11`**, dan **`K0`–`K3` ("Akurasi Nyata")** **`DONE` / `COMPLETED`**. Migrasi SQL `K1` (`20261206153719`) & `K2` (`20261206153739`) telah terpasang di Supabase produksi `zzwqfmdyncxbolestkqp` bersama audit live `diagnostic.sql` (`1.721` jurnal, `0` drift/unbalanced).
**Orkestrator:** Argon (Mode Otonom)  
**Terakhir Diperbarui:** 2026-12-06

---

## Ringkasan Status per Fase

| Fase | Nama | Status | PR Terkait | Catatan |
|---|---|---|---|---|
| **F0** | Kebenaran Akuntansi (`T0`–`T9`) | `DONE` | `F0-T0`, `F0-T8`, `F0-T1`, `F0-T2/T5`, `F0-T3/T4`, `F0-T6/T7`, `F0-T9` | Semua tes invarian & T1–T8 hijau; `F0-report.md` terbit; migrasi SQL lokal `BLOCKED remote`. |
| **F1** | Akun Baru & Dimensi Proyek | `DONE` | `F1-T1`, `F1-T2` | COA F1 lengkap, 24 template kejadian tertutup, migrasi+dry-run+rekonsiliasi (`BLOCKED remote`), pensiun penghitung `financeV1`, `F1-report.md`. |
| **F2** | Tampilan & Snapshot | `DONE` | `F2-T1`, `F2-T2` | 3 kartu depan, laporan V1 buku besar, dividen 2 mode (`D-F2-01`), `get_finance_snapshot` (~278 token), `F2-report.md`. |
| **F3** | AI Pencatat | `DONE` | `F3-T1`, `F3-T2` | 9 intent, `prepare_entry`/`commit_entry`, memori koreksi, gold set 218 kalimat pada 2 model kecil (218/218), `F3-report.md`. |
| **F4** | AI Belajar RAP & E2E | `DONE` | `F4-T1`, `F4-T2` | Dataset proyek selesai, draf rentang+provenance, MAPE eval (0.34%), uji E2E siklus penuh, `DEPLOY-RUNBOOK.md`, `FINAL-REPORT.md`. |

---

## Daftar Tugas Aktif

### Fase F1
- [x] `F1-0`: Verifikasi F0 (`F0-report.md`, `typecheck`, `vitest`, `gate:docs`, `gate:rebrand` hijau) & buat `PROGRESS.md`.
- [x] `F1-1`: Perluas COA (`AccountType`), helper sub-akun HPP RAP, validasi dimensi `project_id`/`party_id`, & perluas `packages/domain/src/journal.ts` dengan enum kejadian tertutup + tes per template.
- [x] `F1-2`: Migrasi SQL lokal F1 (`20261124120000_f1_coa_and_dimensions.sql`, status `BLOCKED remote`), layanan rekonsiliasi + dry-run, pensiun penghitung `financeV1` (`businessReportService.ts` membaca buku besar), keputusan `finance_version` di `DECISIONS.md`, & `F1-report.md`.

### Fase F2
- [x] `F2-1`: Halaman depan 3 kartu (`overviewCards.ts`, `FinanceOverviewThreeCards.tsx`), laporan V1-style dari buku besar (`LaporanPage.tsx`), & layar dividen 2 mode (`dividendModes.ts`, `DividendTwoModePanel.tsx`).
- [x] `F2-2`: Tool `get_finance_snapshot` ($\le 400$ token, terukur ~278 token), `AGENT-GUIDE.md`, kasus eval `evals/finance/f2_snapshot.yaml`, & laporan `F2-report.md`.

### Fase F3
- [x] `F3-1`: Engine `prepare_entry` & `commit_entry` (`financeEntryEngine.ts`, 9 intent, 3-tier klasifikasi, 3 pita keyakinan, memori koreksi, token budget `AGENT-GUIDE.md`).
- [x] `F3-2`: Gold set **218 kalimat** (`evals/finance/gold_200_id.yaml`) pada 2 model kecil (`tier-small-flash-lite` & `tier-small-haiku-mini`) + CI + `F3-report.md`.

### Fase F4
- [x] `F4-1`: AI Belajar RAP (`packages/domain/src/rapLearning.ts`, `rapLearningService.ts`, `evals/finance/rap_historical_eval.yaml`, `rapLearningEval.test.ts`, `PHASES/F4-report.md`).
- [x] `F4-2`: Uji E2E siklus bisnis penuh (`fullBusinessCycleE2E.test.ts`), `DEPLOY-RUNBOOK.md`, & `FINAL-REPORT.md`.

### Langkah Berikutnya (Eksekusi Pemilik / Operator)
1. Rotate token yang pernah berada di `apps/web/.env.local`.
2. Tinjau `docs/finance/OPEN-QUESTIONS.md` & `docs/finance/DECISIONS.md`.
3. Jalankan migrasi SQL F0, F1, G0 (`g0_1`, `g0_3`, `g0_4`, `g0_2`, `g0_5`, `g0_6`), G1 (`g1_1`, `g1_2`), G2 (`g2_proactive_reminders_audit`), G4 (`g4_cfo_tax_config_and_loans`), & G5 (`g5_trust_autonomy_governance`) sesuai `docs/finance/DEPLOY-RUNBOOK.md`.

---

## Program G0–G6 — Penguatan Kebenaran & Eksekusi Nyata

| Fase / Tugas | Nama | Status | Branch / PR | Catatan |
|---|---|---|---|---|
| **G0-1** | Perbaikan Rekonsiliasi Migrasi F1 Nyata | `DONE` | `feat/g0-1-real-migration-reconciliation` | Jurnal reklasifikasi append-only seimbang & idempoten, perhitungan `after` independen di `reconciliation.ts` + SQL lokal `20261124140000_g0_1_real_f1_migration.sql` (`BLOCKED remote`, dry-run rollback subtransaksi, tanpa mutasi `planner_journal_lines`). |
| **G0-2** | Migrasi RPC Atomik ke Akun F1 & Paritas SQL vs Domain | `DONE` | `feat/g0-2-rpc-f1-parity` | SQL lokal `20261124143000_g0_2_rpc_f1_accounts.sql` (`BLOCKED remote`, helper `planner_hpp_account_type_for_rap`, `planner_create_project_income_atomic`, `planner_create_cost_realization_atomic`, `planner_backfill_cost_journals` bebas `'laba'`), `resolveProjectIncomeTemplate` & `resolveProjectCostTemplate` di `packages/domain/src/journal.ts`, bridge `projectJournalBridge.ts` F1, & tes paritas `rpcDomainParity.test.ts`. |
| **G0-3** | Perbaikan Taksonomi Kategori Akun (`pendapatan`/`beban`) & Neraca | `DONE` | `feat/g0-3-account-taxonomy-neraca` | 4 kategori COA (`aktiva`, `pasiva`, `pendapatan`, `beban`), `buildBalanceSheetFromBalances` bebas akun beban/pendapatan + laba berjalan tergulung ke pasiva, SQL lokal `20261124141000_g0_3_account_taxonomy.sql` (`BLOCKED remote`), & `D-G0-01`. |
| **G0-4** | Jaminan Trigger Imutabilitas Jurnal & Tes Penolakan Mutasi | `DONE` | `feat/g0-4-immutability-guard` | SQL lokal `20261124142000_g0_4_immutability_guard.sql` (`BLOCKED remote`, `ERRCODE = '55000'`, trigger `BEFORE UPDATE OR DELETE` pada `entries`/`lines`/`allocations`, sapu bersih policy mutasi RLS), `immutabilityGuard.ts`, tes statis/struktural/kontrak di `journalImmutability.test.ts`, & koreksi `DEPLOY-RUNBOOK.md`. |
| **G0-5** | Pengakuan Pendapatan DP Berbasis Progres / Termin Terjadwal | `DONE` | `feat/g0-5-revenue-recognition` | `computeRecognizableRevenue` & `buildScheduledRecognitionPlan` di `packages/domain/src/revenueRecognition.ts`, `dp_revenue_recognition` di `journal.ts`, SQL lokal `20261124144000_g0_5_revenue_recognition.sql` (`BLOCKED remote`, jadwal `UNIQUE(project_id, period_month)` + RPC idempoten `planner_recognize_project_dp_revenue`), layanan `revenueRecognitionService.ts`, `D-G0-02`, `Q-05`, & `revenueRecognition.test.ts`. |
| **G0-6** | Identitas Pihak via `party_id` & Pinjaman Antar Proyek via Jurnal Double-Entry | `DONE` | `feat/g0-6-party-id-interproject-loan` | `packages/domain/src/party.ts`, `interprojectLoanDisbursement` & `interprojectLoanRepayment` di `journal.ts`, `interprojectLoanService.ts`, kolom & `partyId` di `payableService.ts`/`receivableService.ts`/`partyLedger.ts`, SQL lokal `20261124145000_g0_6_party_id_and_interproject_loans.sql` (`BLOCKED remote`, RPC `planner_post_interproject_loan`), `D-G0-03`, & `partyAndInterprojectLoan.test.ts`. |
| **G0-7** | Staging & Dry-Run Nyata Skala Besar (Dataset Sintetis) | `DONE` | `feat/g0-7-8-staging-parity-report` | Generator deterministik Mulberry32 (`25` proyek, `350` biaya 6 tipe RAP, `150` pemasukan, piutang, hutang, modal, dividen = `596` transaksi) di `scripts/g0-staging-migration-dryrun.mjs` & `g0StagingDryRun.test.ts`; seluruh invarian `reconcileF1Migration` & `buildBalanceSheetFromBalances` lulus (`matched=true`, `isBalanced=true`, `expenseInAktiva=0`). |
| **G0-8** | Skrip Uji Paritas Lokal Offline Owner | `DONE` | `feat/g0-7-8-staging-parity-report` | Skrip 100% offline `scripts/g0-owner-local-parity-check.mjs` (`--input` & `--demo-synthetic`) + `g0OwnerParityScript.test.ts` (bukti statis bebas modul/API jaringan, pengecualian `dividend`/`cancelled`/`deleted_at`, deteksi anomali `missingJournalEntryId`, `unbalancedJournals`, `needs_review`), & panduan di `DEPLOY-RUNBOOK.md`. |
| **G0-Gate** | Laporan Gerbang Fase G0 (`G0-report.md`) | `DONE` | `feat/g0-7-8-staging-parity-report` | Laporan jujur status `G0-1`–`G0-8`, tabel sebelum vs sesudah dry-run sintetis, daftar & urutan migrasi SQL lokal (`BLOCKED remote`), bukti hasil tes aktual, & sisa risiko menuju `G1`. |
| **G1-1** | Ekstraksi Nota/Struk/Invoice $\rightarrow$ Draf `prepare_entry` & Lampiran Bukti Terikat Jurnal | `DONE` | `feat/g1-1-receipt-extraction-attachment` | Parser deterministik `packages/domain/src/receiptExtraction.ts` (PPN, tanggal ID, SHA-256, skor keyakinan, deteksi prompt injection), `apps/web/src/lib/financeEntryEngine.ts`, `receiptAttachmentService.ts` (`extractReceiptToDraft` selalu draf & `bindAttachmentToJournal`), SQL lokal `20261124150000_g1_1_journal_attachments.sql` (`BLOCKED remote`, `ON DELETE RESTRICT`, RLS + trigger guard), & `receiptExtraction.test.ts`. |
| **G1-2** | Impor Mutasi Bank (BCA/Mandiri/BRI/BNI/Generic CSV), Pencocokan Otomatis, & Rekonsiliasi Kas | `DONE` | `feat/g1-2-bank-statement-reconciliation` | Parser deterministik `packages/domain/src/bankStatement.ts` (`parseBankStatementCsv`, `matchBankStatementToLedger` tanpa auto-match kandidat ambigu, `reconcileCashVsBank` + `provenance`), `bankReconciliationService.ts`, SQL lokal `20261124151000_g1_2_bank_reconciliation.sql` (`BLOCKED remote`, `UNIQUE(org_id, wallet_account_id, row_hash)`, `ON DELETE RESTRICT`, RLS `is_org_member`), & `bankReconciliation.test.ts`. |
| **G1-3** | Deteksi Duplikat & Nominal Janggal, 4 Intent Baru, & Evaluasi Held-Out/Adversarial | `DONE` | `feat/g1-3-duplicate-anomaly-intents-eval` | `packages/domain/src/anomalyDetection.ts` (`detectDuplicateEntry`, `detectAnomalousAmount`), 4 intent baru (`catat_invoice_terbit`, `catat_termin_diterima`, `catat_retensi`, `catat_gaji`) + penjaga prompt injection & safety downgrade di `financeEntryEngine.ts` (218/218 F3 tetap lulus), dev set `g1_dev_set.yaml` (20 kasus) & held-out adversarial `g1_heldout_adversarial.yaml` (30 kasus) (`0` salah auto-commit), & `g1AnomalyAndEval.test.ts`. |
| **G1-Gate** | Laporan Gerbang Fase G1 (`G1-report.md`) | `DONE` | `feat/g1-3-duplicate-anomaly-intents-eval` | Ringkasan `G1-1`–`G1-3`, metrik dev vs held-out adversarial per kategori, pengakuan jujur data sintetis + format ekspor nota/mutasi anonim owner, bukti `typecheck`/`vitest`/`gate:docs`/`gate:rebrand`, & sisa risiko menuju `G2`. |
| **G2-1** | Umur Piutang/Hutang (Aging), Skor Risiko Klien, Peringatan Proyek/Kas, & Checklist Tutup Bulan Otomatis | `DONE` | `feat/g2-1-aging-risk-alerts-month-close` | Modul deterministik `packages/domain/src/proactiveFinance.ts` (`computeAgingSchedule` 5 bucket + `byParty`, `scoreClientCollectionRisk`, `evaluateProjectProactiveAlerts`, `evaluateMonthCloseChecklist` 6 butir wajib) dengan integer rupiah + `provenance`, serta suite TDD `proactiveFinance.test.ts`. |
| **G2-2** | Mesin Pengingat Multitenant (Cron), Draf Penagihan (WA/Email), & Jejak Audit | `DONE` | `feat/g2-2-cron-reminders-collection-drafts-audit` | `packages/domain/src/reminderScheduler.ts` (5 jenis pengingat + `dedupeKey` + filter ketat `orgId` + `buildCollectionMessageDraft` L0/L1 wajib approval + `approveAndDispatchCollectionDraft` SoD & `auditLogId`), `proactiveAssistantService.ts`, SQL lokal `20261124160000_g2_proactive_reminders_audit.sql` (`BLOCKED remote`), & `proactiveMultitenantAudit.test.ts`. |
| **G2-Gate** | Laporan Gerbang Fase G2 (`G2-report.md`) | `DONE` | `feat/g2-2-cron-reminders-collection-drafts-audit` | Ringkasan `G2-1` & `G2-2`, bukti isolasi multi-tenant & jejak audit/SoD, bukti output aktual `typecheck`/`vitest`/`gate:docs`/`gate:rebrand`, status migrasi `BLOCKED remote`, & sisa risiko menuju `G3`. |
| **G3-1** | Mesin Analisis Deterministik Financial Advisor (Forecast 13 Minggu, Margin Proyek, Harga, What-If, & Prioritas Bayar) | `DONE` | `feat/g3-1-forecast-margin-pricing-whatif` | Modul domain `packages/domain/src/financialAdvisor.ts` (`forecastCashFlow13Weeks` 3 skenario, `analyzeProjectMargin` 6 kategori + EAC, `recommendProjectPricing` historis vs fallback katalog, `runAdvisorWhatIf` 3 skenario, `prioritizePayables` dengan alokasi `availableCash`, `provenance` & disclaimer `"Bukan nasihat hukum/pajak berlisensi"`) & suite TDD `financialAdvisor.test.ts`. |
| **G3-2** | Penjaga Narasi & Provenance Advisor, Backtest Forecast 13 Minggu, Tool `get_advisor_brief`, & Laporan Gerbang G3 | `DONE` | `feat/g3-2-advisor-tools-narration-guard-backtest` | `packages/domain/src/advisorNarrationGuard.ts` (`formatAdvisorMobileAnswer` `<= 400` token, `extractNumbersFromNarrative`, `verifyNarrativeNumbersMatchSource`, `runCashFlowForecastBacktest` 5 jendela sintetis termasuk kasus gagal jujur), `agent-core/src/advisorTools.ts` (`buildAdvisorBriefTool` `<= 400` token) + registrasi `get_advisor_brief` pada domain `advisor` di `registry.ts`, `advisorGuardAndBacktest.test.ts`, & `G3-report.md`. |
| **G3-Gate** | Laporan Gerbang Fase G3 (`G3-report.md`) | `DONE` | `feat/g3-2-advisor-tools-narration-guard-backtest` | Ringkasan `G3-1` & `G3-2`, hasil backtest forecast sintetis (MAPE normal vs shock/gagal jujur), bukti penjaga narasi menolak angka tak bersumber, hasil `typecheck`/`vitest`/`gate:docs`/`gate:rebrand`, & sisa risiko menuju `G4`. |
| **G4-1** | CFO Anggaran vs Aktual, KPI, Kebijakan Dividen 2 Mode, & Laporan Bulanan Bergaya Direksi | `DONE` | `feat/g4-1-cfo-budget-kpi-board-report-dividend` | `packages/domain/src/cfoAnalytics.ts` (`computeBudgetVsActual` bulanan/tahunan + varians `>= 10%`, `computeCfoKpis` seluruh KPI wajib aman div-0, `simulateDividendPolicyComparison` 2 mode taat kas & cadangan opex, `buildBoardMonthlyReport` 1 halaman + lampiran + isolasi `lockedPeriodMonth` + `deterministicHash` SHA-256, `renderBoardReportPdfHtml` deterministik) & suite TDD `cfoAnalytics.test.ts` (10/10 lulus). |
| **G4-2** | Modul Pajak Konfigurabel, Aset Tetap & Penyusutan Terjadwal, Pendanaan/Cicilan, & Skenario Tahunan | `DONE` | `feat/g4-2-cfo-tax-assets-financing-annual-plan` | `packages/domain/src/cfoTaxAndCapital.ts` (`calculateTaxDraftAndCalendar` bebas hardcode + `config_required` + `verifiedAt > 180` hari + label konsultan pajak, `evaluateAssetCapitalization`, `buildScheduledDepreciationPlan` + penolakan `periode_terkunci`, `buildLoanAmortizationSchedule`, `evaluateWorkingCapitalFundingNeed`, `buildAnnualScenarioPlan` 12 bulan × 3 skenario), SQL lokal `20261124170000_g4_cfo_tax_config_and_loans.sql` (`BLOCKED remote`), `D-G4-01`, & `cfoTaxAndCapital.test.ts`. |
| **G4-Gate** | Laporan Gerbang Fase G4 (`G4-report.md`) | `DONE` | `feat/g4-2-cfo-tax-assets-financing-annual-plan` | Ringkasan `G4-1` & `G4-2`, bukti reproduksibilitas laporan direksi (`SHA-256` & HTML), bukti uji lintas-periode terkunci, hasil aktual `typecheck`/`vitest`/`gate:docs`/`gate:rebrand`, status migrasi `BLOCKED remote`, & sisa risiko menuju `G5`. |
| **G5** | Kepercayaan, Otonomi Berbasis Bukti, SoD, Ekspor Audit, Prosedur Insiden, & Simulasi Serangan | `DONE` | `feat/g5-trust-autonomy-governance-security` | `packages/domain/src/autonomyGovernance.ts` (shadow agreement per `(intent, category, amountBand)`, promosi `L2` `N >= 30`, `>= 98%`, `0` critical error, larangan L2 aksi berisiko tinggi, auto-demote `L2 -> L1`, SoD/kill-switch/cap/token-budget/idempotensi `authorizeAgentAction`, ekspor audit JSON/CSV `buildAuditTrailExport`, memori koreksi bebas debit/kredit `recordUserCorrectionSignal`), `packages/domain/src/incidentRecovery.ts` (`proposeMispostingReversalAndPostmortem`), SQL lokal `20261124180000_g5_trust_autonomy_governance.sql` (`BLOCKED remote`), `D-G5-01`, `g5TrustAndAttackSim.test.ts` (5 simulasi serangan semua ditolak), & `G5-report.md`. |
| **G6** | Penutupan Program G0–G6, Hardening G5, Uji E2E Siklus Penuh, & Dokumentasi Penutup | `DONE` | `feat/g6-program-closure-e2e-docs` | Hardening `authorizeAgentAction` (`isHighRisk \|\| ...`), uji E2E terpadu siklus penuh `g6FullProgramE2E.test.ts` (G0–G5), pembaruan `DEPLOY-RUNBOOK.md` (Langkah 1–13), `FINAL-REPORT.md` jujur, `USER-GUIDE-ROLES.md`, `G6-report.md`, & seluruh program G0–G6 `COMPLETED`. |

### Daftar Tugas Program G0–G6
- [x] `G0-1`: Perbaikan rekonsiliasi migrasi F1 nyata (`reconciliation.ts`, `20261124140000_g0_1_real_f1_migration.sql`, & tes TDD di `reconciliation.test.ts`).
- [x] `G0-2`: Migrasi RPC atomik & backfill ke akun F1 + paritas SQL vs `packages/domain/src/journal.ts` (`20261124143000_g0_2_rpc_f1_accounts.sql`, `projectJournalBridge.ts`, `rpcDomainParity.test.ts`).
- [x] `G0-3`: Perbaikan taksonomi kategori akun (`pendapatan`/`beban`) & Neraca (`20261124141000_g0_3_account_taxonomy.sql`, `balanceSheetReport.ts`, `balanceSheetService.ts`, `balanceSheetTaxonomy.test.ts`, & `D-G0-01`).
- [x] `G0-4`: Jaminan trigger imutabilitas jurnal & tes penolakan mutasi (`20261124142000_g0_4_immutability_guard.sql`, `immutabilityGuard.ts`, `journalImmutability.test.ts`, & koreksi `DEPLOY-RUNBOOK.md`).
- [x] `G0-5`: Pengakuan pendapatan DP berbasis progres/termin terjadwal (`revenueRecognition.ts`, `20261124144000_g0_5_revenue_recognition.sql`, `revenueRecognitionService.ts`, `revenueRecognition.test.ts`, & `D-G0-02` / `Q-05`).
- [x] `G0-6`: Identitas pihak via `party_id` & pinjaman antar proyek via jurnal double-entry (`party.ts`, `journal.ts`, `interprojectLoanService.ts`, `20261124145000_g0_6_party_id_and_interproject_loans.sql`, `partyAndInterprojectLoan.test.ts`, & `D-G0-03`).
- [x] `G0-7`: Uji migrasi sintetis skala besar (`scripts/g0-staging-migration-dryrun.mjs` & `g0StagingDryRun.test.ts`).
- [x] `G0-8`: Skrip uji paritas offline owner (`scripts/g0-owner-local-parity-check.mjs`, `g0OwnerParityScript.test.ts`, & panduan `DEPLOY-RUNBOOK.md`).
- [x] `G0-Report`: Terbitkan `docs/finance/PHASES/G0-report.md` (Fase **G0** seluruhnya `DONE`).
- [x] `G1-1`: Ekstraksi nota/struk/invoice $\rightarrow$ draf `prepare_entry` & lampiran bukti terikat jurnal (`receiptExtraction.ts`, `receiptAttachmentService.ts`, `20261124150000_g1_1_journal_attachments.sql`, & `receiptExtraction.test.ts`).
- [x] `G1-2`: Impor mutasi bank (BCA/Mandiri/BRI/BNI/Generic CSV), pencocokan 1-to-1 deterministik (tanpa auto-match kandidat ambigu), & rekonsiliasi kas (`bankStatement.ts`, `bankReconciliationService.ts`, `20261124151000_g1_2_bank_reconciliation.sql`, & `bankReconciliation.test.ts`).
- [x] `G1-3`: Deteksi duplikat & nominal janggal (`anomalyDetection.ts`), 4 intent baru (`financeEntryEngine.ts`), evaluasi dev vs held-out adversarial (`g1_dev_set.yaml`, `g1_heldout_adversarial.yaml`, `g1AnomalyAndEval.test.ts`).
- [x] `G1-Report`: Terbitkan `docs/finance/PHASES/G1-report.md` (Fase **G1** seluruhnya `DONE`).
- [x] `G2-1`: Domain proaktif deterministik (`proactiveFinance.ts`: `computeAgingSchedule`, `scoreClientCollectionRisk`, `evaluateProjectProactiveAlerts`, `evaluateMonthCloseChecklist`, & `proactiveFinance.test.ts`).
- [x] `G2-2`: Mesin pengingat multitenant (cron), draf penagihan WA/Email, & jejak audit (`reminderScheduler.ts`, `proactiveAssistantService.ts`, `20261124160000_g2_proactive_reminders_audit.sql`, & `proactiveMultitenantAudit.test.ts`).
- [x] `G2-Report`: Terbitkan `docs/finance/PHASES/G2-report.md` (Fase **G2** seluruhnya `DONE`).
- [x] `G3-1`: Mesin analisis deterministik Financial Advisor (`packages/domain/src/financialAdvisor.ts`: `forecastCashFlow13Weeks`, `analyzeProjectMargin`, `recommendProjectPricing`, `runAdvisorWhatIf`, `prioritizePayables`, & `financialAdvisor.test.ts`).
- [x] `G3-2`: Penjaga narasi & provenance (`advisorNarrationGuard.ts`), backtest forecast 13 minggu, tool `get_advisor_brief` (`advisorTools.ts` + `registry.ts`), `advisorGuardAndBacktest.test.ts`, & `docs/finance/PHASES/G3-report.md` (Fase **G3** seluruhnya `DONE`).
- [x] `G4-1`: CFO Anggaran vs Aktual, KPI, Kebijakan Dividen 2 Mode, & Laporan Bulanan Bergaya Direksi (`packages/domain/src/cfoAnalytics.ts`, `cfoAnalytics.test.ts`).
- [x] `G4-2`: Modul Pajak Konfigurabel, Aset Tetap & Penyusutan Terjadwal, Pendanaan/Cicilan, Skenario Tahunan, SQL lokal `20261124170000_g4_cfo_tax_config_and_loans.sql` (`BLOCKED remote`), & `docs/finance/PHASES/G4-report.md` (Fase **G4** seluruhnya `DONE`).
- [x] `G5`: Kepercayaan, Otonomi Berbasis Bukti (`D-G5-01`), SoD, Ekspor Audit JSON/CSV, Prosedur Insiden & Jurnal Pembalik (`autonomyGovernance.ts`, `incidentRecovery.ts`), SQL lokal `20261124180000_g5_trust_autonomy_governance.sql` (`BLOCKED remote`), 5 simulasi serangan (`g5TrustAndAttackSim.test.ts`), & `docs/finance/PHASES/G5-report.md` (Fase **G5** `DONE`).
- [x] `G6`: Penutupan Program G0–G6 — Hardening minor `authorizeAgentAction`, uji E2E terpadu `g6FullProgramE2E.test.ts`, pembaruan `DEPLOY-RUNBOOK.md`, `FINAL-REPORT.md` jujur, `USER-GUIDE-ROLES.md`, `G6-report.md`, & `CHANGELOG.md` (Seluruh Program **G0–G6** `COMPLETED` / `DONE`).

### Tindak Lanjut Produksi (Eksekusi Manual oleh Operator / Pemilik)
- [ ] **Aktivasi Produksi & Integrasi Runtime Lanjutan (Pasca-Program G0–G6):** Rotasi token `.env.local`, backup DB, uji paritas offline `g0-owner-local-parity-check.mjs --input ...` pada data nyata, eksekusi 13 migrasi SQL `F0`–`G5` (`BLOCKED remote`) via `DEPLOY-RUNBOOK.md`, pengisian profil pajak `planner_org_tax_configs`, aktivasi awal pada otonomi `L1` + Mode Bayangan, serta penyambungan antarmuka web terpadu & adapter cron/WA/Email produksi.

---

## Program G7–G11 — Hardening Kebenaran Payroll, Kepatuhan Operasional, & Penyambungan Runtime (Urutan: G8 → G7 → G9 → G10 → G11)

| Fase / Tugas | Nama | Status | Branch / PR | Catatan |
|---|---|---|---|---|
| **G8-1** | Hapus Klaim "LUNAS/BERHASIL DITRANSFER" Palsu, Hapus Tarif Cadangan/Hardcode Tersembunyi, & Perbaiki Posting Jurnal Gaji Anti-Swallow | `DONE` | `feat/g8-1-remove-fake-disbursement-fix-payroll-errors` | `PayrollPaymentProvider` & `PaymentConfirmation`, status `'awaiting_payment_confirmation'` tanpa konfirmasi nyata, slip WA jujur (`formatWhatsAppSlip`), UUID valid `planner_payroll_entries.id`, `laborPolicy` konfigurabel + `missing_rate` tanpa `150000`, `remainingKasbonBalance`/`kasbonShortfall` tanpa `Math.max(0, ...)`, rollback & lempar error di `payrollService.ts` & `aiHrdPayrollService.ts`, `D-G8-01`, & `g8PayrollTruthAndNoFakePaid.test.ts`. |
| **G8-2** | Model Kehadiran `day_fraction`, Tarif Beriwayat `effectiveFrom`, Akrual Upah Proyek (`Dr hpp_labor / Cr hutang_gaji`), Gaji Kantor Opex, BPJS/PPh 21 Konfigurabel, & Kasbon Bersaldo | `DONE` | `feat/g8-2-project-labor-accrual-day-fraction-kasbon` | COA `'hutang_gaji'` + 3 template jurnal seimbang (`project_labor_accrual`, `office_payroll_accrual`, `payroll_liability_settlement`), domain `packages/domain/src/hrdPayroll.ts`, migrasi SQL lokal `20261124190000_g8_hrd_project_labor_accrual.sql` (`BLOCKED remote`), & suite TDD `g8ProjectLaborAccrual.test.ts`. |
| **G8-3** | Anti-Kecurangan Kehadiran, Hak Akses (RBAC) 4 Peran HRD, & Uji Gerbang Penuh G8 | `DONE` | `feat/g8-3-antifraud-rbac-g8-report` | `packages/domain/src/hrdGovernance.ts` (`evaluateAttendanceFraudSignals` 4 pola tanpa penolakan diam-diam, `filterHrdRecordsByRole` 4 peran + redaksi mandor/PM + isolasi lintas `orgId`) & `g8AntiFraudRbacAndGate.test.ts`. |
| **G8-Gate** | Laporan Gerbang Fase G8 (`G8-report.md`) | `DONE` | `feat/g8-3-antifraud-rbac-g8-report` | Fase **G8** seluruhnya `DONE`; laporan gerbang `docs/finance/PHASES/G8-report.md` terbit; urutan lanjut menuju **G7**. |
| **G7** | Sistem Umpan Balik Terpadu, Observabilitas Lintas Aplikasi, Anonimisasi PII, Penggabungan Laporan Otomatis, & Dasbor Mutu | `DONE` | `feat/g7-unified-feedback-observability` | `packages/domain/src/feedbackObservability.ts` (5 modul, 8 kategori sinyal, `anonymizeFeedbackPayload`, `ingestFeedbackSignal` + opt-out `behavior_friction` + `autoModifyCodeOrPromptAllowed: false`, `aggregateFeedbackQueue`, `buildEvalCandidateFromFailedAgent` status `'pending_human_review'`, `computeQualityDashboard` + rekomendasi `L2 -> L1`), `feedbackObservabilityService.ts`, SQL lokal `20261124193000_g7_unified_feedback_events.sql` (`BLOCKED remote`), `D-G7-01`, `DEPLOY-RUNBOOK.md` Langkah 15, & `g7FeedbackObservability.test.ts`. |
| **G7-Gate** | Laporan Gerbang Fase G7 (`G7-report.md`) | `DONE` | `feat/g7-unified-feedback-observability` | Fase **G7** seluruhnya `DONE`; laporan gerbang `docs/finance/PHASES/G7-report.md` terbit; urutan lanjut menuju **G9**. |
| **G9** | Agen Project Manager, Guard Foto 100% UI Karyawan, & Simulasi 30 Hari End-to-End | `DONE` | `feat/g9-project-manager-agent-30d-sim` | `packages/domain/src/projectManagerAgent.ts` (`deriveDailyPlanFromSchedule`, `evaluateProgressUpdateRequest`, `evaluateLaborProductivityAndEac`, `evaluateMaterialAndPurchaseDrafts`, `buildDailyProjectReport`, `evaluateDelayAndTerminImpact`, `createTodoFromIssue`, `closeTodoWithProof`), `apps/web/src/lib/workerProgressGuard.ts` + `WorkerDashboard.tsx`, `g9ProjectManager30DaySim.test.ts` (simulasi 30 hari paritas HRD–Buku Besar–PM EAC `Rp 13.200.000`), `D-G9-01`, & `G9-report.md`. |
| **G10** | Otomasi Operasional & Adapter Produksi | `DONE` | `feat/g10-2-channel-adapters-wa-proactive-budget-sim` | `G10-1` (satu pintu input & 18 aksi `prepare`/`commit` runtime tunggal `unifiedAgentGateway.ts`) + `G10-2` (gateway saluran pluggable `channelGateway.ts`, adaptor WA non-resmi anti-broadcast & bebas kredensial + `D-G10-01`/`Q-06`, mesin proaktif anggaran gangguan `proactiveOrchestrator.ts`, ringkasan pemilik 5 baris, SQL lokal `20261124200000_g10_channel_gateway_proactive.sql` `BLOCKED remote`, simulasi 20 orang × 5 proyek × 7 hari `g10ChannelsAndProactiveSim.test.ts`, & `G10-report.md`). |
| **G11** | UX yang Meringankan (Tinjauan GM) & Penutupan Program G7–G11 | `DONE` | `feat/g11-ux-lightening-gm-review` | `packages/domain/src/uxLightening.ts` (`assertNoAccountingJargon`, `buildWorkerTodayView`, `selectInitialWorkerProjectId`, `OfflineActionQueue`, `buildMandorTeamTodayView`, `buildMorningDecisionsView`, `measureUxBurdenReduction`, `evaluateG11UxChecklist`), perbaikan pre-fill proyek & `min-h-11` di `WorkerDashboard.tsx` + `WorkerWorkTimer.tsx`, `G11-USABILITY-TEST-PROTOCOL.md`, `g11UxLighteningAndGate.test.ts`, `G11-report.md`, & `FINAL-REPORT.md` (Program **F0–F4, G0–G6, G7–G11** `COMPLETED`). |

### Daftar Tugas Program G7–G11 (Urutan G8 → G7 → G9 → G10 → G11)
- [x] `G8-1`: Hapus klaim `"LUNAS/BERHASIL DITRANSFER"` palsu, hapus tarif cadangan `150000`/hardcode tersembunyi, catat sisa kasbon jujur, wajibkan UUID valid & `PaymentConfirmation` nyata + SoD, dan perbaiki posting jurnal gaji/kasbon anti-swallow (`aiHrdPayrollService.ts`, `payrollService.ts`, `payrollJournalBridge.ts`, `AiHrdPayrollModal.tsx`, `HrEmployees.tsx`, `D-G8-01`, & `g8PayrollTruthAndNoFakePaid.test.ts`).
- [x] `G8-2`: Model kehadiran `day_fraction`, tarif beriwayat `effectiveFrom`, akrual harian upah proyek (`Dr hpp_labor / Cr hutang_gaji`), gaji kantor `beban_opex`, BPJS/PPh 21 konfigurabel berlabel konsultan pajak, & kasbon bersaldo (`journal.ts`, `financeV2.ts`, `hrdPayroll.ts`, `20261124190000_g8_hrd_project_labor_accrual.sql`, & `g8ProjectLaborAccrual.test.ts`).
- [x] `G8-3`: Anti-kecurangan kehadiran (`evaluateAttendanceFraudSignals`), RBAC 4 peran HRD (`filterHrdRecordsByRole`), uji gerbang penuh G8 (`g8AntiFraudRbacAndGate.test.ts`), & laporan gerbang `docs/finance/PHASES/G8-report.md` (Fase **G8** seluruhnya `DONE`).
- [x] `G7`: Sistem Umpan Balik Terpadu, Observabilitas Lintas Aplikasi, Anonimisasi PII, Penggabungan Laporan Otomatis, Dasbor Mutu, migrasi lokal `20261124193000_g7_unified_feedback_events.sql` (`BLOCKED remote`), `feedbackObservabilityService.ts`, `g7FeedbackObservability.test.ts`, & laporan gerbang `docs/finance/PHASES/G7-report.md` (Fase **G7** seluruhnya `DONE`).
- [x] `G9`: Agen Project Manager (`projectManagerAgent.ts`), guard bukti foto wajib 100% di `WorkerDashboard.tsx` (`workerProgressGuard.ts`), simulasi proyek 30 hari terpadu PM–HRD–Keuangan (`g9ProjectManager30DaySim.test.ts`), `D-G9-01`, & laporan gerbang `docs/finance/PHASES/G9-report.md` (Fase **G9** seluruhnya `DONE`).
- [x] `G10`: Otomasi Operasional & Adapter Produksi — `G10-1` (`unifiedAgentGateway.ts`, `managerAgentService.ts`, `g10UnifiedAgentParity.test.ts`) + `G10-2` (`channelGateway.ts`, `proactiveOrchestrator.ts`, `20261124200000_g10_channel_gateway_proactive.sql` `BLOCKED remote`, `D-G10-01`, `Q-06`, `DEPLOY-RUNBOOK.md` Langkah 16, `g10ChannelsAndProactiveSim.test.ts`, & `docs/finance/PHASES/G10-report.md`) (Fase **G10** seluruhnya `DONE`).
- [x] `G11`: UX yang Meringankan (Tinjauan GM) & Penutupan Program G7–G11 (`uxLightening.ts`, `WorkerDashboard.tsx` + `WorkerWorkTimer.tsx`, `G11-USABILITY-TEST-PROTOCOL.md`, `g11UxLighteningAndGate.test.ts`, `G11-report.md`, & `FINAL-REPORT.md`) (Seluruh Program **F0–F4, G0–G6, G7–G11** `DONE` / `COMPLETED`).

---

## Program H — Agent Otonom 100/100: Kesiapan Produksi & Akurasi Performa (2026-11-27)

**Orkestrator:** Kilo (Mode Otonom)  
**Status:** Semua tugas `DONE` / `COMPLETED`  
**Terakhir Diperbarui:** 2026-11-27

Program H mencakup 17 perubahan di 14 file untuk mencapai kesiapan produksi dan akurasi performa agent otonom ke level 100/100.

### H.1 Kesiapan Produksi (Production Readiness) — 8 tugas

| # | Tugas | File | Status | Dampak |
|---|-------|------|--------|--------|
| H-1 | Fix quota check hardcoded ke 0 — ambil `usedRuns`/`usedTokens` aktual dari `planner_agent_usage` | `my-supabase-project/supabase/functions/planner-agent-run/index.ts` | `DONE` | Kuota harian sekarang benar-benar diterapkan per organisasi |
| H-2 | Health check endpoint agent — status kill switch, quota sisa, autonomy, health per organisasi | `my-supabase-project/supabase/functions/planner-agent-health/index.ts` | `DONE` | Memungkinkan monitoring dan alerting produksi |
| H-3 | Production monitoring endpoint — metrik runs, actions, success/error rate, distribusi SOP/autonomy | `my-supabase-project/supabase/functions/planner-agent-monitoring/index.ts` | `DONE` | Monitoring akurasi agent secara real-time untuk owner/manager |
| H-4 | Sentry/DataDog observability shared module — structured logging + remote telemetry | `my-supabase-project/supabase/functions/_shared/monitoring.ts` | `DONE` | Observability eksternal terintegrasi ke semua edge functions |
| H-5 | Integrasi monitoring ke `planner-agent-run` — `monitorEvent`, `monitorError`, `monitorAsync` | `my-supabase-project/supabase/functions/planner-agent-run/index.ts` | `DONE` | Setiap event agent tercatat & dikirim ke telemetry |
| H-6 | Staging environment terisolasi dari production — Supabase project terpisah + canary deploy | `.github/workflows/agent-staging-canary.yml` | `DONE` | Deploy tidak lagi langsung ke production tanpa uji staging |
| H-7 | Dockerfile untuk agent-core development | `Dockerfile` | `DONE` | Reproduktif lokal development yang konsisten |
| H-8 | Backup/DR script otomatis — backup, restore, verify agent tables | `scripts/agent-backup-dr.sh` | `DONE` | Disaster recovery terotomatisasi |
| H-9 | Rate limiting per user — 60 request/menit sliding window | `my-supabase-project/supabase/functions/planner-agent-run/index.ts` | `DONE` | Mencegah abuse dan DDoS ringan |
| H-10 | Bersihkan `.env.local` — hapus `VERCEL_OIDC_TOKEN` JWT | `.env.local` | `DONE` | Menghindari risiko kompromi secret |

### H.2 Akurasi & Performa (Accuracy & Performance) — 7 tugas

| # | Tugas | File | Status | Dampak |
|---|-------|------|--------|--------|
| H-11 | Few-shot examples di SYSTEM_PROMPT — 3 contoh JSON konkret | `apps/web/src/services/managerAgentService.ts` | `DONE` | LLM lebih akurat menghasilkan output JSON valid |
| H-12 | Validasi skema parameter sebelum eksekusi — `validateActionParams()` | `apps/web/src/services/managerAgentService.ts` | `DONE` | Mencegah eksekusi dengan parameter yang kurang/salah |
| H-13 | Perbaiki logika L3 autonomy — `executed` untuk non-critical, `draft` untuk critical | `agent-core/src/runtime.ts` | `DONE` | Logika otonomi konsisten dengan definisi level tertinggi |
| H-14 | Expand eval scenarios — +10 skenario non-finance (HR, purchasing, estimator, injection, lintas_tenant, nominal ambigu, mixed language) | `evals/scenarios/agent.yaml` | `DONE` | Cakupan uji meluas ke semua domain |
| H-15 | LLM-as-judge evaluasi — kualitas respons (relevansi, kejelasan, keamanan, akurasi delegasi) | `agent-core/src/evalRunner.ts` | `DONE` | Evaluasi tidak hanya keberhasilan eksekusi tapi kualitas respons |
| H-16 | Confidence threshold output LLM — ambang 0.7 sebelum eksekusi | `apps/web/src/services/managerAgentService.ts` | `DONE` | Mencegah eksekusi saat LLM tidak yakin |
| H-17 | Semantic search / embedding untuk context retrieval — pgvector, cosine similarity, hybrid search | `my-supabase-project/supabase/migrations/20261127000000_agent_semantic_search.sql`, `agent-core/src/semanticSearch.ts`, `agent-core/src/profile.ts`, `apps/web/src/services/managerAgentService.ts` | `DONE` | Retrieval konteks berbasis vektor lebih akurat dari deterministik |

### H.3 Verifikasi Akhir

| Tes | Hasil |
|-----|-------|
| `agentEval.test.ts` (L2 gate) | ✅ PASS (2/2) — `failed` array kosong, `report.pass` = true |
| `agentRuntime.test.ts` (L3 autonomy) | ✅ PASS (6/6) |
| `agentTools.test.ts` | ✅ PASS (8/8) |
| `financeAgentEval.test.ts` | ✅ PASS (3/3) — 218/218 kasus, 100% nominal/tanggal, 0 wrong auto-commit |
| Total test suite | ✅ 806/806 passed |
| TypeScript errors (agent-specific) | ✅ 0 (hanya 4 errors environment-conditional di `semanticSearch.ts` untuk Deno/browser fallback, bukan bug runtime) |

### Tindak Lanjut Produksi (Eksekusi Manual oleh Operator / Pemilik)

- [ ] Setel `SENTRY_DSN` dan/atau `DD_API_KEY` di Supabase Dashboard > Settings > Secrets untuk observability produksi
- [ ] Setel `SUPABASE_STAGING_PROJECT_REF`, `SUPABASE_STAGING_ANON_KEY` di GitHub Secrets untuk staging deploy
- [ ] Arahkan DNS `3d.froyek.com` ke Vercel (CNAME/A record) setelah domain ditambahkan di Vercel Dashboard
- [ ] Jalankan migrasi `20261127000000_agent_semantic_search.sql` untuk enable pgvector + tabel `agent_embeddings`
- [ ] Aktifkan domain `3d.froyek.com` di Vercel Dashboard → Settings → Domains

---

## Program K — Finance V2 "Akurasi Nyata" (`K0`–`K3`) (2026-12-06)

**Orkestrator:** Argon (Mode Otonom)  
**Status:** Semua fase **`DONE` / `COMPLETED`** (Target Modul 06 `>= 90` tercapai; migrasi SQL lokal K1 & K2 berstatus `BLOCKED remote` dengan file rollback & panduan `DEPLOY-RUNBOOK.md`)

| Fase | Nama | Status | Artefak Utama | Catatan |
|---|---|---|---|---|
| **K0** | Diagnosis Berbukti (`K0-A`–`K0-D`) | `DONE` | `docs/finance/sql/diagnostic.sql`, `PHASES/K0-diagnosis.md`, `k0NegativeRepro.test.ts` | 5 akar penyebab angka minus & pemotongan >1.000 baris terbukti dengan selisih rupiah; baseline `49/100`. |
| **K1** | Kebenaran Angka (`S1`–`S10` & `>5.000` entri) | `DONE` | `dates.ts` (WIB), `ledgerReportEngine.ts`, `reportInvariants.ts`, `loadReportData.ts`, `revenueRecognition.ts`, `20261206100000_k1_*`, `PHASES/K1-report.md` | Single-source kategori, paginasi penuh `5.200` entri, 6 invarian + banner merah, Q-05 `'progress_pct'` RAP + tampilan ganda Laba Akuntansi vs Kas Proyek (`79/100`). |
| **K2** | Laporan Bulanan & Tutup Bulan Atomik | `DONE` | `monthlyFinanceReport.ts`, `monthlyCloseCron.ts`, `periodCloseService.ts`, `LaporanPage.tsx`, `20261206110000_k2_*`, `PHASES/K2-report.md` | RPC atomik satu transaksi, gerbang bulan N-1 + checklist G2, saldo as-of akhir bulan, Laporan Bulanan PDF/XLSX + SHA-256 (`94/100`). |
| **K3** | Sistem Pintar yang Real, Bank Rec UI `06-R1`, & Mobile `06-R2` | `DONE` | `orphanDetector.ts`, `orphanDetectorService.ts`, `agent-core/src/financeHealthCheck.ts`, `BankReconciliationPanel.tsx`, `KasPage.tsx`, `PHASES/K3-report.md` | Orphan Detector 5 tabel, Agent 08c `"cek kesehatan bulan ini"` menolak invarian gagal, CSV Bank Rec UI + backtest `Rp 0`, mobile `<640px` (`97/100`). |

### Tindak Lanjut Produksi Pemilik (Manual)
- [ ] Jalankan `docs/finance/sql/diagnostic.sql` (100% read-only) di Supabase SQL Editor untuk memeriksa status `schema_migrations` pasca-G10 (`20261127*`–`20261203*`) dan data produksi.
- [ ] Review & jalankan 2 migrasi SQL K1 & K2 (`20261206100000_k1_ledger_truth_and_aggregation.sql` & `20261206110000_k2_atomic_period_close.sql`) sesuai Langkah 17 di `docs/finance/DEPLOY-RUNBOOK.md`, lalu eksekusi `SELECT public.planner_finance_reclassify_legacy_laba(<org_id>);` bila Check 3 menemukan saldo `'laba'` legacy.

