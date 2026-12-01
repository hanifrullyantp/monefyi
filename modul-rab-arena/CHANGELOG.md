# Changelog — `modul-rab-arena`

## 2026-12-01 (Lanjutan) — Sinkronisasi Remote, Kebersihan Repo, & Rilis PR #19
- **Edge Function `rab-api` (`supabase/functions/rab-api/index.ts`, v6)**: Memperbaiki `parseRabPath` untuk menerima prefix `/rab-api` dari Supabase Edge Runtime serta menegakkan verifikasi Bearer/JWT/super-admin sebelum `404` (`401` tanpa auth & anon JWT terverifikasi).
- **Supabase Remote (`rab_app_state` RLS)**: Mengaktifkan RLS `rab_app_state` + policy `rab_super_admin_only` via Management API (GET anon `[]`, POST anon ditolak `401`/`42501`); `db push` dilewati karena 15 migrasi G0–G10 pending dan bentrok versi `20261127000000`.
- **Kebersihan Repo**: Folder yatim `modul-estimator-rab-rumah (7)/` dihapus dari Git pada commit terpisah `0e0b90fe` (arsip `.zip` lokal dipertahankan).
- **Status QA Live**: PR #19 dibuka (`fix/rab-audit-2026-12-01` → `main`) dan Preview `monefyi-planner` siap, namun uji E2E browser + cek `200`/`403` tetap **BLOCKED** (dicek ulang dengan sub-agen browser baru; tool `chrome_devtools` MCP masih belum terpasang di lingkungan sub-agen).

## 2026-12-01 — Perbaikan Audit Keterhubungan & Pengalaman Kontraktor
- **Persistensi & Fallback (`src/ui/context.tsx`)**: Jika `host.loadPersistedState()` mengembalikan `null` atau gagal, hidrasi jatuh kembali ke `projectRepository.load()` (IndexedDB) agar data proyek tidak hilang saat refresh; kegagalan sync host pada debounce save tercatat lewat `console.warn` tanpa menimpa UI.
- **Jembatan Katalog AHSP SE 47/2026 (`src/ui/context.tsx`, `src/ui/Shell.tsx`)**: Sinkronisasi kontrak `rab_ahsp_catalog_v1` dan `rab_ahsp_verified_v1` menerapkan `analisis` + `workItems` terverifikasi (serta komponen aditif), mendengar perubahan `storage`/`focus`, menonaktifkan `sampleMode` otomatis ketika 100% katalog terverifikasi, dan menambah pintasan `Verifikasi AHSP SE 47/2026` di Menu modul.
- **Fitur "Buat Penawaran" (`src/ui/screens/RabDetail.tsx`, `src/data/types.ts`, `src/ui/context.tsx`)**: Menambahkan tombol **"Buat penawaran"** di bar aksi `RabDetail` dan modal Ekspor, mengirim item BOQ lengkap beserta `volume` dan `paket` ke `host.onCreateQuotation` dengan toast status.
- **Perbaikan Interaksi Editor Denah (`src/ui/screens/LayoutEditor.tsx`)**: Handle resize dan vertex dirender pada layer teratas setelah `rooms.map`, `handlePointerUp` memakai `applySnap`, skala pan proporsional terhadap rasio `viewBox`, dan tombol `Escape` membatalkan drag / melepas mode sudut atau seleksi.
- **Pengujian (`src/ui/auditFixes.test.tsx`)**: Menambahkan tes regresi untuk fallback IndexedDB, impor AHSP terverifikasi parsial/lengkap, dan trigger `Buat penawaran`.

