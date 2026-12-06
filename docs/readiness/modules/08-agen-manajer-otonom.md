# Modul 08 — Agen Manajer Otonom (08a–08h)

**Kode Modul:** `08-agen-manajer-otonom`  
**Stage Group:** `extensions`  
**Rute / Area:** `planner-agent-run` · `agent-core/` · `_shared/agent/` · `tg-webhook` / `tg-dispatch` / `tg-link` · `/app`  
**Status Jujur Saat Ini:** `BELUM_LAYAK`  
**Skor Jujur Terkini (Fase A2):** **50 / 100** *(Raw Rubrik: 50/100; dibatasi Blocker Cap 52 selama >=2 blocker KRITIS `08-R2`/`08-R3` masih terbuka)*  
**Target Skor Akhir:** **90 / 100** *(mengikuti bukti terukur Fase A11–A12)*

---

## Rubrik 5 Dimensi (Fase A2 — 2026-12-06)

| Dimensi | Nilai | Bobot | Alasan Jujur |
|---|---:|---:|---|
| Stabilitas Runtime | 62 | 25% | `runSopLoop`, `validateToolArgs`, lock klaim atomik `planner_agent_claim_next_task` (`FOR UPDATE SKIP LOCKED`), `planner_agent_tasks` (`UNIQUE(org_id, idempotency_key)`), & `planner-agent-run` v20 `ACTIVE`. Gerbang prasyarat profil perusahaan (A3) belum aktif. |
| Akurasi Data & Logika | 38 | 25% | Trigger event bus (`planner_cost_realizations`, `planner_work_items`, `planner_attendance_records`) dan telemetri `planner_agent_log_usage` ke `ai_usage_logs` aktif, serta `planner_agent_inbox` terisi untuk draf; brief bukti-terikat & katalog anomali baru masuk di A4–A9. |
| Kelengkapan Fitur Alur | 42 | 20% | 6 `AgentSpec` resmi (`manager`, `project`, `finance`, `hr`, `purchasing`, `cs`), hub-and-spoke DB constraint, router bertingkat 3 tier (`gemini-2.5-flash-lite`/`flash`/`pro`), dan 4 tabel blackboard ber-RLS terpasang. Profil 20% (A3) & spesialis lapangan penuh (A4–A8) belum selesai. |
| Keamanan & Deploy | 55 | 15% | 4 tabel blackboard ber-RLS (`is_org_member`), RPC menolak `auth.role() = 'anon'`, `validateToolArgs` memblokir injeksi `org_id`/`user_id`/`role`, serta `sync-agent-shared.mjs --check` mengawal 14 file parity. |
| Pengujian Otomatis | 52 | 15% | `agentKernel.test.ts` menguji `validateAgentSpecs()`, validasi argumen, E2E 3 SOP nyata (`catat_biaya`, `update_progres_pekerjaan`, `laporan_harian_proyek`), kill switch, kuota, & `>= 90%` tier rendah, ditambah verifikasi SQL `BEGIN...ROLLBACK` lock & trigger. |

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

## Item Belum Selesai / Blocker Terbuka (`remainingItems`)

1. **[KRITIS] `08-R2` (Fase A3 — Profil Perusahaan 20% & Prasyarat SOP):** Bangun wizard percakapan & auto-infer profil perusahaan `planner_company_profiles` berversi beserta blokir SOP bila parameter prasyarat kosong.
2. **[KRITIS] `08-R3` (Fase A4–A10 — 5 Spesialis, Manajer & Dashboard):** Bangun agen Proyek (loop Telegram + foto + suara + papan tulis + katalog anomali), Keuangan (13 intent + piutang per pihak + kas 13 minggu), SDM (geofence server-side + payroll draft), Purchasing (domain baru ber-RLS), CS (internal `evidence_refs` + portal klien), Manajer (antrean ≤5 keputusan & brief nyata), dan Dashboard Kantor Agen 3D/2D data riil.
3. **[TINGGI] `08-R4` (Fase A11–A12 — Eval CI, Mode Bayangan & Pilot):** Suite eval per domain + LLM-as-judge pemblokir merge, mode bayangan (`planner_shadow_evaluations`) ≥30 keputusan & ≥98% kesepakatan untuk kenaikan otonomi per intent, serta pilot 1–3 org nyata 2–4 minggu dengan pengukuran data langsung.

---

## Relasi Antar-Modul
- `05-eksekusi-proyek-sdm` → `08-agen-manajer-otonom` (`rel-05-08`)
- `06-keuangan-cfo` → `08-agen-manajer-otonom` (`rel-06-08`)
- `08-agen-manajer-otonom` ↻ `05-eksekusi-proyek-sdm` (`rel-08-05`)
- `08-agen-manajer-otonom` ↻ `06-keuangan-cfo` (`rel-08-06`)
- `07-fondasi-data-infrastruktur` → `08-agen-manajer-otonom` (`rel-07-08`)
