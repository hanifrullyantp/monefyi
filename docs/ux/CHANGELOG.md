# CHANGELOG — Program Audit & Perbaikan UX Dashboard Froyek

Seluruh perubahan pada Dashboard, Metric Registry, dan Pemandu Perapian Data wajib dicatat di sini (diperiksa oleh `scripts/ux-docs-gate-check.mjs`).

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
