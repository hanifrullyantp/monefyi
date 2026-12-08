# LAPORAN FASE G — Chat AI sebagai Pusat Tunggal Kerja AI (Preview Lokal)

**Mulai:** 2026-12-08  
**Branch:** `feat/fase-g-chat-pusat` (dari `origin/main` `6dcef230`, **Preview Lokal — Belum Push / Belum Deploy ke Produksi**)  
**Status Saat Ini:** **G0–G9 Selesai Terverifikasi di Preview Lokal** (Modul `08` jujur tetap `82/100` `SIAP_TERBATAS`; `0` mutasi bisnis pada `Intero`).

---

## Log Progres per Sub-Fase

| Sub-Fase | Status | Ringkasan Hasil & Evidensi |
|---|---|---|
| **G0** | ✅ SELESAI | Audit `G-AUDIT-CHAT.md` (5 penyebab riwayat chat hilang, skema DB chat, inventaris KB CS & `14` tool), + 4 screenshot baseline [`docs/agent/uji/screenshots/g/awal/`](uji/screenshots/g/awal/). |
| **G1** | ✅ SELESAI | Migrasi SQL lokal `20261208210000_g1_chat_sessions_and_blocks.sql` (+ rollback), `chatBlocks.ts`, `chatWorkspaceService.ts`, `chatWorkspaceStore.ts` (Zustand + `localStorage` + cross-tab sync + soft-delete 30 hari + scroll restore). |
| **G4** | ✅ SELESAI | Generator KB terpadu GM+CS `scripts/sync-app-knowledge.mjs --check` (`14` topik resmi) + `agent-core/src/appKnowledgeSearch.ts` (sync `76` file via `sync-agent-shared.mjs --check`) + integrasi `customerSupportService.ts`. |
| **G3** | ✅ SELESAI | `pageContextRegistry.ts`, `openChat.ts`, & `chatMentionSearchService.ts` (`@` 8 tipe entitas ber-isolasi `orgId`, `/` `/catat`, `/scan`, `/foto`, `/baru`, disambiguasi Home vs Estimator vs Proyek vs Detail Proyek). |
| **G5–G6** | ✅ SELESAI | `20261208210500_g6_health_snapshots_and_flags.sql` (+ rollback), `businessHealthSnapshotService.ts` (`SAFE_AUTO_APPROVE_ACTION_TYPES` 5 aksi non-uang, `isEligibleForAlwaysApprove` memblokir uang/irreversible/29 intent terlarang), `chatCommandEngine.ts` (handler deterministik kas SVG, tabel piutang CSV, kartu proyek, `Scan -> Perbaiki -> Rescan -> Undo`, mode baca-saja, anti prompt-injection). |
| **G2 & G7** | ✅ SELESAI | 5 komponen chat UI (`components/chat/*`), `ChatPage.tsx` (`/app/chat`, `/app/chat/:sessionId`), `FroyekAiChatModal.tsx`, `BusinessHealthSummaryCard.tsx`, `uiFeatureFlags.ts` + `G-DITAHAN.md` (6 UI lama default `false`), penyatuan tombol `Layout.tsx` & penutupan duplikat FAB `CustomerSupportWidget.tsx` di dalam `/app/*`. |
| **G8** | ✅ SELESAI | `faseGChatCore.test.ts` (termasuk tolok ukur 20 pertanyaan KB: 100% akurat, 0 halusinasi), Playwright 7/7 skenario awam (`1280×800` Terang/Gelap & `380×812` Mobile, `0` error, `0` overflow), **Penguji Awam Putaran 2 `PUAS`**, & `g8-model-adequacy.json` (`MENUNGGU_SESI_PEMILIK` untuk live OpenRouter). |
| **G9** | ✅ SELESAI | `AdminAgentAiPanel.tsx` (+ test) dengan saklar flag G7 & freshness KB, update `froyek-readiness.json` (`08-D25` Preview Lokal, `82/100 SIAP_TERBATAS`), `08-agen-manajer-otonom.md`, `CHANGELOG.md`, `LAPORAN-AKHIR-AGEN-G.md`, semua gerbang skrip/build/Audit Independen, serta server preview lokal aktif pada port `4177`. |

---

## Catatan Keputusan Otonom Orchestrator

1. **Basis di Atas `origin/main` (`6dcef230`) dengan Fase E & F:** Menahan 6 permukaan UI lama lewat `uiFeatureFlags.ts` (`default = false`) tanpa menghapus kode, sambil mengalihkan seluruh pengalaman pengguna ke satu pintu Chat AI (`/app/chat` & modal).
2. **Eksekusi Lokal Tanpa Deploy Produksi:** Sesuai arahan pemilik (*"tidak perlu dideploy. masukkan ke preview lokal dulu"*), tidak ada push ke `origin/main`, tidak ada deploy Vercel, tidak ada migrasi Supabase jarak jauh yang dijalankan, dan tidak ada mutasi apa pun pada data organisasi `Intero`.
3. **Perbaikan Visual Hasil Penguji Awam Putaran 1 → Putaran 2 (`PUAS`):** Memperbaiki kontras mode gelap Chrome layout (`index.css` `@custom-variant dark (&:is(.dark, .dark *))` + scoping `html:not(.dark)` + `.dark .shell-sidebar/.shell-header`), memberi ruang ekstra di atas `BottomNav` pada `/app/chat` mobile (`380×812`), menaikkan kartu `Scan & perbaiki`, memindahkan `ToastHost` ke kanan atas, serta mengganti istilah teknis `position/phone`/`FROYEK COMMAND OS` ke bahasa Indonesia awam.
