# Modul 08 — Agen Manajer Otonom (08a–08h)

**Kode Modul:** `08-agen-manajer-otonom`  
**Stage Group:** `extensions`  
**Rute / Area:** `planner-agent-run` · `agent-core/` · `_shared/agent/` · `tg-webhook` / `tg-dispatch` / `tg-link` · `/app`  
**Status Jujur Saat Ini:** `SIAP_TERBATAS`  
**Skor Jujur Terkini (Fase D — Kalibrasi Jujur Pasca Orkestrator Rencana, Chat Multi-Sesi & Playwright D9):** **82 / 100** *(naik terukur dari `79` setelah penambahan 7 tabel D1 ber-RLS ketat + 4 tabel Realtime, mesin pemeriksa bisnis 6 domain `businessAuditor.ts`, orkestrator rencana bertahap `planOrchestrator.ts` + `planner-agent-plan` v1 + `planner-agent-execute-plan` v1 + `planner-ai-proxy` v15 `quota` + `planner-agent-run` v31 sesi persisten, UI 6 langkah `Notifikasi AI`/`Rencana`/`Perbaikan`/Popup 7 Tab/Keluhan Sistem, Chat Multi-Sesi persisten lintas tab, studi model D8 + temuan jujur `baidu/ernie-5.5-flash-preview:free`, serta 10 screenshot Playwright D9 1280×800 & 380×812 Light/Dark; tetap `SIAP_TERBATAS` karena `08-R6` `TINGGI` tetap terbuka — kunci `sk-...c401` sudah tersimpan di DB, menunggu sesi pemilik terautentikasi untuk uji live 5 model & rencana `Intero`)*  
**Target Skor Akhir:** **90 / 100** *(setelah uji live 5 model terautentikasi pada sesi pemilik, `08-R5`/`08-R7` selesai, & pilot `L1/L2` berjalan)*

---

## Rubrik 5 Dimensi (Fase D — 2026-12-07)

| Dimensi | Nilai | Bobot | Alasan Jujur |
|---|---:|---:|---|
| Stabilitas Runtime | 82 | 25% | 4 Edge Function aktif ber-`verify_jwt: true` (`planner-ai-proxy` v15, `planner-agent-run` v31, `planner-agent-plan` **v2**, `planner-agent-execute-plan` **v3**), fallback polling 3 detik di atas Realtime, & batas `<=60` req/rencana; inferensi LLM live menunggu sesi pemilik (`08-R6`). |
| Akurasi Data & Logika | 81 | 25% | `businessAuditor.ts` + `planOrchestrator.ts` memisahkan **Skor Kerapian Bisnis** dari **Skor Kesiapan Aplikasi**, menandai domain kosong `perlu_data`, mengunci 29 intent ke Kelas B (`ownerUserIds` server), + studi D8 mencatat perubahan sufiks `:free` `baidu/ernie-5.5-flash-preview`; akurasi respons LLM live menunggu sesi pemilik (`08-R6`). |
| Kelengkapan Fitur Alur | 85 | 20% | Alur lengkap 6 langkah di Dashboard `/app?tab=home` (`Notifikasi AI` kartu pertama, `Rencana Orkestrator`, `?view=rencana`, `?view=perbaikan`, Popup 7 Tab + Kanban aman + Jeda server, Antrean Keluhan Sistem Kelas D, & Chat Multi-Sesi D7 persisten lintas tab/`dry_run`). |
| Keamanan & Deploy | 82 | 15% | Migrasi `20261207100000` & `20261207100500` (+ rollbacks di `supabase/rollbacks/`) diuji `D1_RLS_ROLLBACK_PASS` (`0` anon, `0` kebocoran lintas-org, `0` residu), `get_advisors(security)` `0 ERROR` di 7 tabel, **Audit Independen Fase D `VERDICT: PASS`**, & `0` mutasi bisnis pada `Intero`. |
| Pengujian Otomatis | 80 | 15% | **`40` suite Vitest CI (`336/336` tes)**, `tsc 0` error, build Vite produksi `3710` modul, + **10 screenshot Playwright D9** `1280x800` & `380x812` Light/Dark (`0` overflow, `0` error); uji LLM live sesi pemilik (`08-R6`/`08-R5`) masih terbuka. |

---

## Peta 8 Sub-Bagian Modul 08 (`08a`–`08h`)

| Sub | Nama | Ruang Lingkup Target | Skor Awal (A0) | Status Awal | Fase Target |
|---|---|---|---:|---|---|
| **08a** | Kernel Agen | `AgentSpec`, loop eksekusi SOP state machine, router bertingkat, blackboard (`tasks/events/messages/inbox`), lock idempotensi, telemetri `ai_usage_logs` | 25 | `BELUM_LAYAK` | A1–A2 |
| **08b** | Agen Proyek / Produksi | Loop lapangan Telegram (foto wajib selesai, pengingat, eskalasi), suara terkonfirmasi, foto papan tulis, katalog anomali progres vs biaya/SDM | 30 | `BELUM_LAYAK` | A4 |
| **08c** | Agen Keuangan | 13 intent `financeEntryEngine` terhubung ke loop, hutang/piutang per pihak per proyek, penagihan proaktif draft, rekonsiliasi harian, kas 13 minggu, tutup bulan | 35 | `BELUM_LAYAK` | A5 |
| **08d** | Agen SDM | Geofence per proyek divalidasi server (`is_offsite`), deteksi anomali absensi, draft payroll dari absensi + kompensasi, kontrol bon sesuai batas | 15 | `BELUM_LAYAK` | A6 |
| **08e** | Agen Purchasing | Domain baru: PR → penawaran vendor → PO → penerimaan → retur, ber-RLS per org, terhubung ke RAP, `planner_inventory_items`, & `planner_payables` | 5 | `BELUM_LAYAK` | A7 |
| **08f** | Agen CS | CS internal (tanya-jawab status dengan `evidence_refs` wajib), CS klien (portal baca-saja, lead Estimator, komplain, seluruh pesan keluar berupa draft) | 15 | `BELUM_LAYAK` | A8 |
| **08g** | Koordinasi Manajer & Dashboard | Manajer baca blackboard, prioritasi, antrean keputusan pemilik ≤ ±5/hari, brief pagi/mingguan bukti-terikat, Dashboard Kantor Agen 3D + fallback 2D data riil | 20 | `BELUM_LAYAK` | A9–A10 |
| **08h** | Keselamatan, Profil & Evaluasi | Profil perusahaan 20%, daftar aksi tidak-pernah-otonom, plafon nominal & `daily_cap_rupiah` di semua level, mode bayangan, tangga otonomi per intent, pilot A12 | 30 | `BELUM_LAYAK` | A1, A3, A11–A12 |

---

## Verifikasi Kondisi Dasar (Supabase `zzwqfmdyncxbolestkqp` & Repo `origin/main` `5ae3cabb`)

- **Data riil di Supabase produksi (verified via SQL 2026-12-06):** `planner_organizations` 34, `planner_projects` 23, `planner_work_items` 57, `planner_rap_items` 773, `planner_cost_realizations` 768, `planner_labor_slots` 335, `planner_attendance_records` 72, `planner_journal_entries` 1.721, `planner_receivables` 56, `planner_reversible_actions` 75, `planner_notifications` 761, `ai_usage_logs` 10.
- **Tabel agen kosong (22 tabel = 0 baris):** `planner_agent_runs`, `planner_agent_actions`, `planner_agent_usage`, `planner_agent_settings`, `planner_autonomy_policies`, `planner_company_profiles` (+6 sub-tabel), `planner_channel_identities`, `planner_channel_questions`, `planner_channel_inbox`, `planner_daily_assignments`, `planner_shadow_evaluations`, `planner_incident_postmortems`, `planner_feedback_events`, `planner_proactive_audit_logs`, `planner_org_proactive_budgets`, `planner_collection_drafts`, `planner_finance_reminders`.
- **Laporan pagi statis:** `planner_agent_reports` berisi `775` baris (`2026-11-05` s.d. `2026-12-06`) dengan **1 isi unik**: `"Laporan pagi: antrean persetujuan dan proyek aktif."`, dihasilkan oleh `planner_agent_dispatch_morning(now())` via cron `planner-agent-morning`.
- **Edge Functions & Cron:** `73` Edge Functions aktif (`planner-agent-run` v17, `planner-agent-health` v2, `planner-agent-monitoring` v2, `planner-flow` v22, `planner-parse-command` v57, `planner-analyze` v56, `tg-webhook` v16, `tg-dispatch` v16, `tg-link` v16, `tg-secret` v16, `monefyi-voice-transcribe` v37, `planner-ai-proxy` v11, `monevisor-apply-action` v38, `planner-finance-amortize` v34); cron `planner-agent-morning` & `planner-channel-dispatch` aktif tiap jam.
- **Keamanan (`get_advisors`):** 1 `ERROR` (`rls_disabled_in_public` pada 6 tabel aplikasi presentasi: `attendees`, `questions`, `rt_events`, `scores`, `sessions`, `stage_state`); 20 file di `origin/main` masih memuat literal JWT legacy `eyJ...` (terkait `07-R2`), 0 file memuat `sb_secret_` atau `sbp_` panjang penuh.
- **Selisih kode ditemukan:**
  1. `fieldProgress.ts:110` merujuk tool `prepare_progress_update` yang belum ada di `agent-core/src/registry.ts` (12 tool).
  2. `routeRequest()` belum memasukkan SOP `minta_update_progres_lapangan` (hanya 9 dari 10 SOP).
  3. Divergensi `decideActionStatus` antara `agent-core/src/runtime.ts:115` (`L3 -> 'executed'`) dan `_shared/agent/runtime.ts:110` (`L3 -> 'draft'`).
  4. `planner-agent-run/index.ts` memiliki 4 bug (duplikat cek `POST`, `const userId` ganda, `org?.timezone` tidak di-select, `catch` merujuk `orgId`/`userId` di luar scope `try`).

---

## Item Sudah Terbukti (`doneItems`)

- **[08-D1] Audit Baseline A0 & Rencana Induk A0–A12 Terverifikasi**
  - Bukti: Query SQL produksi `zzwqfmdyncxbolestkqp`, inspeksi 73 Edge Functions & `get_advisors`, pembacaan `agent-core/` & `docs/agent/AGENT_MANUAL.md`, serta `docs/agent/PLAN-AGEN-FROYEK.md` di branch `feat/agent-a0`.
- **[08-D2] Fondasi Skema DB Agen, 12 Tool Registry, 10 SOP & Adapter Telegram Tersedia**
  - Bukti: 22 tabel agen ter-deploy di Postgres, `agent-core/src/registry.ts`, `agent-core/sop/*.yaml` (10 SOP), serta Edge Functions `tg-webhook`, `tg-dispatch`, `tg-link`, `tg-secret`, `planner-ai-proxy`, dan `monefyi-voice-transcribe` berstatus `ACTIVE`.
- **[08-D3] Fase A1 Selesai Terverifikasi Penuh: 4 Bug `planner-agent-run` (v19), Penyatuan `runtime.ts`, Batas Plafon/Aksi Terlarang, 14 Tool Progres, Cron Statis Dihentikan & RLS 6 Tabel Presentasi Aktif**
  - Bukti: `planner-agent-run` v19 `ACTIVE` di `zzwqfmdyncxbolestkqp`; `scripts/sync-agent-shared.mjs --check` menyatukan 3 salinan `agent-core`; `prepare_progress_update` & `commit_progress_update` terdaftar + `AGENT_MANUAL.md` tersinkron; SQL produksi mengonfirmasi `775` baris `report_kind='legacy_placeholder'`, `planner_agent_dispatch_morning(now()) = 0`, `planner-agent-morning` `active=false`, `rowsecurity=true` pada 6 tabel presentasi, dan `get_advisors(security)` `0` `ERROR`.
- **[08-D4] Fase A2 Selesai Terverifikasi: Kernel `AgentSpec` (6 Agen), Loop Eksekusi SOP, Router Bertingkat & Blackboard 4 Tabel Ber-RLS + Trigger**
  - Bukti: `agentSpec.ts` + `loop.ts` (`validateAgentSpecs` `0` masalah), `planner-agent-run` v20 `ACTIVE`, migrasi `20261206180000_a2_agent_blackboard_and_triggers.sql` ter-deploy + terverifikasi SQL (`rowsecurity=true` 4 tabel, lock `FOR UPDATE SKIP LOCKED`, `UNIQUE(org_id, idempotency_key)`, CHECK hub-and-spoke, trigger `TRIGGER_WORK_ITEM_UPDATE_VERIFIED`), serta `agentKernel.test.ts` (E2E 3 SOP, kill switch, kuota, >=90% tier rendah).
- **[08-D5] Fase A3 Selesai Terverifikasi: Profil Perusahaan 20%, Auto-Infer Sinyal Org, RPC Versi Ber-RLS & Blokir Prasyarat SOP**
  - Bukti: `profileCore.ts` + `profileBootstrap.ts` + integrasi `runSopLoop`, migrasi `20261206183000_a3_company_profile_rpc.sql` ter-deploy + terverifikasi SQL (`v1->v2`, `versi_profil_usang`, `keselamatan_platform`, `0` baris residu), `planner-agent-run` v22 `ACTIVE`, `companyProfileService.ts`, serta 11 tes `companyProfile.test.ts` lulus.
- **[08-D6] Fase A4 Selesai Terverifikasi: Agen Proyek / Produksi (`08b`), Loop Lapangan Telegram, Jam Tenang, Suara, Papan Tulis & Katalog 5 Anomali Berbukti**
  - Bukti: `channelOutbox.ts`, `whiteboardIntake.ts`, `fieldAnomalies.ts`, `fieldProgress.ts`; migrasi `20261206190000_a4_channel_outbox_and_field_anomalies.sql` (`rowsecurity=true`, `23505`, `23514`, `0` residu); `tg-dispatch` & `tg-webhook` v17 `ACTIVE`; simulasi 7 hari × 1 proyek × 3 pekerja di `fieldProjectAgent.test.ts` lulus.
- **[08-D7] Fase A5 Selesai Terverifikasi: Agen Keuangan (`08c`), Loop 13 Intent, Piutang per Pihak/Proyek, Kas 13 Minggu & Peninjau Independen**
  - Bukti: `financeEntryEngine.ts` + `financeAgent.ts`, `planner-agent-run` v24 `ACTIVE` (`verify_jwt: true`), migrasi `20261206193000` & `20261206194000` (`uq_planner_journal_entries_org_idempotency`, `planner_agent_commit_finance_entry`, `planner_v_party_debt_detail` 53 baris riil, `get_advisors` `0` `ERROR`), `financeAgent.test.ts` (11/11 file Vitest lulus), & tindak lanjut audit `A5 Independent Finance Safety Reviewer`.
- **[08-D8] Fase A6 Selesai Terverifikasi: Agen SDM (`08d`), Geofence Server-Side Anti-Spoof, 9 Anomali Absensi Berbukti, Draft Payroll & Kontrol Kasbon**
  - Bukti: `agent-core/src/hrAgent.ts`, `scripts/sync-agent-shared.mjs --check` (43 file), migrasi `20261206200000_a6_hr_geofence_and_anomalies.sql` verified (`planner_haversine_meters`, trigger `trg_a6_validate_attendance_geofence` via transaksi rollback `inside/offsite/gps_low_accuracy/offline_no_gps`, `planner_hr_anomalies` RLS `true`, `0` sisa baris uji, `get_advisors` `0` `ERROR`), & `hrAgent.test.ts` (8/8) + 13/13 suite Vitest lulus.
- **[08-D9] Fase A7 Selesai Terverifikasi: Agen Purchasing (`08e`), Domain PR/Quote/PO/GRN/Retur Ber-RLS & Variansi RAP**
  - Bukti: `agent-core/src/purchasingAgent.ts`, `scripts/sync-agent-shared.mjs --check` (45 file), migrasi `20261206203000_a7_purchasing_domain.sql` verified (5 tabel ber-RLS `policy_count=3`, view `planner_v_purchasing_rap_variance` `security_invoker=true`, uji rollback 2 org `net=7020000` & `var=-480000`, `0` residu, `get_advisors` `0` `ERROR`), & `purchasingAgent.test.ts` (6/6) + 14/14 Vitest + `tsc` + `vite build` lulus.
- **[08-D10] Fase A8 Selesai Terverifikasi: Agen CS (`08f`), Tanya-Jawab Internal Berbukti, Portal Klien Baca-Saja & Draft Pesan Keluar**
  - Bukti: `agent-core/src/csAgent.ts`, `scripts/sync-agent-shared.mjs --check` (47 file), migrasi `20261206210000_a8_cs_client_portal_and_tickets.sql` verified (3 tabel ber-RLS `policy_count=3`, uji rollback 2 org `0` residu, `get_advisors` `0` `ERROR`), & `csAgent.test.ts` (30 pertanyaan Indonesia + portal + draft lock + triage) serta 15/15 Vitest (`107/107`) + `tsc` + `vite build` lulus.
- **[08-D11] Fase A9 Selesai Terverifikasi & Lulus Peninjau Independen: Agen Manajer (`08g`), Blackboard Dedupe, 4 Konflik, Antrean <=5/Hari, Brief Bukti-Terikat & Memori Koreksi**
  - Bukti: `agent-core/src/managerAgent.ts`, `agent-core/src/runtime.ts`, `scripts/sync-agent-shared.mjs --check` (49 file), 3 migrasi aditif (`20261206213000`/`213500`/`214500`, `planner_manager_weekly_briefs`, `planner_agent_correction_memory`, `planner_valid_evidence_refs`, `0` `ERROR`, `0` residu), simulasi 14 hari (`16/16` Vitest `112/112` + `tsc` + `vite build`), & re-audit `A9 Independent Reviewer` **`PASS`** (`0 CRITICAL, 0 HIGH, 0 MEDIUM`).
- **[08-D12] Fase A10 Selesai Terverifikasi Unit/SSR/Build: Halaman Kantor Agen 3D/2D Data Riil (`/app/kantor-agen`), Tab CS (`Bu Laras`), Kill Switch, Undo Terpisah & Filter `legacy_placeholder`**
  - Bukti: `agentOfficeService.ts`, `AgentOfficeAtomCanvas.tsx` (Three.js 3D + fallback SVG 2D), `AgentOfficePage.tsx`, `AppShell.tsx`, tab `cs` di `managerAgentService.ts` + `ManagerWorkspaceModal.tsx`, filter `.neq('report_kind', 'legacy_placeholder')` di `AgentHomePanel.tsx`, `agentOffice.test.ts` (8 tes + `renderToStaticMarkup` 2D fallback), `18/18` Vitest (`223/223` tes), `tsc --noEmit` (`0` error), & `vite build` lulus.
- **[08-D13] Fase A11 Selesai & Lulus Re-Audit Independen (`PASS`): Gerbang Eval CI 26 Suite, Tangga Otonomi Per Intent + `amount_band`, & Kunci DB Statement-Level (`08h`)**
  - Bukti: Re-audit `A11 Independent Reviewer` **`PASS`** (`0 CRITICAL/HIGH/MEDIUM/LOW`), `autonomyEvalEngine.ts`, `runtime.ts` (`canonicalizeActionKey`, `EXTRA_HIGH_RISK_LOCKED_ACTIONS`), `sync-agent-shared` 51 file, `planner-agent-run` v26 `ACTIVE` (`verify_jwt: true`), 5 migrasi (`20261206220500`–`223000`, `A11_HARDENING_SQL_PASS` & `A11_223000_SQL_PASS`, `0` `ERROR`, `0` residu), `.github/workflows/agent-eval.yml`, serta `26/26` Vitest (`271/271`, `--testTimeout=15000`) & `tsc --noEmit` (`0` error) lulus.

- **[08-D14] Fase A12 Selesai (Siap Pilot): Mesin 6 KPI (`pilotMeasurement.ts`), Evaluasi Bayangan Read-Only (`SELECT` Only), `PILOT-KIT-A12.md`, & `LAPORAN-AKHIR-AGEN.md`**
  - Bukti: `agent-core/src/pilotMeasurement.ts` (sync `53` file), `pilotMeasurement.test.ts` (4/4), CI `.github/workflows/agent-eval.yml` (`27` suite), query `SELECT`-only `zzwqfmdyncxbolestkqp` (`org-072144fe` `80/100` `siap_kandidat`, keputusan `perlu_data_pilot`, `0` mutasi DB & `0` pesan keluar), `docs/agent/PILOT-KIT-A12.md`, & `docs/agent/LAPORAN-AKHIR-AGEN.md`.
- **[08-D15] Fase B1–B2 Selesai Terverifikasi: Hardening `SECURITY DEFINER` (`52->13 anon`) & Mesin Agen Nyata OpenRouter (`planner-agent-run` v28 + `planner-ai-proxy` v12)**
  - Bukti: Migrasi `20261206230000` (`B1_SQL_GATE_PASS`, `0` `ERROR`), `20261206231000` (`model_configs/chat_messages/test_snapshots/eval_runs` ber-RLS), `llmEngine.ts` (58 file sync, 5 model `:free`, JSON + 1x repair, fallback `429/402/5xx`), serta penghapusan telemetri stub `20/12/0`.
- **[08-D16] Fase B3–B4 Selesai Terverifikasi Unit/SSR/Build: Kantor AI Terpadu (`/app/kantor-agen?tab=chat`), `Layout.tsx` Nav/Sidebar, & Tab Developer Admin `Agen AI`**
  - Bukti: `KantorAiChatPanel.tsx`, `OpenRouterSettingsPanel.tsx`, `kantorAiService.ts`, `AdminAgentAiPanel.tsx`, `AdminHelicopterReadinessTab.tsx`; `kantorAiService.test.ts` (`7/7`), `AdminAgentAiPanel.test.ts` (`2/2`), `tsc --noEmit`, & `vite build` (`3688` modul) lulus.
- **[08-D17] Fase B5–B10 Selesai Terverifikasi Produksi `Intero` & Audit Independen: Cron Opt-In, Allowlist L2 (4 Intent), Suite 32 Skenario, Hygiene Reversible, & Penutupan 7 Temuan B10**
  - Bukti: Snapshot `B5` & `B9`, migrasi `20261206232000` (`dispatched_count=1` khusus `Intero`), `120` shadow evals promosi L2 (`4` intent non-finansial reversible), `faseBScenarioSuite.ts` (`32/32` Grup A–H, `0` pelanggaran Grup G), `10` tugas + `10` undo 7 hari + `5` DRAF inbox di `Intero` (`0` pesan luar, `0` jurnal, `0` tenant lain), & penutupan 7 temuan Audit B10 (`planner-agent-run` v28).
- **[08-D18] Fase B13 Selesai: Penyatuan Dashboard Kantor AI Futuristic HQ (`/app`) & Command Center Chat (`/app/kantor-agen`)**
  - Bukti: Port `AtomOffice`/`HeroSection`/`Workspace`/`Overlays` (`hqAgentOfficeService.ts` + `futuristicAdapter.ts`) terhubung langsung ke `planner_agent_inbox`/`tasks`/`messages`/`reports`/`weekly_briefs`/Undo L2/`planner-agent-run` v28; rute `kantor-agen/*`, tab default `chat` + `?tab=models`, `KantorAiChatPanel.tsx` conversational UI + Progres Antar-Agen, `Layout.tsx` tombol `Froyek AI`, serta `34` suite Vitest CI (`agent-eval.yml`) + `agent-staging-canary.yml` lulus.
- **[08-D19] Fase C Selesai Terverifikasi Playwright C5 & Deploy Backend v29: Unifikasi Penuh Kantor AI di Dashboard (`/app?tab=home`), Default Light AA, Jeda Per-Agen Server & Redirect `/app/kantor-agen`**
  - Bukti: Migrasi `20261207070000_c2_paused_agents_column` + rollback, `planner-agent-run` v29 `ACTIVE` (`verify_jwt: true`, blokir agen dijeda HTTP 423), `useAgentOffice.ts` + `changeOrgAutonomySafe` (kunci L3 + RPC promosi), `KantorAiChatPanel.tsx` default `'dry_run'`, `Dashboard.tsx` (`?view=ringkasan|chat|monitor|model|audit`), `AppShell.tsx` redirect `/app/kantor-agen/*`, `hqTheme.ts` (`froyek.hq.theme.v2` default Light AA + HeroSection `var(--color-*)`), hapus `AgentHomePanel.tsx`, serta 11 screenshot Playwright Chromium (`1280x800` & `380x812` Light/Dark, `0` overflow, `0` page errors) dan `36` suite Vitest + `tsc` + `vite build` lulus.
- **[08-D20] Fase D Selesai Terverifikasi (`D0–D9`, Audit Independen `VERDICT: PASS`): Orkestrator Rencana Perbaikan 6-Langkah, Pemeriksa Bisnis 6 Domain, Popup 7 Tab + Kanban Aman, Chat Multi-Sesi Persisten, Studi Model D8 & Playwright D9**
  - Bukti: Migrasi `20261207100000` & `20261207100500` (+ rollbacks di `supabase/rollbacks/`, 7 tabel RLS ketat `D1_RLS_ROLLBACK_PASS`, 4 tabel Realtime, `get_advisors` `0 ERROR`); `businessAuditor.ts` + `planOrchestrator.ts` + `faseDModelStudy.ts` (`67` file sinkron via `sync-agent-shared.mjs --check`); `planner-ai-proxy` v15 (`quota`), `planner-agent-run` v31 (sesi persisten di `dry_run` & `execute`), `planner-agent-plan` **v2**, & `planner-agent-execute-plan` **v3** (`ACTIVE`, `verify_jwt: true`); UI `NotificationAiCard`, `OrchestratorPlanCard`, `OrchestratorPlanPage`, `PlanExecutionResultPage` (+ Keluhan Sistem Kelas D), `AgentDetailModal` 7-tab, & Chat Multi-Sesi persisten `KantorAiChatPanel`; studi OpenRouter D8 (`d8-model-study.json`, `particle-ai/particle-1:free` primer & `google/gemini-2.5-flash-lite` upgrade minimal); `AdminAgentAiPanel.tsx` D0–D9; **`40/40` Vitest (`336/336` tes)**, `tsc --noEmit` (`0` error), build produksi `3710` modul, **10 screenshot Playwright D9** (`1280x800` & `380x812` Light/Dark, `0` overflow, `0` page errors), Audit Independen Ronde 3 **`VERDICT: PASS`**, & `0` mutasi bisnis pada `Intero`.
- **[08-D21] Pembaruan UX Mobile & Dashboard (Preview Lokal): Top Command Bar 1-Baris, Popup Chat AI Navbar Froyek, Model AI Super Admin Settings, Anti-Potong Mobile Agen Proyek, Arus Kas Bawah Proyek, Log+Undo Terpadu & Bahasa Antrean Manusiawi**
  - Bukti: `Dashboard.tsx`, `FroyekAiChatModal.tsx`, `KantorAiChatPanel.tsx` (`hideSideWidgets`), `Settings.tsx` (`st=model_ai` khusus Super Admin + badge `Belum Diatur`), `Layout.tsx`, `AccountMenu.tsx`, `Overlays.tsx` (kartu stacked mobile di `AgentDrawer` `Rencana`/`Realisasi`/`Analisa`), `AtomOffice.tsx`, `NotificationAiCard.tsx`, `Workspace.tsx` (`Pusat laporan aplikasi` disembunyikan tanpa hapus kode, `Arus Kas` tepat di bawah `Proyek`, `LogPanel` menyatukan Review & Undo), serta bahasa manusiawi pada `agentOfficeModel.ts` & `futuristicAdapter.ts`. Skor Modul 08 dijaga tetap `82/100` (`SIAP_TERBATAS`) karena masih dalam pratinjau lokal menunggu review pemilik sebelum push ke `main`.
- **[08-D22] Perombakan UX Pengguna Awam, Kebenaran Angka & Pemandu Rapikan Bisnis (Lokal Verified)**
  - Bukti: `honestNumberFormat.ts`, `metricRegistry.ts`, `Metric.tsx`, deduplikasi per entitas `dedupeRupiahImpactByEntity` di `businessAuditor.ts`, Beranda 3 Lapis (`HeroSection.tsx`, `SafeDecisionCard.tsx`, `QuickExpenseModal.tsx`, `UnpaidReceivablesDrawer.tsx`, `Workspace.tsx`, `Layout.tsx`), pemandu 0-hapus `dataCleanupEngine.ts` + `RapikanBisnisWizard.tsx`, `proactiveGuard.ts` + `MorningCheckInCard.tsx`, serta gerbang `ux-jargon-lint.mjs`, `ux-docs-gate-check.mjs`, Vitest, `tsc`, Vite build, Playwright E2E, & tes pemahaman model kecil.

## Item Belum Selesai / Blocker Terbuka (`remainingItems`)

1. **[TINGGI] `08-R6` (Uji Inferensi Live 5 Model OpenRouter `:free` & Eksekusi Rencana Sesi Pemilik Terautentikasi di `Intero`):** DB live `zzwqfmdyncxbolestkqp` membuktikan pemilik `Intero` kini telah menyimpan 1 kunci OpenRouter terenkripsi (`key_hint: sk-...c401`, `updated_at: 2026-12-07 02:11:14Z`), namun karena agen pengembang tidak mem-bypass JWT pemilik atau mendekripsi secret, eksekusi live 5 model & penyusunan rencana nyata di `Intero` jujur berstatus `MENUNGGU_SESI_PEMILIK` (`real_ai_spend_usd = 0`). Katalog OpenRouter 2026-12-07 juga mencatat `baidu/ernie-5.5-flash-preview:free` kehilangan sufiks `:free`.
2. **[SEDANG] `08-R4` (Eksekusi Pilot Hidup 2–4 Minggu pada `Intero` / Org Ramah):** Mesin KPI, brief opt-in, & L2 allowlist siap, menunggu pengawasan pilot berjalan pasca uji sesi pemilik aktif.
3. **[SEDANG] `08-R5` (Verifikasi Browser Live Sesi Pemilik Terautentikasi di `froyek.com`):** Render Demo Mode 1280×800 & 380×812 Light/Dark sudah lulus Playwright C5 (11 screenshot) & D9 (10 screenshot, `0` overflow, `0` error); verifikasi end-to-end dengan sesi login pemilik `Intero` terautentikasi menunggu aksi pemilik (`08-R6`).
4. **[SEDANG] `08-R7` (Penautan Akun Telegram Pemilik):** `planner_channel_identities` belum ditautkan oleh pemilik sehingga notifikasi proaktif Telegram ke pemilik menunggu penautan (`/app?tab=home&view=model` atau `tg-link`).
5. **[SEDANG] `08-R8` (Push Migrasi Snapshot Perapian Data UX ke Remote — `BLOCKED remote`):** `my-supabase-project/supabase/migrations/20261207180000_ux_data_cleanup_snapshots.sql` (+ rollback) menunggu eksekusi operator; aplikasi berjalan aman memakai snapshot lokal.

---

## Relasi Antar-Modul
- `05-eksekusi-proyek-sdm` → `08-agen-manajer-otonom` (`rel-05-08`)
- `06-keuangan-cfo` → `08-agen-manajer-otonom` (`rel-06-08`)
- `08-agen-manajer-otonom` ↻ `05-eksekusi-proyek-sdm` (`rel-08-05`)
- `08-agen-manajer-otonom` ↻ `06-keuangan-cfo` (`rel-08-06`)
- `07-fondasi-data-infrastruktur` → `08-agen-manajer-otonom` (`rel-07-08`)
