# LAPORAN-FASE — Pembangunan Tim Agen AI Otonom Froyek

Dokumen ini mencatat laporan 6 poin wajib untuk setiap fase (A0–A12).

---

## Fase A0 — Verifikasi Kondisi Dasar, Modul 08 & Rencana Induk

1. **Tujuan & Lingkup:**
   - Memverifikasi kondisi dasar Supabase `zzwqfmdyncxbolestkqp` dan repo `hanifrullyantp/monefyi` vs `froyek`, menambahkan Modul `08-agen-manajer-otonom` (`08a`–`08h`) ke ledger readiness, serta menyusun rencana induk A0–A12 (`docs/agent/PLAN-AGEN-FROYEK.md`).
2. **Perubahan & File Utama:**
   - `docs/readiness/modules/08-agen-manajer-otonom.md` (baru)
   - `docs/agent/PLAN-AGEN-FROYEK.md` (baru)
   - `data/readiness/froyek-readiness.json` + keluaran sinkronisasi `scripts/sync-readiness.mjs` (`apps/web`, `apps/landing`, `docs/readiness/READINESS-SUMMARY.md`, SVG).
3. **Verifikasi Nyata:**
   - SQL produksi: 34 org, 23 proyek, 57 work items, 773 RAP, 768 realisasi, 335 labor slots, 72 absensi, 1.721 jurnal, 56 piutang, 75 reversible, 761 notif, 10 `ai_usage_logs`, 22 tabel agen (`0` baris), `planner_agent_reports` (`775` baris, 1 isi statis).
   - Edge Functions: `73/73 ACTIVE`, cron: 10 aktif (`planner-agent-morning` & `planner-channel-dispatch` tiap jam).
   - `node scripts/sync-readiness.mjs && node scripts/sync-readiness.mjs --check`: `READINESS_SYNC_OK score=71/100 modules=8 relations=16 docs=34/34 critical=6`, Modul `08` = `25/100 BELUM_LAYAK`.
4. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Mengisolasi pengerjaan A0–A12 ke worktree baru berbasis `origin/main` (`5ae3cabb`) dibanding bekerja langsung di branch lokal `feat/rab-design-system` agar rilis per fase ke `main` bersih dan aman dari konflik perubahan RAB lokal.
   - Menggunakan 5 relasi terarah (`rel-05-08`, `rel-06-08`, `rel-08-05`, `rel-08-06`, `rel-07-08`) agar graf tetap terbaca bersih.
5. **Skor & Biaya AI:**
   - Skor Modul `08`: **25/100 (`BELUM_LAYAK`)**. Skor Ekosistem: **71/100**.
   - Biaya AI uji fase A0: **Rp 0** (kumulatif: **Rp 0**).
6. **Sisa & Langkah Lanjut:**
   - Commit A0 di `feat/agent-a0` (`25249398`) tidak di-push ke `main` (digabung bersama rilis kode terverifikasi A1 untuk menghemat kuota Vercel).

---

## Fase A1 — Perbaikan Fondasi, Keselamatan Runtime, 14 Tool Progres & Penghentian Cron Statis

1. **Tujuan & Lingkup:**
   - Menyatukan `runtime.ts` di seluruh layer, menegakkan daftar aksi tidak-pernah-otonom + plafon tunggal/harian di `L0`–`L3`, memperbaiki 4 bug `planner-agent-run`, mendaftarkan `prepare/commit_progress_update`, menghentikan laporan pagi statis 775 baris, dan menyiapkan RLS minimum 6 tabel presentasi.
2. **Perubahan & File Utama:**
   - `agent-core/src/{runtime,prepare,registry}.ts`, `scripts/sync-agent-shared.mjs`, `apps/web/vendor/agent-core/`, `my-supabase-project/supabase/functions/_shared/agent/runtime.ts`, `agent-core/{functions,mcp}.json`, `docs/agent/AGENT_MANUAL.md`.
   - `my-supabase-project/supabase/functions/planner-agent-run/index.ts`.
   - `my-supabase-project/supabase/migrations/20261206170000_*` + `20261206170500_*` (+ `rollbacks/`).
   - `apps/web/src/lib/agentRuntime.test.ts`, `docs/finance/CHANGELOG.md`, `docs/readiness/modules/08-agen-manajer-otonom.md`, `data/readiness/froyek-readiness.json`.
3. **Verifikasi Nyata:**
   - Migrasi SQL produksi `a1_agent_reports_legacy_flag_and_stop_static_cron`: `total_reports=775`, `legacy_reports=775`, `dispatch_return=0`, `morning_cron_active=false`.
   - Migrasi RLS 6 tabel presentasi `a1_rls_presentation_tables`: `rowsecurity=true` & `policy_count=1` pada keenam tabel, `get_advisors(security)` = `0` `ERROR`.
   - Deploy `planner-agent-run`: `v19 ACTIVE` di `zzwqfmdyncxbolestkqp`.
   - Audit Subagen Peninjau Independen: `0 CRITICAL`, `0 HIGH` (`PASS` + temuan `MEDIUM` pada pemeriksaan terpisah `action_key`/`intent` langsung diperbaiki & diuji).
   - `sync-agent-shared.mjs --check`, `docs-gate-check.mjs`, Vitest suite (`agentRuntime`, `agentTools`, `agentEval`, `channel`, `financeAgentEval`, `companyProfile`, `flowEngine`, `readinessLedger`), `tsc --noEmit`, `vite build`, dan `sync-readiness.mjs --check` semuanya lulus pada kondisi kode final.
4. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Mengelola sinkronisasi 3 salinan (`agent-core/src`, `apps/web/vendor/agent-core`, `_shared/agent`) via `sync-agent-shared.mjs` daripada mengandalkan edit manual yang rawan drift di Vite alias `@agent-core`.
   - Memakai pola idempoten `IF NOT EXISTS (SELECT 1 FROM pg_policies ...)` + policy eksklusif `service_role` tanpa `FORCE ROW LEVEL SECURITY` sehingga `anon`/`authenticated` tertutup oleh RLS sedangkan `postgres`/`pg.Pool` server aplikasi presentasi tetap berjalan mulus tanpa gangguan.
5. **Skor & Biaya AI:**
   - Skor Modul `08`: **25 → 42 / 100 (`BELUM_LAYAK`)**. Skor Ekosistem: **71 → 73 / 100**.
   - Biaya AI uji fase A1: **Rp 0** (kumulatif: **Rp 0**).
6. **Sisa & Langkah Lanjut:**
   - Seluruh item A1 (`08-R1`) tuntas. Langsung masuk Fase A2 (`AgentSpec` + loop SOP nyata + blackboard DB).

---

## Fase A2 — Kernel Agen (`AgentSpec`), Loop SOP, Router Bertingkat & Blackboard DB

1. **Tujuan & Lingkup:**
   - Membangun arsitektur 6 agen (`AgentSpec`), state machine executor (`runSopLoop`) dengan validasi argumen & telemetri, router 3 tier (`routeTiered`), 4 tabel blackboard ber-RLS + trigger DB + lock klaim atomik, serta menghubungkan `planner-agent-run`.
2. **Perubahan & File Utama:**
   - `agent-core/src/agentSpec.ts`, `agent-core/src/loop.ts`, `agent-core/src/registry.ts` (cs read), `scripts/sync-agent-shared.mjs` (14 file parity).
   - `my-supabase-project/supabase/migrations/20261206180000_a2_agent_blackboard_and_triggers.sql` (+ rollback `rollbacks/20261206180000_*`).
   - `my-supabase-project/supabase/functions/planner-agent-run/index.ts` & `_shared/agent/{agentSpec,loop,registry}.ts`.
   - `apps/web/src/lib/agentKernel.test.ts`, `docs/finance/CHANGELOG.md`, `docs/readiness/modules/08-agen-manajer-otonom.md`, `data/readiness/froyek-readiness.json`.
3. **Verifikasi Nyata:**
   - SQL produksi (`BEGIN...ROLLBACK` 0 efek samping): `rowsecurity=true` pada 4 tabel blackboard; `UNIQUE(org_id, idempotency_key)` menolak duplikat; `planner_agent_claim_next_task` mengklaim atomik dengan `FOR UPDATE SKIP LOCKED`; CHECK hub-and-spoke menolak pesan antar-spesialis langsung; trigger `trg_a2_emit_work_item_event` lulus `TRIGGER_WORK_ITEM_UPDATE_VERIFIED`.
   - Deploy `planner-agent-run` v20 `ACTIVE`.
   - `sync-agent-shared.mjs --check`, `sync-readiness.mjs --check`, `docs-gate-check.mjs`, Vitest (`agentKernel.test.ts` + 8 suite A1), `tsc --noEmit`, dan `vite build` lulus.
4. **Keputusan Mandiri & Alternatif yang Ditolak:**
   - Memakai `to_jsonb(NEW)` di `planner_emit_agent_event()` agar satu fungsi trigger bekerja seragam di `planner_cost_realizations` & `planner_work_items` (yang hanya punya `project_id`) maupun `planner_attendance_records` (yang punya `org_id`).
   - Memblokir akses `anon` di dalam tubuh RPC (`IF COALESCE(auth.role(), '') = 'anon' THEN RAISE EXCEPTION`) selain CHECK hub-and-spoke di level tabel.
5. **Skor & Biaya AI:**
   - Skor Modul `08`: **42 → 50 / 100 (`BELUM_LAYAK`)**. Skor Ekosistem: **73 / 100 (raw 73 → 79)** *(mengikuti output `sync-readiness.mjs`)*.
   - Biaya AI uji fase A2: **Rp 0** (kumulatif: **Rp 0**).
6. **Sisa & Langkah Lanjut:**
   - Lanjut langsung ke **Fase A3** (`08-R2`): profil perusahaan 20% + auto-infer + blokir prasyarat SOP.
