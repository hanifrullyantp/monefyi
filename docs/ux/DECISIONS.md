# DECISIONS — Keputusan Arsitektur & Produk (Program UX Froyek)

| ID | Keputusan | Konteks | Pilihan Diambil | Alasan & Konservatisme |
|---|---|---|---|---|
| **D-UX-01** | Basis branch kerja terisolasi | Checkout utama sedang di `feat/finance-v2-k0-k3-release`; Dashboard terbaru ada di `origin/main` (`9fdd23ff`). | Worktree baru dari `origin/main` dengan branch berurutan `ux/P{n}-T{x}-...`. | Nol risiko menimpa worktree lain dan mudah di-rollback per PR. |
| **D-UX-02** | Pengujian UI browser & mutasi hanya pada Demo/Fixture lokal | Aturan keras melarang mutasi pada Supabase LIVE dan melarang membuka data pelanggan nyata di screenshot repo. | Semua screenshot Playwright & alur uji T1–T8 dijalankan pada preview terisolasi `VITE_DEV_DEMO_AUTH=true` dengan data demo/fixture tersamarkan. | Nol risiko menyentuh data live dan bebas kebocoran PII. |
| **D-UX-03** | Tidak menyentuh jalur tulis keuangan & engine RAB | `docs/finance/PROGRESS.md` berstatus `DONE`; aturan melarang mengubah jalur tulis keuangan dan modul RAB. | Angka keuangan hanya dibaca melalui `MetricRegistry` + adapter `hqAgentOfficeService.ts` / `projectFinanceService.ts` (`read-only`). | Aman dari regresi akuntansi F0–K3 & RAB-92. |
| **D-UX-04** | Perapian data bebas `DELETE` dengan snapshot & Undo penuh | Aturan keras mewajibkan tidak ada penghapusan, seluruh perubahan bisa di-undo, dan didahului dry-run. | Setiap perbaikan data lama di `dataCleanupEngine.ts` menyimpan `beforeSnapshot`/`afterSnapshot` serta tidak pernah memanggil operasi hapus. | Dapat dibatalkan 100% jika pemilik berubah pikiran. |
