# CLAUDE.md

Lihat dan patuhi seluruh protokol di [`AGENTS.md`](./AGENTS.md) dan [`docs/readiness/README.md`](./docs/readiness/README.md).

## 1. Langkah 0 (Read-First Sebelum Coding / Planning)
Setiap memulai tugas di chat baru, **WAJIB baca dahulu**:
- `data/readiness/froyek-readiness.json` (status skor, relasi antar-modul, dan blocker aktif)
- Dokumen modul terkait di `docs/readiness/modules/01-*.md` s.d. `07-*.md` beserta dokumen kontekstualnya (`contextualDocs`).

## 2. Langkah Penutup (Update + Ekspansi Dinamis + Sync)
Setelah kode terverifikasi (`typecheck`, `vitest`, `build`):
1. Jika ada modul baru, hubungan antar-modul baru (`relations[]`), atau dokumen `.md` baru (`contextualDocs[]`), daftarkan semuanya di `data/readiness/froyek-readiness.json` + buat dokumen modulnya.
2. Perbarui `docs/readiness/modules/XX-*.md` dan `data/readiness/froyek-readiness.json` secara jujur (kode/migrasi lokal yang belum dideploy tetap berada di `remainingItems`).
3. Jalankan `node scripts/sync-readiness.mjs && node scripts/sync-readiness.mjs --check` agar Admin Dashboard (`/admin` tab **Helicopter & Kesiapan** dan `froyek.com/admin/readiness`) beserta Viewer Dokumen dan Diagram Alur ter-update otomatis.
