# LAPORAN-FASE-D — Log Kemajuan & Keputusan Otonom Orkestrator Fase D

**Repo Kerja:** `hanifrullyantp/monefyi` (worktree terisolasi, base `origin/main` `277ff943`)  
**Branch Aktif:** `feat/fase-d-orchestrator-plans`  
**Prinsip Keras:** Membangun fitur Orkestrator Rencana Perbaikan & Mesin Pemeriksa Bisnis di dalam aplikasi Froyek tanpa mengeksekusi perbaikan pada data bisnis riil organisasi `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`). Pengujian hanya memakai fixture, transaksi SQL ber-`ROLLBACK`, data demo, atau org uji sintetis.

---

## Ringkasan Status Sub-Fase D0–D9

| Tahap | Status | Deskripsi & Evidensi |
|---|---|---|
| **D0** | ✅ SELESAI | Audit read-only `information_schema` (`129` tabel), baseline row-count `Intero` (`072144fe-...`), inventaris jalur agen, dan penulisan [`docs/agent/D-DESAIN.md`](D-DESAIN.md). |
| **D1** | ✅ SELESAI | Migrasi aditif `20261207100000_d1_agent_orchestrator_tables.sql` + `20261207100500_d1_limitations_strict_org_rls.sql` (7 tabel baru + `session_id`/`mode` di `planner_agent_chat_messages`) + rollback script diterapkan ke `zzwqfmdyncxbolestkqp`. Realtime aktif untuk `planner_agent_notices`, `planner_agent_plans`, `planner_agent_plan_steps`, `planner_agent_plan_events`. Uji SQL RLS dalam transaksi rollback lulus (`D1_RLS_ROLLBACK_PASS`: `anon` ditolak, lintas-org `0` baris, outsider `0` baris, `0` baris residu) & `get_advisors(security)` = `0` ERROR & `0` lints di 7 tabel baru. |
| **D2** | ✅ SELESAI | `agent-core/src/businessAuditor.ts` disinkronkan (`node scripts/sync-agent-shared.mjs --check` = `SYNC_AGENT_SHARED_OK files=61`), mencakup 6 domain + Pengamat Terbuka + Skor Kerapian Bisnis + Pemicu Notifikasi 0-LLM. `vitest run src/lib/businessAuditor.test.ts` (`4/4` lulus) + `tsc --noEmit` (`0` error). |
| **D3** | ✅ SELESAI | `agent-core/src/planOrchestrator.ts` (sync `64` file), `planner-ai-proxy` v15 (`action:"quota"`), `planner-agent-run` v31 (`session_id` persisten di `dry_run` & `execute`), `planner-agent-plan` v1 (`scan_only`, `snooze_notice`, `start_plan`, `continue_plan`, `revise_step`, `revise_plan`), `planner-agent-execute-plan` v1 (`approve_batch`, `reject_step`, `execute_batch`, `undo_step`, `review_limitation`) semuanya **`ACTIVE` & `verify_jwt: true`**. `planOrchestrator.test.ts` + `tsc --noEmit` lulus. |
| **D4** | ⏳ BERJALAN | Kartu Dashboard `Notifikasi AI` (6 status + meter kuota), kartu `Rencana Orkestrator`, Popup Agen 7 tab + Kanban aman. |
| **D5** | ⏳ BELUM | Halaman Rencana (`?tab=home&view=rencana&plan=<id>`): analisa lengkap, persetujuan per langkah/batch, Setujui dengan arahan + memori koreksi, revisi `parent_plan_id`, tombol Jalankan. |
| **D6** | ⏳ PARSIAL | Backend `planner-agent-execute-plan` v1 (`ACTIVE`) selesai & diuji pure engine; UI Halaman Perbaikan (`?tab=home&view=perbaikan&plan=<id>`) + Undo & Riwayat Rencana segera dibangun. |
| **D7** | ⏳ BELUM | Antrean Keluhan Sistem + Chat Multi-Sesi (cari, pin, arsip, scope konteks, ringkasan bergulir, fork, highlight `"Kirim ke chat"`, chip `@proyek`/`#temuan`/`/perintah`, kartu rencana sinkron, persisten saat ganti tab/`dry_run`). |
| **D8** | ⏳ BELUM | Studi Kecukupan 5 Model OpenRouter `:free` berbasis bukti pada fixture & rekomendasi model berbayar minimal (tanpa switch otomatis). |
| **D9** | ⏳ BELUM | Verifikasi Playwright 1280px & 380px Light+Dark, tab Developer Admin `Agen AI` + `sync-readiness.mjs --check`, Audit Independen, single deploy ke `origin/main`, & `LAPORAN-AKHIR-AGEN-D.md`. |

---

## Log Keputusan Otonom

1. **D0 — Pemilihan Pola Route Query Parameter (`/app?tab=home&view=rencana|perbaikan|chat&plan=<id>`):**
   - *Konteks:* Aplikasi utama memakai `AppLayout` + URL `?tab=home` dengan `Dashboard.tsx` sebagai pusat HQ Kantor AI (hasil C1–C8), menjaga tema `froyek.hq.theme.v2` (default Light AA) dan state `AppStore` (`projects`, `tenant`, `isDemoMode`) tanpa reload penuh.
   - *Opsi:* (a) Tambah top-level React Router path `/app/rencana/:id` dan `/app/perbaikan/:id`, vs (b) Gunakan pola `?tab=home&view=rencana&plan=<id>` dan `?tab=home&view=perbaikan&plan=<id>` di dalam shell `Dashboard.tsx`.
   - *Pilihan:* Opsi (b) query parameter `view` + `plan` / `session` di dalam `/app?tab=home`.
   - *Alasan:* Menjaga 100% konsistensi tema default Light, drawer agen, toast stack, fallback redirect `/app/kantor-agen/*`, serta memudahkan navigasi cepat antara Ringkasan, Chat Multi-Sesi, Rencana, dan Perbaikan di desktop maupun mobile 380px.

2. **D0/D2 — Single Source of Truth `agent-core/src/businessAuditor.ts` Self-Contained:**
   - *Konteks:* Mesin pemeriksa bisnis dipakai bersama oleh Edge Function Deno (`supabase/functions/planner-agent-plan`, `planner-agent-execute-plan`), runner evaluasi Node/Vitest, dan simulator UI demo di browser.
   - *Opsi:* (a) Tulis detektor terpisah di Edge Function dan frontend, vs (b) Tempatkan modul TypeScript murni tanpa ketergantungan Node/DOM di `agent-core/src/businessAuditor.ts` dan daftarkan di `scripts/sync-agent-shared.mjs`.
   - *Pilihan:* Opsi (b).
   - *Alasan:* Menjamin nol drift rumus Skor Kerapian Bisnis, ambang notifikasi, maupun daftar detektor antara server produksi, uji unit Vitest, dan mode Demo.

3. **D1 — Isolasi RLS Ketat `planner_agent_limitations` (Penutupan Temuan Uji Rollback):**
   - *Konteks:* Uji RLS transaksi rollback mendeteksi bahwa klausul `OR public.is_platform_admin()` pada `planner_agent_limitations` menyebabkan akun `authenticated` milik pemilik Intero (yang kebetulan juga platform admin) dapat membaca baris org sintetis lain.
   - *Opsi:* (a) Pertahankan `is_platform_admin()` di policy tabel, vs (b) Perketat `planner_agent_limitations` memakai `public.is_org_member(org_id, 'worker'/'manager')` lewat `20261207100500_d1_limitations_strict_org_rls.sql` dan salurkan tinjauan lintas-org Developer Admin melalui Edge Function `service_role` bila perlu.
   - *Pilihan:* Opsi (b).
   - *Alasan:* Isolasi antar-organisasi pada seluruh 7 tabel baru (`findings`, `plans`, `notices`, `plan_steps`, `plan_events`, `limitations`, `chat_sessions`) kini terjamin 100% (`0` baris lintas-org, `D1_RLS_ROLLBACK_PASS`).

4. **D2 — Rumus Penalti Diminishing-Return per Detektor (`1 / sqrt(k)`, batas 32/detektor) & Status Domain `perlu_data`:**
   - *Konteks:* Pada org seperti `Intero` (767 realisasi, 56 piutang, 0 purchasing, 0 CS), puluhan/ratusan temuan dengan pola identik bisa langsung membuat skor 0 jika dijumlah linear, sementara domain Purchasing/CS yang memang masih kosong (`0` baris) dapat mendistorsi rata-rata.
   - *Opsi:* (a) Penjumlahan linear seluruh temuan dan menganggap domain kosong bernilai 100, vs (b) Gunakan diminishing return `1/sqrt(k)` (cap `32` per detektor) dengan faktor dampak rupiah + umur, serta tandai domain tanpa data sebagai `perlu_data` yang bobotnya direnormalisasi ke domain aktif.
   - *Pilihan:* Opsi (b).
   - *Alasan:* Skor Kerapian Bisnis tetap jujur dan sensitif untuk melacak perbaikan bertahap per proyek/detektor.
