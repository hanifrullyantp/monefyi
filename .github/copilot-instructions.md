# GitHub Copilot & Coding Agent Instructions — Froyek (`monefyi`)

Seluruh agent wajib mengikuti protokol di [`AGENTS.md`](../AGENTS.md):

1. **Read-First:** Baca `data/readiness/froyek-readiness.json` dan dokumen modul relevan pada `docs/readiness/modules/*.md` sebelum mengubah kode.
2. **Ekspansi Dinamis:** Jika membuat fitur di luar modul `01..07`, koneksi baru antar fitur, atau dokumen `.md` baru, tambahkan ke `modules[]`, `relations[]`, dan `contextualDocs[]` di `data/readiness/froyek-readiness.json`.
3. **Honest Update & Sync:** Perbarui skor dan item secara jujur (item lokal yang belum dideploy tetap masuk `remainingItems`), lalu wajib jalankan `node scripts/sync-readiness.mjs && node scripts/sync-readiness.mjs --check` sebelum commit/PR (diperiksa oleh CI `docs-gate.yml`).

