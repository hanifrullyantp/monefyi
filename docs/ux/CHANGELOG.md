# CHANGELOG — Program Audit & Perbaikan UX Dashboard Froyek

Seluruh perubahan pada Dashboard, Metric Registry, dan Pemandu Perapian Data wajib dicatat di sini (diperiksa oleh `scripts/ux-docs-gate-check.mjs`).

---

## [ux/P0-T0-audit-baseline] — 2026-12-07
- **Apa:** Inisialisasi papan kerja `docs/ux/` dan pelaksanaan Audit Tahap A (`A1` simulasi awam via Playwright Demo/Fixture, `A2` rekonsiliasi `SELECT`-only & audit kode rumus, `A3` katalog kualitas data lama).
- **Kenapa:** Menemukan akar masalah kebingungan pengguna awam ("Bu Rina"), inkonsistensi angka kas/proyek/persentase agen, double-counting nilai dampak, serta daftar data kotor historis sebelum menyentuh kode UI maupun data.
- **File terkait:** `docs/ux/PROGRESS.md`, `docs/ux/CHANGELOG.md`, `docs/ux/DECISIONS.md`, `docs/ux/OPEN-QUESTIONS.md`, `docs/ux/AUDIT-REPORT.md`, `docs/ux/DATA-ISSUES-CATALOG.md`, `docs/ux/METRIC-REGISTRY.md`, `docs/ux/evidence/before/*`.
- **Tes:** Baseline `npm --prefix apps/web run typecheck` (0 error), `vitest run src/lib/dashboard/` (27/27 lulus).
- **Rollback:** Hanya dokumen & screenshot; hapus folder `docs/ux/` jika dibatalkan.
