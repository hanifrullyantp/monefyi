# CHANGELOG — Program Audit & Perbaikan UX Dashboard Froyek

Seluruh perubahan pada Dashboard, Metric Registry, dan Pemandu Perapian Data wajib dicatat di sini (diperiksa oleh `scripts/ux-docs-gate-check.mjs`).

---

## [ux/P3-T1-proaktif-harian-dan-rencana-eksekusi · Sinkronisasi Load Persetujuan + Maks 5 Kartu Ringkas Panah Bawah + 0 Kartu Mati + Push Main] — 2026-12-08
- **Apa:**
  1. **Sinkronisasi Loading & Keselarasan Kartu `Yang perlu persetujuan Anda`:** Menghapus pembungkus `<Reveal>` (`opacity: 0; translateY(18px)`) di `Workspace.tsx` agar posisi atas sejajar `0 px` dengan kartu `Arus Kas`, serta memisahkan pemuatan data utama dashboard (`fetchAgentOfficeRawData` + cache sesi `sessionStorage`) dari pemanggilan Edge Function `getOpenRouterKeyStatus()` / riwayat chat di `useAgentOffice.ts` (+ skeleton selaras saat cold load).
  2. **Maksimal 5 Kartu Ringkas + Panah Bawah Detail (`SafeDecisionCard.tsx` & `DecisionQueue`):** Menampilkan maksimal `5` persetujuan utama secara ringkas sesuai Gambar 1 (kategori, risiko, tombol halaman terkait, `Nanti dulu`, panah bawah, headline, & ringkasan tujuan), dengan klik panah bawah (`ChevronDown`) untuk membuka rincian lengkap (`Proyek`, `Piutang`, `Nominal`, `Risiko`, `Alasan`, `Dampak`, pilihan `Yang akan dilakukan`, & tombol tindakan).
  3. **0 Kartu Mati di Seluruh Dashboard:** Mengaktifkan klik penjelasan detail (`DataQuickPopover`) + tombol langsung ke halaman terkait pada 3 kartu `Data Kerapian Bisnis` (`Nilai Data Usaha`, `Catatan Perlu Dicek`, `Tahap Perbaikan`), 3 tile `Arus Kas` (`Masuk`, `Keluar`, `Selisih bersih`), header & baris `Proyek`, baris `Riwayat aktivitas & pembatalan` (`Buka Halaman Terkait`), serta footer `AgentDrawer` (`Buka Halaman Proyek/Keuangan/Estimator/HR`).
- **Tes:** `tsc --noEmit` (`0` error), Vitest `16/16` berkas (`61/61` tes), `ux-jargon-lint.mjs` (`0` pelanggaran), `ux-docs-gate-check.mjs`, `docs-gate-check.mjs`, `sync-readiness.mjs --check`, `vite build` produksi, & Playwright Desktop `1280×900` + Mobile `390×844` (`after-v5-*.png`, `topDiffPx: 0`, `0` overflow).
- **Rollback:** `git revert` commit rilis ke `main`.

---

## [ux/P3-T1-proaktif-harian-dan-rencana-eksekusi · Penyelarasan Tipografi + Tombol Chat Agent + 3 Kartu Kerapian Bisnis + 2 Tab Agent Drawer] — 2026-12-08
- **Apa:**
  1. **Penyelarasan Font Type & Font Size:** Menyatukan font seluruh area `.froyek-agentic-hq` (`agentic-hq.css`, termasuk `.font-mono` & `.mono-label`) ke `Inter` (`var(--font-sans)`) dengan `tabular-nums`, serta merapikan skala ukuran huruf lintas kartu (`HeroSection.tsx`, `AtomOffice.tsx`, `NotificationAiCard.tsx`, `SafeDecisionCard.tsx`, `Workspace.tsx`).
  2. **Tombol Hijau `Chat Agent` di `Agent Froyek` (`AtomOffice.tsx`):** Menambahkan tombol hijau `Chat Agent` tepat di samping `Monitor 6 Agen` yang langsung membuka modal chat AI (`onOpenCommand`).
  3. **Kartu `Data Kerapian Bisnis` (`NotificationAiCard.tsx` mode ringkas & `OrchestratorPlanPage.tsx`):** Menghapus baris tag domain bawah dan deretan 6 tombol lama (Gambar 1), menggantinya dengan **1 tombol hijau `Mulai Perbaiki`** untuk membuka halaman detail perbaikan (`?view=rencana`), serta menampilkan **3 kartu ringkas sejajar**: `Nilai Data Usaha` (`41/100`, `23 hal perlu dirapikan`), `Catatan Perlu Dicek` (`Rp 301,5 jt` / `Rp 301.500.000`), dan `Tahap Perbaikan` (`0/15 langkah`, `3 bidang usaha terkait`).
  4. **Popup Agent (`AgentDrawer` di `Overlays.tsx` & `Dashboard.tsx`):** Menghapus tab `Realisasi` dan `Analisa`, menyisakan `01 Rencana` dan `02 Proses`.
- **Tes:** `tsc --noEmit` (`0` error), Vitest `16/16` berkas (`61/61` tes), `ux-jargon-lint.mjs` (`0` pelanggaran), `ux-docs-gate-check.mjs`, `docs-gate-check.mjs`, `sync-readiness.mjs --check`, `vite build` produksi, & verifikasi visual Playwright (`after-v4-*.png`).
- **Rollback:** `git revert` commit penutup penyelarasan tipografi & `NotificationAiCard` 2026-12-08.

---

## [ux/P3-T1-proaktif-harian-dan-rencana-eksekusi · Pemulihan Tampilan froyek.com/app + Kartu 3 Detik + Deduplikasi Undo Log] — 2026-12-08
- **Apa:**
  1. Mengembalikan 1:1 tampilan asli `froyek.com/app` (`Layout.tsx`, `HeroSection.tsx`, `AtomOffice.tsx`, `ProjectPortfolioCard.tsx`, `NotificationAiCard.tsx`, `Dashboard.tsx` dari baseline `34a7ef8c`).
  2. Mempertahankan & menautkan **Kartu Persetujuan 3 Detik** (`SafeDecisionCard.tsx`, `decisionCardModel.ts`, `UnpaidReceivablesDrawer.tsx`) di posisi asli `#keputusan` pada `froyek.com/app` (`Proyek`, `Piutang`/`Catatan`, `Nominal`, `Risiko`, `Buka Piutang`/`Buka Proyek`, `Alasan`, `Dampak`, opsi `Yang akan dilakukan`, tanpa `DRAF aman`).
  3. Memperbaiki duplikasi 5 baris identik `"buat_tugas_tindak_lanjut"` (`Membuat tugas tindak lanjut`) pada Riwayat Aktivitas & Pembatalan dengan membuat `activityLogDedupe.ts` yang menggabungkan seluruh entri kembar — termasuk antrean `reversibleUndoList` — menjadi 1 baris ringkas dengan penghitung kemunculan (`N kali`) di `LogPanel` (`Workspace.tsx`).
- **Tes:** `tsc --noEmit` (0 error), Vitest `16/16` berkas (`61/61` tes termasuk `activityLogDedupe.test.ts` & `decisionCardModel.test.ts`), `ux-jargon-lint.mjs` (`0` pelanggaran), `ux-docs-gate-check.mjs`, `docs-gate-check.mjs`, `vite build` (`3.739` modul), & verifikasi Playwright desktop (`1280×800`, 0 overflow, 0 error, bukti `after-v3-*.png`).
- **Rollback:** `git revert` commit penutup revisi 2026-12-08.

---

## [ux/P3-T1-proaktif-harian-dan-rencana-eksekusi] — 2026-12-07
- **Apa:** Pembuatan `proactiveGuard.ts` + `MorningCheckInCard.tsx` (Tahap 2 pemeriksaan pagi maksimal 3 pertanyaan + snooze harian + validasi lembut), penyederhanaan label Kelas A/B/C/D pada `OrchestratorPlanPage.tsx` dan integrasi `"Lihat langkah lengkap di Rencana"`, pembaruan `AdminAgentAiPanel.tsx`, `froyek-readiness.json`, `08-agen-manajer-otonom.md`, `sync-readiness.mjs`, gerbang `ux-docs-gate-check.mjs`, serta laporan akhir `FINAL-REPORT.md`.
- **Kenapa:** Menuntaskan Tahap 2 penjagaan data harian proaktif tanpa spam, merangkai saran ke Rencana v1 tanpa mesin paralel, dan memverifikasi seluruh gerbang Tahap D.
- **Tes:** `tsc --noEmit`, 13 berkas Vitest, `ux-jargon-lint.mjs`, `ux-docs-gate-check.mjs`, `docs-gate-check.mjs`, `sync-agent-shared.mjs --check`, `sync-readiness.mjs --check`, `vite build` produksi, E2E Playwright (T1–T8), tes pemahaman `flash_lite`, dan Review Independen.
- **Rollback:** `git revert` commit PR `ux/P3-T1-proaktif-harian-dan-rencana-eksekusi`.

---

## [ux/P2-T1-rapikan-bisnis-wizard-cleanup-engine] — 2026-12-07
- **Apa:** Pembuatan migrasi SQL lokal `20261207180000_ux_data_cleanup_snapshots.sql` (+ rollback, berstatus `BLOCKED remote`, tanpa policy `DELETE`), `dataCleanupEngine.ts` (dry-run, snapshot sebelum/sesudah, skor `runBusinessAudit` langsung, Undo penuh bit-for-bit), dan `RapikanBisnisWizard.tsx` (ringkasan N/X/Y, tombol 1-klik "Rapikan yang aman", 1 pertanyaan per layar dengan tebakan terbaik, tombol "Nanti", indikator menit, & Undo langsung).
- **Kenapa:** Menjalankan urutan wajib B5 Tahap 1: merapikan data lama secara proaktif, bebas takut salah, dan tanpa penghapusan.
- **File terkait:** `20261207180000_ux_data_cleanup_snapshots.sql`, `dataCleanupEngine.ts`, `RapikanBisnisWizard.tsx`, `dataCleanupEngine.test.ts`, `Dashboard.tsx`, `OPEN-DECISIONS.md`, `docs/ux/OPEN-QUESTIONS.md`.
- **Tes:** `tsc --noEmit`, `dataCleanupEngine.test.ts`, `ux-jargon-lint.mjs`.
- **Rollback:** `git revert` commit PR `ux/P2-T1-rapikan-bisnis-wizard-cleanup-engine` (tabel DB memakai rollback lokal bila nanti diterapkan).

---

## [ux/P1-T1-beranda-3-lapis-bahasa-awam-aksi-aman] — 2026-12-07
- **Apa:** Refaktor Beranda Dashboard menjadi 3 Lapis (`1. Yang perlu Anda lakukan hari ini`, `2. Kondisi bisnis`, `3. Rincian usaha` terlipat), pembuatan `SafeDecisionCard.tsx` (alasan langsung terlihat, pratinjau `"Tidak mengirim pesan..."`, tombol hasil, `"Tidak yakin? Tanya AI"`, `"Lihat rencana"`), `QuickExpenseModal.tsx` (T4 1 layar tanpa menyentuh jalur tulis keuangan), `UnpaidReceivablesDrawer.tsx` (T2), sumbu Y Rupiah di `CashFlow`, pengelompokan + bahasa manusiawi + konfirmasi Undo di `LogPanel`, `Kelengkapan data` di `ProjectPortfolioCard`, legenda & penjelasan di `AtomOffice`, pemindahan tombol merah `Keluar` ke menu profil di `Layout.tsx`, serta gerbang `ux-jargon-lint.mjs` + `jargonAndMetricGate.test.ts`.
- **Kenapa:** Menutup akar masalah L6, L9–L13 serta menyederhanakan alur T1–T8 bagi pemilik usaha awam (teks utama `>= 14px`, 1 bar navigasi, tidak takut salah tekan).
- **Metrik/Komponen tersentuh:** `HeroSection.tsx`, `Dashboard.tsx`, `Workspace.tsx`, `SafeDecisionCard.tsx`, `QuickExpenseModal.tsx`, `UnpaidReceivablesDrawer.tsx`, `ProjectPortfolioCard.tsx`, `AtomOffice.tsx`, `NotificationAiCard.tsx`, `Layout.tsx`, `honestNumberFormat.ts`.
- **Tes:** `tsc --noEmit`, `vitest run src/lib/dashboard/`, `node scripts/ux-jargon-lint.mjs`.
- **Rollback:** `git revert` commit PR `ux/P1-T1-beranda-3-lapis-bahasa-awam-aksi-aman`.

---

## [ux/P0-T1-metric-registry-and-honest-numbers] — 2026-12-07
- **Apa:** Pembuatan `honestNumberFormat.ts`, `metricRegistry.ts`, komponen `<Metric>`, deduplikasi dampak per entitas di `businessAuditor.ts` (+ sync 67 file), perbaikan konsistensi opex di `getOrgFinanceTotals`, progres proyek aktif di `getProjectStats`, penghapusan angka sulap 6 agen di `agentOfficeModel.ts`, pemisahan agen CS dari Purchasing & pembacaan piutang/absensi jujur di `hqAgentOfficeService.ts` + `futuristicAdapter.ts`.
- **Kenapa:** Menutup akar masalah L1–L5, L7–L8 (selisih kas all-time vs 30 hari, pembulatan `Rp 1,504 jt -> Rp 2 jt`, `Akurasi`, `0/12` saat absensi kosong, persentase agen sulap, dan dampak `Rp 924 jt` akibat double-counting).
- **Metrik/Komponen tersentuh:** `METRIC_REGISTRY`, `<Metric />`, `formatCompactIdr`, `computeBusinessHealthScore`, `getOrgFinanceTotals`, `getProjectStats`, `buildAgentOfficeSnapshot`, `buildFuturisticDashboardData`.
- **Tes:** `tsc --noEmit`, `honestNumberFormat.test.ts`, `metricRegistry.test.ts`, `reconciliation.test.ts` (0 selisih), `futuristicAdapter.test.ts`, `agentOfficeModel.test.ts`, `businessAuditor.test.ts`.
- **Rollback:** `git revert` commit PR `ux/P0-T1-metric-registry-and-honest-numbers` dan jalankan `node scripts/sync-agent-shared.mjs`.

---

## [ux/P0-T0-audit-baseline] — 2026-12-07
- **Apa:** Inisialisasi papan kerja `docs/ux/` dan pelaksanaan Audit Tahap A (`A1` simulasi awam via Playwright Demo/Fixture, `A2` rekonsiliasi `SELECT`-only & audit kode rumus, `A3` katalog kualitas data lama).
- **Kenapa:** Menemukan akar masalah kebingungan pengguna awam ("Bu Rina"), inkonsistensi angka kas/proyek/persentase agen, double-counting nilai dampak, serta daftar data kotor historis sebelum menyentuh kode UI maupun data.
- **File terkait:** `docs/ux/PROGRESS.md`, `docs/ux/CHANGELOG.md`, `docs/ux/DECISIONS.md`, `docs/ux/OPEN-QUESTIONS.md`, `docs/ux/AUDIT-REPORT.md`, `docs/ux/DATA-ISSUES-CATALOG.md`, `docs/ux/METRIC-REGISTRY.md`, `docs/ux/evidence/before/*`.
- **Tes:** Baseline `npm --prefix apps/web run typecheck` (0 error), `vitest run src/lib/dashboard/` (27/27 lulus).
- **Rollback:** Hanya dokumen & screenshot; hapus folder `docs/ux/` jika dibatalkan.
