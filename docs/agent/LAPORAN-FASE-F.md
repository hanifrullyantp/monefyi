# LAPORAN FASE F — Model "Pekerjaan AI" Terpadu, Daftar 7 Agen Resmi & Bahasa Manusia

**Mulai:** 2026-12-08  
**Selesai:** 2026-12-08  
**Branch:** `feat/fase-f-pekerjaan-ai` (dari `origin/main` `9884bd35`)  
**Status Akhir:** F0–F10 Selesai Terverifikasi (`0` mutasi bisnis `Intero`; Skor Modul `08` dijaga jujur **`82/100 SIAP_TERBATAS`**)

---

## Log Progres per Sub-Fase

| Sub-Fase | Status | Ringkasan Hasil & Evidensi |
|---|---|---|
| **F0** | ✅ SELESAI | Worktree terisolasi `scratch/fase-f`, audit seluruh layar & komponen baseline, 8 screenshot awal di [`docs/agent/uji/screenshots/f/awal/`](uji/screenshots/f/awal/) (`0` error konsol, `0` page error, `0` horizontal overflow), verifikasi akar masalah 10x `minta_update_progres_lapangan` pada data live `Intero`, dan penyusunan [`docs/agent/F-PETA-LAYAR.md`](F-PETA-LAYAR.md). |
| **F1** | ✅ SELESAI | Registri Resmi 7 Agen ([`agent-core/src/officialAgents.ts`](../../agent-core/src/officialAgents.ts), `sync-agent-shared` `70` file), migrasi SQL aditif [`20261208120000_f1_work_items_read_model.sql`](../../my-supabase-project/supabase/migrations/20261208120000_f1_work_items_read_model.sql) (+ rollback, view `public.planner_v_agent_work_items` `security_invoker=true`, `anon=false`, `get_advisors` `0 ERROR`, read-only `Intero`: `5` inbox finance / `1` notice manager / `10` task project), kamus bahasa manusia [`workItemLabels.ts`](../../apps/web/src/lib/agent/workItemLabels.ts), dan [`workItemsService.ts`](../../apps/web/src/services/workItemsService.ts) (`workItems.test.ts` `8/8` lulus). |
| **F2–F3** | ✅ SELESAI | Pembaruan [`futuristicAdapter.ts`](../../apps/web/src/lib/dashboard/futuristicAdapter.ts), [`useAgentOffice.ts`](../../apps/web/src/hooks/useAgentOffice.ts), [`AtomOffice.tsx`](../../apps/web/src/components/dashboard/futuristic/AtomOffice.tsx), dan [`AtomOffice3d.tsx`](../../apps/web/src/components/dashboard/futuristic/AtomOffice3d.tsx) memakai 7 agen resmi (cincin progres, badge sudut deterministik, `Estimator: Belum aktif`, `reduced-motion`), serta panel tunggal [`AgentOfficePanel.tsx`](../../apps/web/src/components/dashboard/agent/AgentOfficePanel.tsx) (6 blok bersih + `<details>` `"Detail teknis"`). |
| **F4–F5** | ✅ SELESAI | Upgrade `AgentDrawer` di [`Overlays.tsx`](../../apps/web/src/components/dashboard/futuristic/Overlays.tsx) (2 tab `01 Rencana` Kanban 5 status & `02 Proses` garis waktu, badge `LIVE` jujur hanya saat `!demoActive && realtimeConnected && active` via [`useAgentPlans.ts`](../../apps/web/src/hooks/useAgentPlans.ts)), dan modal terpadu [`WorkItemDetailModal.tsx`](../../apps/web/src/components/dashboard/agent/WorkItemDetailModal.tsx) (5 pilihan pemilik + perluasan grup tugas berulang + `<details>` teknis). |
| **F6–F8** | ✅ SELESAI | Pembersihan jargon Beranda & tanggal (`HeroSection.tsx`, `Workspace.tsx`, `OrchestratorPlanCard.tsx`, `OrchestratorPlanPage.tsx`, `Dashboard.tsx`), perapian FAB `CustomerSupportWidget.tsx` (`"Bantuan CS (Mbak Esti)"`), Chat AI berkonteks layar + pemilih agen + pil saran cepat + kartu konfirmasi `perintah_pemilik` (`KantorAiChatPanel.tsx`, `FroyekAiChatModal.tsx`), serta penyatuan `/app/kantor-agen` (`AppShell.tsx` → `AgentOfficePage.tsx` memakai komponen Dashboard) dan penghapusan kode mati (`AgentDetailModal.tsx`, `AgentOfficeAtomCanvas.tsx`). |
| **F9** | ✅ SELESAI | `160/160` suite Vitest penuh pasca integrasi Fase E (`1080/1080` tes lulus dengan `--testTimeout=15000`, termasuk `workItems.test.ts` `8/8`, `faseETruth.test.ts` `7/7`, & `AdminAgentAiPanel.test.ts` `2/2`), `tsc --noEmit` (`0` error), 3 putaran Playwright Chrome (`1280x800` & `380x812` Light/Dark, 11 screenshot akhir di [`docs/agent/uji/screenshots/f/akhir/`](uji/screenshots/f/akhir/), laporan [`f9-browser-report.json`](uji/f9-browser-report.json) `6/6` check `true`, `0` overflow, `0` error), & Penguji Awam Putaran 3 **`KESAN_UMUM: PUAS`**. |
| **F10** | ✅ SELESAI | Pembaruan [`AdminAgentAiPanel.tsx`](../../apps/web/src/components/admin/AdminAgentAiPanel.tsx) (F0–F10 + Fase E + Registri Resmi 7 Agen), pembaruan ledger Modul `08` (`82/100 SIAP_TERBATAS`, `08-R6` & `08-R8` terbuka), `sync-agent-shared --check` (`70` file), `sync-readiness --check` (`81/100`), `docs-gate-check` (`PASS`), `ux-jargon-lint` (`7` file, `0` pelanggaran), build Vite produksi bersih tanpa `VITE_DEV_DEMO_AUTH` (`3751` modul, `dist/index.html 15,803.80 kB`), Audit Independen (`VERDICT: PASS`), & `LAPORAN-AKHIR-AGEN-F.md`. |

---

## Catatan Keputusan Otonom Orchestrator

1. **F0 — Strategi Branching di Atas `origin/main` (`9884bd35`) & Penyelarasan Fase E:**
   - *Konteks:* Branch sibling `feat/fase-e-kebenaran-dan-panduan` belum digabungkan ke `origin/main`, sementara sebagian kolom E1 sudah aktif di Supabase produksi.
   - *Opsi:* (a) Menyalin mentah seluruh perubahan Fase E, vs (b) Membuat branch bersih dari `origin/main`, menyelaraskan `impact_kind` & status `'tertunda'`, tanpa menduplikasi halaman E.
   - *Pilihan:* Opsi (b).
   - *Alasan:* Menjaga riwayat bersih, menghindari konflik paralel dengan `ux-workspace`, dan menjamin migrasi F1 100% idempoten.

2. **F0 — Pemisahan `CustomerSupportWidget` ("Mbak Esti") vs Chat Utama Agen AI:**
   - *Konteks:* Ada tombol apung CS dan tombol utama Chat AI yang berisiko membingungkan awam atau menutupi kartu di layar HP.
   - *Pilihan:* Mempertahankan `CustomerSupportWidget` khusus sebagai `"Bantuan CS (Mbak Esti)"` dan menyembunyikan FAB tersebut di rute mobile Monitor & `/app/kantor-agen` agar daftar pekerjaan AI tidak tertutup.

3. **F1 — Penamaan `workItemsService.ts` (Plural) & Read-Model Non-Destruktif (`planner_v_agent_work_items`):**
   - *Konteks:* `services/workItemService.ts` (singular) sudah dipakai oleh Gantt/progres proyek; sementara 5 tabel artefak agen sebelumnya terpisah (`findings`, `notices`, `plan_steps`, `inbox`, `tasks`).
   - *Pilihan:* Membuat `workItemsService.ts` (plural) untuk Pekerjaan AI + view SQL `planner_v_agent_work_items` (`security_invoker=true`, `anon` dicabut) tanpa membongkar tabel produksi.
   - *Alasan:* Nol tabrakan simbol, kompatibel penuh dengan semua fitur yang ada, dan RLS mengikuti anggota organisasi.

4. **F1–F2 — Pengelompokan 10x Tugas Berulang `Intero` di Layer Presentasi (0 Mutasi `Intero`):**
   - *Konteks:* `Intero` memiliki 10 baris `planner_agent_tasks` (`minta_update_progres_lapangan`) tanpa `payload.title`.
   - *Pilihan:* Menormalkan judul lewat `payload.item_name` dan mengelompokkan item kembar di `groupRepeatedWorkItems` di client (`workItemsService.ts`) tanpa mengubah 1 baris pun di database `Intero`.

5. **F4 — Kejujuran Badge `LIVE` di `AgentDrawer`:**
   - *Konteks:* Sebelumnya badge `LIVE` tampil statis walaupun di Mode Demo atau saat WebSocket Realtime terputus.
   - *Pilihan:* Menambahkan state `realtimeConnected` di `useAgentPlans.ts` dan hanya merender badge `LIVE` bila `!demoActive && realtimeConnected && systemActive`.

6. **F9 — 3 Putaran Perbaikan dari Inspeksi Visual & Penguji Awam:**
   - *Konteks:* Putaran 1 & 2 menemukan token mentah (`tenggat_terlewat`, `open`, `evidence_refs`), nama agen tidak seragam, FAB mobile menutupi kartu, header HP terpotong `"PUSA..."`, KPI `"butuh keputu..."`, dan sidebar kiri Chat modal tampak kosong saat scroll.
   - *Pilihan:* Menambahkan `sanitizeOwnerText` + humanizer di `workItemLabels.ts`, memperbaiki FAB mobile, menyembunyikan pill redundan `Demo` pada `<640px`, meringkas sub-teks KPI ke `"Perlu izin Anda"`, dan menutup sidebar kiri default saat `hideSideWidgets={true}` (+ `self-start`). Ketiganya terverifikasi langsung via screenshot Putaran 3 dan meraih **`KESAN_UMUM: PUAS`**.
