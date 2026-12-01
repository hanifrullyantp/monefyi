# Changelog — `modul-rab-arena`

## 2026-12-01 — Perbaikan Audit Keterhubungan & Pengalaman Kontraktor
- **Persistensi & Fallback (`src/ui/context.tsx`)**: Jika `host.loadPersistedState()` mengembalikan `null` atau gagal, hidrasi jatuh kembali ke `projectRepository.load()` (IndexedDB) agar data proyek tidak hilang saat refresh; kegagalan sync host pada debounce save tercatat lewat `console.warn` tanpa menimpa UI.
- **Jembatan Katalog AHSP SE 47/2026 (`src/ui/context.tsx`, `src/ui/Shell.tsx`)**: Sinkronisasi kontrak `rab_ahsp_catalog_v1` dan `rab_ahsp_verified_v1` menerapkan `analisis` + `workItems` terverifikasi (serta komponen aditif), mendengar perubahan `storage`/`focus`, menonaktifkan `sampleMode` otomatis ketika 100% katalog terverifikasi, dan menambah pintasan `Verifikasi AHSP SE 47/2026` di Menu modul.
- **Fitur "Buat Penawaran" (`src/ui/screens/RabDetail.tsx`, `src/data/types.ts`, `src/ui/context.tsx`)**: Menambahkan tombol **"Buat penawaran"** di bar aksi `RabDetail` dan modal Ekspor, mengirim item BOQ lengkap beserta `volume` dan `paket` ke `host.onCreateQuotation` dengan toast status.
- **Perbaikan Interaksi Editor Denah (`src/ui/screens/LayoutEditor.tsx`)**: Handle resize dan vertex dirender pada layer teratas setelah `rooms.map`, `handlePointerUp` memakai `applySnap`, skala pan proporsional terhadap rasio `viewBox`, dan tombol `Escape` membatalkan drag / melepas mode sudut atau seleksi.
- **Pengujian (`src/ui/auditFixes.test.tsx`)**: Menambahkan tes regresi untuk fallback IndexedDB, impor AHSP terverifikasi parsial/lengkap, dan trigger `Buat penawaran`.

