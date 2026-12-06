# Indeks Kemahalan Konstruksi (IKK) BPS 2025 — Status: `TERSEDIA (TERVERIFIKASI)`

- **Publikasi sumber**: *Indeks Kemahalan Konstruksi Provinsi dan Kabupaten/Kota 2025* (BPS, No. Katalog `7102025`, No. Publikasi `06200.25020`, rilis 1 Oktober 2025).
- **URL resmi**: https://www.bps.go.id/id/publication/2025/10/01/935f3f46173c68d21b6c5126/indeks-kemahalan-konstruksi-provinsi-dan-kabupaten-kota-2025.html
- **SHA-256 berkas PDF sumber**: `db0c63f263869a84c7d9a649082d366f88ccb042c82151e9766b17d4d649ec04` *(berkas PDF 30,5 MB diunduh pemilik & tidak di-commit ke git karena melebihi batas 10 MB; hasil ekstraksi terstruktur disimpan sebagai JSON).*
- **Hasil ekstraksi (`ekstrak-ikk.ts`)**:
  - **`data/harga/ikk/ikk-2025.json`**: **38 provinsi** (Tabel 4, kode 2 digit) + **514 kabupaten/kota** (Tabel 5–42, kode 4 digit) = **552 entri**.
  - **Metadata verifikasi**: `data/harga/ikk/ikk-2025.meta.json`.
  - **Verifikasi**: jalankan `npx tsx modul-rab-arena/scripts/harga/ekstrak-ikk.ts --check` (`IKK_CHECK_OK provinces=38 regencies=514 total=552`).
- **Penggunaan di Engine & Supabase**:
  - Mengaktifkan jalur resolusi prioritas ke-5 (`referensi nasional terbit × IKK BPS 2025 / 100`) di `priceResolver.ts` & `referensi-nasional.ts`.
  - Disinkronkan ke tabel Supabase `rab_region_index` (tahun `2025`).
