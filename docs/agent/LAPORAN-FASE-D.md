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
| **D3** | ✅ SELESAI | `agent-core/src/planOrchestrator.ts` (sync `67` file), `planner-ai-proxy` v15 (`action:"quota"`), `planner-agent-run` v31 (`session_id` persisten di `dry_run` & `execute`), `planner-agent-plan` **v2** (`scan_only`, `snooze_notice`, `start_plan`, `continue_plan`, `revise_step` dengan penjagaan `owner` pada langkah kritis, `revise_plan`), `planner-agent-execute-plan` **v3** (`approve_batch`, `reject_step`, `execute_batch`, `pause`/`resume`/`cancel`, `undo_step` 7 hari, `review_limitation`, validasi skema `tasks/inbox` & alias `paused_agents`) semuanya **`ACTIVE` & `verify_jwt: true`**. `planOrchestrator.test.ts` + `tsc --noEmit` lulus. |
| **D4** | ✅ SELESAI | Kartu Dashboard `Notifikasi AI` (6 status + meter kuota OpenRouter `snake_case`/`camelCase`), kartu `Rencana Orkestrator`, `AgentDetailModal` 7 tab + Kanban aman (`validateKanbanTransition`, langkah kritis khusus `owner`) + Jeda persisten + mobile full-sheet. |
| **D5** | ✅ SELESAI | Halaman Rencana (`?tab=home&view=rencana&plan=<id>`): skor domain sebelum→sesudah, Peta Akar Masalah + `"Kirim ke chat"`, urutan dependensi, `"Yang Tidak Disentuh Agen"`, klasifikasi `A/B/C/D`, setujui batch/langkah, edit arahan + memori koreksi, revisi `parent_plan_id` v2+, & tombol Jalankan. |
| **D6** | ✅ SELESAI | `planner-agent-execute-plan` **v3** (`ACTIVE`, `verify_jwt: true`) + UI Halaman Perbaikan (`?tab=home&view=perbaikan&plan=<id>`) dengan Undo 1-klik (`planner_reversible_actions`), Log Progres, & Riwayat Rencana. |
| **D7** | ✅ SELESAI | Antrean Keluhan Sistem (Kelas D) + Chat Multi-Sesi Persisten (`agentChatSessionService.ts`, `KantorAiChatPanel.tsx`, `useAgentOffice.ts`): sidebar sesi, cari/pin/ubah judul/arsip tanpa hapus, ringkasan bergulir, fork sesi, chip `@`/`#`/`/`, kutipan teks, kartu rencana sinkron, serta riwayat persisten lintas ganti view & mode `dry_run`. |
| **D8** | ✅ SELESAI | Studi Kecukupan 5 Model `:free` (`agent-core/src/faseDModelStudy.ts`, `docs/agent/uji/d8-model-study.json`) + cek live `https://openrouter.ai/api/v1/models`: 4/5 `:free` aktif, `baidu/ernie-5.5-flash-preview:free` kehilangan sufiks `:free` di katalog publik, primer `:free` = `particle-ai/particle-1:free`, & rekomendasi upgrade berbayar minimal = `google/gemini-2.5-flash-lite` (`$0.10/$0.40`/1M, `autoSwitchOrgModel: false`). DB mencatat kunci `sk-...c401` tersimpan, sehingga live benchmark berstatus `MENUNGGU_SESI_PEMILIK` (`$0.0000`). |
| **D9** | ✅ SELESAI | Playwright D9 **10 screenshot** (`1280×800` & `380×812` Light/Dark, `0` overflow, `0` `pageErrors`), perbaikan layout mobile `NotificationAiCard` & `<select>` `OrchestratorPlanPage` + kontras gelap, panel Developer Admin `Agen AI` (`AdminAgentAiPanel.tsx`), **`40/40` Vitest (`336/336` tes)**, `tsc --noEmit` (`0` error), build Vite produksi (`3710` modul, tanpa Demo Auth), kalibrasi jujur Modul `08` (`79 → 82/100` `SIAP_TERBATAS`), Audit Independen Ronde 3 **`VERDICT: PASS` (`0 CRITICAL / 0 HIGH / 0 MEDIUM / 0 LOW`)**, & `LAPORAN-AKHIR-AGEN-D.md`. |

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
   - *Alasan:* Uji SQL RLS (`D1_RLS_ROLLBACK_PASS`, `0` baris residu) & `get_advisors` (`0` ERROR); skrip rollback D1 ditempatkan di lokasi standar [`my-supabase-project/supabase/rollbacks/`](../../my-supabase-project/supabase/rollbacks/) (`20261207100000` & `20261207100500`).

4. **D2 — Rumus Penalti Diminishing-Return per Detektor (`1 / sqrt(k)`, batas 32/detektor) & Status Domain `perlu_data`:**
   - *Konteks:* Pada org seperti `Intero` (767 realisasi, 56 piutang, 0 purchasing, 0 CS), puluhan/ratusan temuan dengan pola identik bisa langsung membuat skor 0 jika dijumlah linear, sementara domain Purchasing/CS yang memang masih kosong (`0` baris) dapat mendistorsi rata-rata.
   - *Opsi:* (a) Penjumlahan linear seluruh temuan dan menganggap domain kosong bernilai 100, vs (b) Gunakan diminishing return `1/sqrt(k)` (cap `32` per detektor) dengan faktor dampak rupiah + umur, serta tandai domain tanpa data sebagai `perlu_data` yang bobotnya direnormalisasi ke domain aktif.
   - *Pilihan:* Opsi (b).
   - *Alasan:* Skor Kerapian Bisnis tetap jujur dan sensitif untuk melacak perbaikan bertahap per proyek/detektor.

5. **D4–D7 — Sinkronisasi Realtime 4 Tabel + Polling Fallback 3 Detik & Arsip Chat Tanpa Hapus:**
   - *Konteks:* Pemilik berpindah-pindah antar tab `Ringkasan`, `Rencana`, `Perbaikan`, dan `Chat AI`; penyusunan rencana atau eksekusi bisa memakan beberapa detik, sementara penghapusan permanen riwayat chat berisiko menghilangkan jejak audit.
   - *Pilihan:* Menggabungkan Supabase Realtime (`planner_agent_notices`, `plans`, `plan_steps`, `plan_events`) dengan polling 3 detik khusus saat status `menyusun`/`berjalan`, serta menyediakan **Arsip** (`is_archived = true`) sebagai pengganti tombol hapus di `KantorAiChatPanel`.

6. **D8 — Transparansi Katalog OpenRouter (`baidu/ernie-5.5-flash-preview:free`) & Status Kunci `sk-...c401`:**
   - *Konteks:* Pengambilan katalog langsung `https://openrouter.ai/api/v1/models` tanggal 2026-12-07 menunjukkan `baidu/ernie-5.5-flash-preview:free` kehilangan sufiks `:free` di katalog publik (tersisa `baidu/ernie-5.5-flash-preview`), sementara pemilik sudah menyimpan kunci OpenRouter (`sk-...c401`) di `planner_user_ai_secrets`.
   - *Pilihan:* Mencatat fakta tersebut apa adanya di `faseDModelStudy.ts` & `d8-model-study.json`, merekomendasikan `particle-ai/particle-1:free` sebagai primer `:free` serta `google/gemini-2.5-flash-lite` sebagai upgrade berbayar minimal tanpa mengganti config organisasi otomatis (`autoSwitchOrgModel: false`), dan menjaga uji live di `08-R6` berstatus `MENUNGGU_SESI_PEMILIK` (`$0.0000`).

7. **D9 — Perbaikan Tata Letak Mobile & Kontras Mode Gelap Hasil Inspeksi Screenshot:**
   - *Konteks:* Inspeksi screenshot putaran pertama Playwright D9 menemukan 3 masalah visual: kolom kiri `Notifikasi AI` terjepit kotak `Kuota OpenRouter` di layar `380px`, elemen `<select>` versi rencana melewati tepi kartu di `mobile-rencana-light.png`, dan transparansi `/60`–`/85` pada `Notifikasi AI` memudar di mode gelap.
   - *Pilihan:* Mengubah layout header `NotificationAiCard` menjadi `flex-col lg:flex-row`, mengganti latar menjadi warna solid (`bg-[#F0FDF4]`/`bg-[#FFFBEB]`/`bg-[#F0F9FF]`/`bg-[#EEF2FF]`/`bg-white`), menambah `max-w-full min-w-0 w-full sm:w-auto truncate` di `<select>` `OrchestratorPlanPage`, lalu membuild ulang QA bundle & memverifikasi ulang seluruh 10 screenshot (`0` overflow, `0` error).
