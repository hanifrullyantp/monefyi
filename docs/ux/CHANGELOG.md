# CHANGELOG — Program Audit & Perbaikan UX Dashboard Froyek

Seluruh perubahan pada Dashboard, Metric Registry, dan Pemandu Perapian Data wajib dicatat di sini (diperiksa oleh `scripts/ux-docs-gate-check.mjs`).

---

## [ux/P3-T1-proaktif-harian-dan-rencana-eksekusi · Revisi Tata Letak Asli & Kartu 3 Detik] — 2026-12-08
- **Apa:**
  1. Mengembalikan kerangka 2 kolom asli `froyek.com/app` (`HeroSection.tsx`, `Dashboard.tsx`, `KendaliSection` di `Workspace.tsx`) beserta bar atas 1 baris tanpa jargon teknis.
  2. Merombak kartu keputusan (`decisionCardModel.ts`, `SafeDecisionCard.tsx`) agar terbaca dalam 3 detik: headline tindakan jelas (`Konfirmasi Piutang`, dll.), kotak ringkasan `Proyek` / `Piutang` / `Nominal` / `Risiko` + tombol langsung `Buka Piutang` / `Buka Proyek`, menghapus `"DRAF aman..."` & kotak `"Kenapa ini butuh izin Anda?"`, serta menggantinya dengan `Alasan`, `Dampak`, dan opsi `Yang akan dilakukan` yang dapat dipilih pemilik.
  3. Memindahkan 4 kartu **Kondisi Bisnis Anda** secara ringkas ke atas `AtomOffice` di Kartu 1 lengkap dengan dropdown filter periode di kanan atas (`Bulan ini`, `Bulan lalu`, `Hari ini`, `30 hari terakhir`, `Semua waktu` lewat `dashboardPeriodMetrics.ts` & seri 90 hari `hqAgentOfficeService.ts`), progress bar `Proyek Aktif`, serta popup detail + tombol ke modul saat tiap kartu diklik.
  4. Memadatkan **Kerapian Data Usaha** (`NotificationAiCard.tsx` mode `compact` + `<Metric variant="pill">`) tepat di bawah `AtomOffice`.
- **Tes:** `tsc --noEmit` (0 error), Vitest `15/15` berkas (`59/59` tes termasuk `dashboardPeriodMetrics.test.ts` & `decisionCardModel.test.ts`), `ux-jargon-lint.mjs` (`0` pelanggaran), `ux-docs-gate-check.mjs`, `docs-gate-check.mjs`, `vite build`, & verifikasi Playwright desktop (`1280×800`, `heroHeightDiffPx = 0`, 0 overflow) + mobile (`390×844`, 0 overflow).
- **Rollback:** `git revert` commit penutup revisi UX 2026-12-08.

---

## [ux/P3-T1-proaktif-harian-dan-rencana-eksekusi] — 2026-12-07
- **Apa:** Pembuatan `proactiveGuard.ts` + `MorningCheckInCard.tsx` (Tahap 2 pemeriksaan pagi maksimal 3 pertanyaan + snooze harian + validasi lembut), penyederhanaan label Kelas A/B/C/D pada `OrchestratorPlanPage.tsx` dan integrasi `"Lihat langkah lengkap di Rencana"`, pembaruan `AdminAgentAiPanel.tsx`, `froyek-readiness.json`, `08-agen-manajer-otonom.md`, `sync-readiness.mjs`, gerbang `ux-docs-gate-check.mjs`, serta laporan akhir `FINAL-REPORT.md`.
- **Kenapa:** Menuntaskan Tahap 2 penjagaan data harian proaktif tanpa spam, merangkai saran ke Rencana v1 tanpa mesin paralel, dan memverifikasi seluruh gerbang Tahap D.
- **Tes:** `tsc --noEmit`, 13 berkas Vitest, `ux-jargon-lint.mjs`, `ux-docs-gate-check.mjs`, `docs-gate-check.mjs`, `sync-agent-shared.mjs --check`, `sync-readiness.mjs --check`, `vite build` produksi, E2E Playwright (T1–T8), tes pemahaman `flash_lite`, dan Review Independen.
- **Rollback:** `git revert` commit PR `ux/P3-T1-proaktif-harian-dan-rencana-eksekusi`.

---

## [ux/P3-T1-proaktif-harian-dan-rencana-eksekusi · Revisi Tata Letak Asli & Kartu 3 Detik] — 2026-12-08
- **Apa:**
  1. Mengembalikan kerangka 2 kolom asli `froyek.com/app` (`HeroSection.tsx`, `Dashboard.tsx`, `KendaliSection` di `Workspace.tsx`) beserta bar atas 1 baris tanpa jargon teknis.
  2. Merombak kartu keputusan (`decisionCardModel.ts`, `SafeDecisionCard.tsx`) agar terbaca dalam 3 detik: headline tindakan jelas (`Konfirmasi Piutang`, dll.), kotak ringkasan `Proyek` / `Piutang` / `Nominal` / `Risiko` + tombol langsung `Buka Piutang` / `Buka Proyek`, menghapus `"DRAF aman..."` & kotak `"Kenapa ini butuh izin Anda?"`, serta menggantinya dengan `Alasan`, `Dampak`, dan opsi `Yang akan dilakukan` yang dapat dipilih pemilik.
  3. Memindahkan 4 kartu **Kondisi Bisnis Anda** secara ringkas ke atas `AtomOffice` di Kartu 1 lengkap dengan dropdown filter periode di kanan atas (`Bulan ini`, `Bulan lalu`, `Hari ini`, `30 hari terakhir`, `Semua waktu` lewat `dashboardPeriodMetrics.ts` & seri 90 hari `hqAgentOfficeService.ts`), progress bar `Proyek Aktif`, serta popup detail + tombol ke modul saat tiap kartu diklik.
  4. Memadatkan **Kerapian Data Usaha** (`NotificationAiCard.tsx` mode `compact` + `<Metric variant="pill">`) tepat di bawah `AtomOffice`.
- **Tes:** `tsc --noEmit` (0 error), Vitest `15/15` berkas (`59/59` tes termasuk `dashboardPeriodMetrics.test.ts` & `decisionCardModel.test.ts`), `ux-jargon-lint.mjs` (`0` pelanggaran), `ux-docs-gate-check.mjs`, `docs-gate-check.mjs`, `vite build`, & verifikasi Playwright desktop (`1280×800`, `heroHeightDiffPx = 0`, 0 overflow) + mobile (`390×844`, 0 overflow).
- **Rollback:** `git revert` commit penutup revisi UX 2026-12-08.

---

## [ux/P2-T1-rapikan-bisnis-wizard-cleanup-engine] — 2026-12-07
- **Apa:** Pembuatan migrasi SQL lokal `20261207180000_ux_data_cleanup_snapshots.sql` (+ rollback, berstatus `BLOCKED remote`, tanpa policy `DELETE`), `dataCleanupEngine.ts` (dry-run, snapshot sebelum/sesudah, skor `runBusinessAudit` langsung, Undo penuh bit-for-bit), dan `RapikanBisnisWizard.tsx` (ringkasan N/X/Y, tombol 1-klik "Rapikan yang aman", 1 pertanyaan per layar dengan tebakan terbaik, tombol "Nanti", indikator menit, & Undo langsung).
- **Kenapa:** Menjalankan urutan wajib B5 Tahap 1: merapikan data lama secara proaktif, bebas takut salah, dan tanpa penghapusan.
- **File terkait:** `20261207180000_ux_data_cleanup_snapshots.sql`, `dataCleanupEngine.ts`, `RapikanBisnisWizard.tsx`, `dataCleanupEngine.test.ts`, `Dashboard.tsx`, `OPEN-DECISIONS.md`, `docs/ux/OPEN-QUESTIONS.md`.
- **Tes:** `tsc --noEmit`, `dataCleanupEngine.test.ts`, `ux-jargon-lint.mjs`.
- **Rollback:** `git revert` commit PR `ux/P2-T1-rapikan-bisnis-wizard-cleanup-engine` (tabel DB memakai rollback lokal bila nanti diterapkan).

---

## [ux/P3-T1-proaktif-harian-dan-rencana-eksekusi · Revisi Tata Letak Asli & Kartu 3 Detik] — 2026-12-08
- **Apa:**
  1. Mengembalikan kerangka 2 kolom asli `froyek.com/app` (`HeroSection.tsx`, `Dashboard.tsx`, `KendaliSection` di `Workspace.tsx`) beserta bar atas 1 baris tanpa jargon teknis.
  2. Merombak kartu keputusan (`decisionCardModel.ts`, `SafeDecisionCard.tsx`) agar terbaca dalam 3 detik: headline tindakan jelas (`Konfirmasi Piutang`, dll.), kotak ringkasan `Proyek` / `Piutang` / `Nominal` / `Risiko` + tombol langsung `Buka Piutang` / `Buka Proyek`, menghapus `"DRAF aman..."` & kotak `"Kenapa ini butuh izin Anda?"`, serta menggantinya dengan `Alasan`, `Dampak`, dan opsi `Yang akan dilakukan` yang dapat dipilih pemilik.
  3. Memindahkan 4 kartu **Kondisi Bisnis Anda** secara ringkas ke atas `AtomOffice` di Kartu 1 lengkap dengan dropdown filter periode di kanan atas (`Bulan ini`, `Bulan lalu`, `Hari ini`, `30 hari terakhir`, `Semua waktu` lewat `dashboardPeriodMetrics.ts` & seri 90 hari `hqAgentOfficeService.ts`), progress bar `Proyek Aktif`, serta popup detail + tombol ke modul saat tiap kartu diklik.
  4. Memadatkan **Kerapian Data Usaha** (`NotificationAiCard.tsx` mode `compact` + `<Metric variant="pill">`) tepat di bawah `AtomOffice`.
- **Tes:** `tsc --noEmit` (0 error), Vitest `15/15` berkas (`59/59` tes termasuk `dashboardPeriodMetrics.test.ts` & `decisionCardModel.test.ts`), `ux-jargon-lint.mjs` (`0` pelanggaran), `ux-docs-gate-check.mjs`, `docs-gate-check.mjs`, `vite build`, & verifikasi Playwright desktop (`1280×800`, `heroHeightDiffPx = 0`, 0 overflow) + mobile (`390×844`, 0 overflow).
- **Rollback:** `git revert` commit penutup revisi UX 2026-12-08.

---

## [ux/P1-T1-beranda-3-lapis-bahasa-awam-aksi-aman] — 2026-12-07
- **Apa:** Refaktor Beranda Dashboard menjadi 3 Lapis (`1. Yang perlu Anda lakukan hari ini`, `2. Kondisi bisnis`, `3. Rincian usaha` terlipat), pembuatan `SafeDecisionCard.tsx` (alasan langsung terlihat, pratinjau `"Tidak mengirim pesan..."`, tombol hasil, `"Tidak yakin? Tanya AI"`, `"Lihat rencana"`), `QuickExpenseModal.tsx` (T4 1 layar tanpa menyentuh jalur tulis keuangan), `UnpaidReceivablesDrawer.tsx` (T2), sumbu Y Rupiah di `CashFlow`, pengelompokan + bahasa manusiawi + konfirmasi Undo di `LogPanel`, `Kelengkapan data` di `ProjectPortfolioCard`, legenda & penjelasan di `AtomOffice`, pemindahan tombol merah `Keluar` ke menu profil di `Layout.tsx`, serta gerbang `ux-jargon-lint.mjs` + `jargonAndMetricGate.test.ts`.
- **Kenapa:** Menutup akar masalah L6, L9–L13 serta menyederhanakan alur T1–T8 bagi pemilik usaha awam (teks utama `>= 14px`, 1 bar navigasi, tidak takut salah tekan).
- **Metrik/Komponen tersentuh:** `HeroSection.tsx`, `Dashboard.tsx`, `Workspace.tsx`, `SafeDecisionCard.tsx`, `QuickExpenseModal.tsx`, `UnpaidReceivablesDrawer.tsx`, `ProjectPortfolioCard.tsx`, `AtomOffice.tsx`, `NotificationAiCard.tsx`, `Layout.tsx`, `honestNumberFormat.ts`.
- **Tes:** `tsc --noEmit`, `vitest run src/lib/dashboard/`, `node scripts/ux-jargon-lint.mjs`.
- **Rollback:** `git revert` commit PR `ux/P1-T1-beranda-3-lapis-bahasa-awam-aksi-aman`.

---

## [ux/P3-T1-proaktif-harian-dan-rencana-eksekusi · Revisi Tata Letak Asli & Kartu 3 Detik] — 2026-12-08
- **Apa:**
  1. Mengembalikan kerangka 2 kolom asli `froyek.com/app` (`HeroSection.tsx`, `Dashboard.tsx`, `KendaliSection` di `Workspace.tsx`) beserta bar atas 1 baris tanpa jargon teknis.
  2. Merombak kartu keputusan (`decisionCardModel.ts`, `SafeDecisionCard.tsx`) agar terbaca dalam 3 detik: headline tindakan jelas (`Konfirmasi Piutang`, dll.), kotak ringkasan `Proyek` / `Piutang` / `Nominal` / `Risiko` + tombol langsung `Buka Piutang` / `Buka Proyek`, menghapus `"DRAF aman..."` & kotak `"Kenapa ini butuh izin Anda?"`, serta menggantinya dengan `Alasan`, `Dampak`, dan opsi `Yang akan dilakukan` yang dapat dipilih pemilik.
  3. Memindahkan 4 kartu **Kondisi Bisnis Anda** secara ringkas ke atas `AtomOffice` di Kartu 1 lengkap dengan dropdown filter periode di kanan atas (`Bulan ini`, `Bulan lalu`, `Hari ini`, `30 hari terakhir`, `Semua waktu` lewat `dashboardPeriodMetrics.ts` & seri 90 hari `hqAgentOfficeService.ts`), progress bar `Proyek Aktif`, serta popup detail + tombol ke modul saat tiap kartu diklik.
  4. Memadatkan **Kerapian Data Usaha** (`NotificationAiCard.tsx` mode `compact` + `<Metric variant="pill">`) tepat di bawah `AtomOffice`.
- **Tes:** `tsc --noEmit` (0 error), Vitest `15/15` berkas (`59/59` tes termasuk `dashboardPeriodMetrics.test.ts` & `decisionCardModel.test.ts`), `ux-jargon-lint.mjs` (`0` pelanggaran), `ux-docs-gate-check.mjs`, `docs-gate-check.mjs`, `vite build`, & verifikasi Playwright desktop (`1280×800`, `heroHeightDiffPx = 0`, 0 overflow) + mobile (`390×844`, 0 overflow).
- **Rollback:** `git revert` commit penutup revisi UX 2026-12-08.

---

## [ux/P0-T1-metric-registry-and-honest-numbers] — 2026-12-07
- **Apa:** Pembuatan `honestNumberFormat.ts`, `metricRegistry.ts`, komponen `<Metric>`, deduplikasi dampak per entitas di `businessAuditor.ts` (+ sync 67 file), perbaikan konsistensi opex di `getOrgFinanceTotals`, progres proyek aktif di `getProjectStats`, penghapusan angka sulap 6 agen di `agentOfficeModel.ts`, pemisahan agen CS dari Purchasing & pembacaan piutang/absensi jujur di `hqAgentOfficeService.ts` + `futuristicAdapter.ts`.
- **Kenapa:** Menutup akar masalah L1–L5, L7–L8 (selisih kas all-time vs 30 hari, pembulatan `Rp 1,504 jt -> Rp 2 jt`, `Akurasi`, `0/12` saat absensi kosong, persentase agen sulap, dan dampak `Rp 924 jt` akibat double-counting).
- **Metrik/Komponen tersentuh:** `METRIC_REGISTRY`, `<Metric />`, `formatCompactIdr`, `computeBusinessHealthScore`, `getOrgFinanceTotals`, `getProjectStats`, `buildAgentOfficeSnapshot`, `buildFuturisticDashboardData`.
- **Tes:** `tsc --noEmit`, `honestNumberFormat.test.ts`, `metricRegistry.test.ts`, `reconciliation.test.ts` (0 selisih), `futuristicAdapter.test.ts`, `agentOfficeModel.test.ts`, `businessAuditor.test.ts`.
- **Rollback:** `git revert` commit PR `ux/P0-T1-metric-registry-and-honest-numbers` dan jalankan `node scripts/sync-agent-shared.mjs`.

---

## [ux/P3-T1-proaktif-harian-dan-rencana-eksekusi · Revisi Tata Letak Asli & Kartu 3 Detik] — 2026-12-08
- **Apa:**
  1. Mengembalikan kerangka 2 kolom asli `froyek.com/app` (`HeroSection.tsx`, `Dashboard.tsx`, `KendaliSection` di `Workspace.tsx`) beserta bar atas 1 baris tanpa jargon teknis.
  2. Merombak kartu keputusan (`decisionCardModel.ts`, `SafeDecisionCard.tsx`) agar terbaca dalam 3 detik: headline tindakan jelas (`Konfirmasi Piutang`, dll.), kotak ringkasan `Proyek` / `Piutang` / `Nominal` / `Risiko` + tombol langsung `Buka Piutang` / `Buka Proyek`, menghapus `"DRAF aman..."` & kotak `"Kenapa ini butuh izin Anda?"`, serta menggantinya dengan `Alasan`, `Dampak`, dan opsi `Yang akan dilakukan` yang dapat dipilih pemilik.
  3. Memindahkan 4 kartu **Kondisi Bisnis Anda** secara ringkas ke atas `AtomOffice` di Kartu 1 lengkap dengan dropdown filter periode di kanan atas (`Bulan ini`, `Bulan lalu`, `Hari ini`, `30 hari terakhir`, `Semua waktu` lewat `dashboardPeriodMetrics.ts` & seri 90 hari `hqAgentOfficeService.ts`), progress bar `Proyek Aktif`, serta popup detail + tombol ke modul saat tiap kartu diklik.
  4. Memadatkan **Kerapian Data Usaha** (`NotificationAiCard.tsx` mode `compact` + `<Metric variant="pill">`) tepat di bawah `AtomOffice`.
- **Tes:** `tsc --noEmit` (0 error), Vitest `15/15` berkas (`59/59` tes termasuk `dashboardPeriodMetrics.test.ts` & `decisionCardModel.test.ts`), `ux-jargon-lint.mjs` (`0` pelanggaran), `ux-docs-gate-check.mjs`, `docs-gate-check.mjs`, `vite build`, & verifikasi Playwright desktop (`1280×800`, `heroHeightDiffPx = 0`, 0 overflow) + mobile (`390×844`, 0 overflow).
- **Rollback:** `git revert` commit penutup revisi UX 2026-12-08.

---

## [ux/P0-T0-audit-baseline] — 2026-12-07
- **Apa:** Inisialisasi papan kerja `docs/ux/` dan pelaksanaan Audit Tahap A (`A1` simulasi awam via Playwright Demo/Fixture, `A2` rekonsiliasi `SELECT`-only & audit kode rumus, `A3` katalog kualitas data lama).
- **Kenapa:** Menemukan akar masalah kebingungan pengguna awam ("Bu Rina"), inkonsistensi angka kas/proyek/persentase agen, double-counting nilai dampak, serta daftar data kotor historis sebelum menyentuh kode UI maupun data.
- **File terkait:** `docs/ux/PROGRESS.md`, `docs/ux/CHANGELOG.md`, `docs/ux/DECISIONS.md`, `docs/ux/OPEN-QUESTIONS.md`, `docs/ux/AUDIT-REPORT.md`, `docs/ux/DATA-ISSUES-CATALOG.md`, `docs/ux/METRIC-REGISTRY.md`, `docs/ux/evidence/before/*`.
- **Tes:** Baseline `npm --prefix apps/web run typecheck` (0 error), `vitest run src/lib/dashboard/` (27/27 lulus).
- **Rollback:** Hanya dokumen & screenshot; hapus folder `docs/ux/` jika dibatalkan.
