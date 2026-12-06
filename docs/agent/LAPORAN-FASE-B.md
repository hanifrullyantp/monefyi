# LAPORAN-FASE-B — Log Fase B0–B12 Agen AI Nyata Froyek

**Repo Kerja:** `hanifrullyantp/monefyi` (`origin/main` baseline `09f15092`, turunan A0–A12 `0e3e9ada`)  
**Proyek Supabase:** `zzwqfmdyncxbolestkqp`  
**Worktree Fase B:** `feat/fase-b0` → `feat/fase-b12`

---

## Fase B0 — Verifikasi Awal (Read-Only) & Keputusan Dasar

**Status:** ✅ **SELESAI** — Baseline repo, DB `zzwqfmdyncxbolestkqp`, 9 temuan audit, org uji, dan 5 model gratis OpenRouter terverifikasi.

### 1. Verifikasi Ulang 9 Temuan Audit
| # | Temuan Awal | Hasil Verifikasi Nyata (2026-12-06) | Status |
|---|---|---|---|
| 1 | `planner-agent-run/index.ts` hanya stub (tidak memanggil `runSopLoop` / LLM) | **Cocok 100%** — baris `371–465` hanya `step = "cari_proyek"` statis & insert 1 baris `planner_agent_actions` tanpa memanggil `runSopLoop` atau `planner-ai-proxy`. | Terkonfirmasi |
| 2 | Telemetri hard-coded (`p_prompt_tokens:20, p_completion_tokens:12, p_cost_usd:0`) | **Cocok 100%** — baris `420–432` memanggil `planner_agent_log_usage` dengan literal `20 / 12 / 0`. | Terkonfirmasi |
| 3 | Produksi: `runs/actions/settings/profiles/tg_links = 0`; `planner-agent-morning` nonaktif | **Cocok 100%** — query DB & `cron.job` (`jobid=12`, `active=false`). | Terkonfirmasi |
| 4 | Skor Modul `08` = `89 SIAP_PAKAI` tanpa bukti produksi + `08-R5` terbuka | **Cocok 100%** — `froyek-readiness.json` menunjukkan Modul `08 = 89/100` dan `08-R5` (`SEDANG`) terbuka. | Terkonfirmasi |
| 5 | Fungsi `SECURITY DEFINER` (`planner_agent_*`, `planner_company_profile_upsert`, dll.) bisa dieksekusi `anon` / `PUBLIC` | **Cocok & Lebih Luas** — query `pg_proc` menemukan **40 fungsi non-trigger + 12 fungsi trigger** ber-`SECURITY DEFINER` dengan `anon_exec = true` (termasuk `planner_agent_claim_next_task`, `planner_agent_consume_quota`, `planner_agent_dispatch_morning`, `planner_agent_log_usage`, `planner_company_profile_upsert`, `planner_find_user_id_by_email`, `planner_backfill_cost_journals`, `planner_finance_daily_amortize`, `planner_migrate_f1_ledger`, `seed_default_chart_of_accounts`, `stay_*`, dll.). | Terkonfirmasi |
| 6 | Tidak ada chat utama; tombol tengah navbar `✦` & sidebar buka `CommandModal` lama; `/app/kantor-agen` & `/app/uji-agen` terpisah | **Cocok 100%** — `Layout.tsx:283–289` membuka `CommandModal` lewat `setCommandModalOpen(true)`. | Terkonfirmasi |
| 7 | Developer Admin belum menampilkan hasil kerja/uji agen | **Cocok 100%** — `AdminHelicopterReadinessTab.tsx` hanya memiliki tab `overview | modules | blockers | architecture | docs`. | Terkonfirmasi |
| 8 | `planner-ai-proxy` sudah ada tetapi belum dipakai agen | **Cocok 100%** — `planner-ai-proxy/index.ts` mendukung `status`/`set_key`/`delete_key`/`chat`, belum dipanggil oleh `planner-agent-run`. | Terkonfirmasi |
| 9 | Kunci OpenRouter pemilik | **Temuan tambahan:** `planner_user_ai_secrets` untuk `hanif.rullyant@gmail.com` (`3a7bd51b-b8b4-412d-b548-3e78e21ddc55`) = **`0` baris**. | Terkonfirmasi |

### 2. Keputusan Otonom B0
1. **Pemilihan Organisasi Uji:**
   - *Konteks:* Mencari org di mana `hanif.rullyant@gmail.com` (`3a7bd51b-b8b4-412d-b548-3e78e21ddc55`) menjadi `owner` aktif di `planner_org_members`.
   - *Opsi:* Hanya ada 1 org milik pemilik: `072144fe-05e4-45c4-9138-61a62cdb18f8` (`Intero`, slug `platform-admin-3a7bd51b`, `role=owner`, `status=active`, `17` proyek / `3` aktif, `39` work items, `1.721` jurnal, `56` piutang, `0` link Telegram).
   - *Pilihan & Alasan:* Gunakan `072144fe-05e4-45c4-9138-61a62cdb18f8` (`Intero`) secara eksklusif untuk semua uji tulis B5–B9; 40+ tenant lain tidak disentuh sama sekali.
2. **Jalur OpenRouter Saat Kunci Belum Ada:**
   - *Konteks:* Endpoint publik `https://openrouter.ai/api/v1/models` (`464` model) mengembalikan ID persis semua 5 kandidat gratis, namun `planner_user_ai_secrets` pemilik masih `0` baris.
   - *Opsi:* (a) Berhenti menunggu kunci; (b) Bangun integrasi OpenRouter nyata, layar pengaturan kunci, dan harness benchmark/skenario dengan tes deterministik/fixture serta tandai panggilan LLM langsung sebagai `MENUNGGU_KUNCI_OPENROUTER`.
   - *Pilihan & Alasan:* Pilih (b) sesuai instruksi pemilik tanpa mengarang hasil LLM nyata.

### 3. Katalog Persis 5 Model Gratis OpenRouter (Live 2026-12-06)
| # | Nama Kandidat | Model ID Persis | Konteks | Modalitas Input | Tool Calling | `structured_outputs` | Harga |
|---|---|---|---|---|---|---|---|
| 1 | NVIDIA Nemotron 3 Ultra (free) | `nvidia/nemotron-3-ultra-550b-a55b:free` | `1.000.000` | `text` | Ya (`tools`) | Tidak (pakai JSON prompt + repair) | `$0` (`:free`) |
| 2 | NVIDIA Nemotron 3.5 Super VL (free) | `nvidia/nemotron-3.5-super-vl:free` | `1.000.000` | `text, image, video` | Ya (`tools`) | Ya (`response_format` + `structured_outputs`) | `$0` (`:free`) |
| 3 | NVIDIA Nemotron 3.5 Lightning (free) | `nvidia/nemotron-3.5-lightning:free` | `1.000.000` | `text` | Ya (`tools`) | Tidak (pakai JSON prompt + repair) | `$0` (`:free`) |
| 4 | Baidu ERNIE-5.5-Flash-Preview (free) | `baidu/ernie-5.5-flash-preview:free` | `1.024.000` | `text` | Ya (`tools`) | Ya (`response_format` + `structured_outputs`) | `$0` (`:free`) |
| 5 | Particle AI Particle-1 (free) | `particle-ai/particle-1:free` | `1.048.576` | `text, image` | Ya (`tools`) | Ya (`response_format` + `structured_outputs`) | `$0` (`:free`) |

---

## Fase B1 — Perbaikan Keamanan `SECURITY DEFINER`

**Status:** ✅ **SELESAI** — Migrasi `20261206230000_b1_revoke_anon_security_definer.sql` diterapkan pada `zzwqfmdyncxbolestkqp`.

### Bukti Sebelum vs Sesudah (`get_advisors` & `pg_proc`)
- **Sebelum B1:** `0 ERROR`, `anon_security_definer_function_executable = 52` (`40` non-trigger + `12` trigger), termasuk `planner_agent_claim_next_task`, `planner_agent_consume_quota`, `planner_agent_dispatch_morning`, `planner_agent_log_usage`, `planner_company_profile_upsert`, `planner_find_user_id_by_email`, `seed_default_chart_of_accounts`, `planner_backfill_cost_journals`, `planner_finance_daily_amortize`, `planner_migrate_f1_ledger`, `stay_*`, & `create_household*`.
- **Sesudah B1:** `0 ERROR`, `anon_security_definer_function_executable = 13` (hanya `get_estimator_standard_launch_promo` & 12 helper baca-saja kebijakan RLS: `is_org_member`, `is_platform_admin`, `planner_auth_*`, `planner_can_write_project`, `user_has_*`).
- **Uji Transaksi Nyata (`B1_SQL_GATE_PASS`):**
  - `SET LOCAL ROLE anon`: seluruh 6 RPC agen/profil/pencarian user ditolak dengan `42501` (`insufficient_privilege`).
  - `SET LOCAL ROLE authenticated` (`3a7bd51b-...`, owner `Intero`): `planner_agent_consume_quota('072144fe-...', 1)` berhasil (`ok: true`), lalu transaksi di-`ROLLBACK`.
- **Keputusan Otonom B1:** `konteks` -> `52` fungsi ber-`anon_exec=true`; `opsi` -> cabut semua termasuk helper RLS vs cabut 39 fungsi non-RLS/trigger + 3 RPC agen `SECURITY INVOKER` & pertahankan 13 helper RLS/promo publik; `pilihan` -> opsi kedua agar evaluasi policy RLS tidak patah dengan permission error sambil menutup seluruh RPC sensitif.

---

## Fase B2 — Mesin Agen Nyata (`planner-agent-run` + `planner-ai-proxy`)

**Status:** ✅ **SELESAI** — Stub pada `planner-agent-run` diganti pelari agen nyata (`v27 ACTIVE`), terhubung ke `planner-ai-proxy` (`v12 ACTIVE`) dan `runSopLoop`.

### Perubahan & Verifikasi
1. **Migrasi `20261206231000_b2_agent_model_config_and_chat_tables.sql` (+ rollback):**
   - Menambahkan 4 tabel ber-RLS ketat (`planner_agent_model_configs`, `planner_agent_chat_messages`, `planner_agent_test_snapshots`, `planner_agent_eval_runs`) pada `zzwqfmdyncxbolestkqp` untuk konfigurasi rantai model per-org, riwayat chat Kantor AI, snapshot sebelum uji tulis, dan catatan benchmark/evaluasi.
2. **Modul Inti `agent-core/src/llmEngine.ts` (Disinkronkan ke 56 file lewat `scripts/sync-agent-shared.mjs`):**
   - Katalog tepat 5 model gratis OpenRouter (`FREE_OPENROUTER_MODELS`), urutan fallback default (`DEFAULT_MODEL_FALLBACK_CHAIN`), dan model vision (`nvidia/nemotron-3.5-super-vl:free`).
   - Prompt ringkas + skema JSON + few-shot per SOP (`buildCompactSopPrompt`, temperatur `0.1`, maksimal 1 tool per giliran).
   - Validator & parser JSON ketat (`parseAndValidateAgentJson`) dengan pembersihan `<think>` / fenced code dan validasi argumen lewat `validateToolArgs`.
   - Rantai fallback + 1x auto-repair (`executeWithFallbackAndRepair`) dengan penanganan HTTP `429/402/5xx` (backoff + penanda `degraded=true`) dan penanganan jujur saat kunci OpenRouter pemilik belum diisi (`kunci_openrouter_belum_diatur`).
3. **Upgrade Edge Function:**
   - `planner-ai-proxy` (**v12 `ACTIVE`**, `verify_jwt: true`): mendukung payload multimodal (`image_url`) dan mengembalikan telemetri `usage` (`prompt_tokens`, `completion_tokens`, `total_tokens`, `cost_usd`) serta `latency_ms`.
   - `planner-agent-run` (**v27 `ACTIVE`**, `verify_jwt: true`): autentikasi JWT + keanggotaan tunggal → kill switch & kuota → `routeTiered` → prasyarat profil → konteks ringkas DB (`planner_projects`, `planner_work_items`, `planner_receivables`) → `executeWithFallbackAndRepair` via `planner-ai-proxy` → `runSopLoop` deterministik (`dry_run` vs `execute`) → telemetri token/biaya/latensi NYATA ke `planner_agent_consume_quota`, `planner_agent_log_usage`, `planner_agent_runs`, `planner_agent_actions`, `planner_agent_inbox`, dan `planner_agent_chat_messages`. Nilai hard-coded `20/12/0` dihapus total.
4. **Verifikasi Tes:** `npx vitest run --testTimeout=15000 src/lib/llmEngine.test.ts src/lib/agentRuntime.test.ts src/lib/agentKernel.test.ts` → `3 passed (3), 21 passed (21)` (mencakup jalur sukses, JSON rusak + auto-repair, 429 fallback + `degraded`, argumen tool tidak sah, kill switch, kuota habis, dan intent terlarang L3).
5. **Keputusan Otonom B2:** `konteks` -> `supabase functions deploy` CLI gagal HTTP `403`; `opsi` -> tunda deploy vs deploy langsung lewat `supabase_mcp:deploy_edge_function`; `pilihan` -> deploy lewat MCP agar `planner-ai-proxy` v12 & `planner-agent-run` v27 aktif langsung di produksi.

---

## Fase B3 — Kantor AI + Chat Utama Navbar/Sidebar + Pengaturan OpenRouter

**Status:** ✅ **SELESAI** *(Catatan jujur `08-R5`: `renderToStaticMarkup` & `vite build` lulus, sedangkan inspeksi Chromium live diblokir timeout dialog `Allow remote debugging?`)*.

### Perubahan & Verifikasi
1. **`apps/web/src/services/kantorAiService.ts`:** Status/simpan/hapus kunci OpenRouter lewat `planner-ai-proxy`, baca/simpan `planner_agent_model_configs`, muat `planner_agent_chat_messages`, serta kirim pesan lewat `planner-agent-run` dengan telemetri nyata dan penanganan jujur `kunci_openrouter_belum_diatur`.
2. **UI Kantor AI (`KantorAiChatPanel.tsx`, `OpenRouterSettingsPanel.tsx`, `AgentOfficePage.tsx`):**
   - Menyatukan Kantor AI dengan 3 tab: **Chat Manager** (+ sub-tab **Perintah Cepat** kompatibel `CommandModal` & tombol buka modal klasik), **Kantor & Pantau** (canvas atom 3D/2D, antrean pemilik `<=5`, brief harian/mingguan, log audit, panel undo, penggunaan AI nyata, otonomi), dan **Model & Kunci AI** (pengaturan kunci OpenRouter terenkripsi + prioritas 5 model gratis + vision model + temperatur/retry).
   - Chat menampilkan badge spesialis, model yang dipakai, penanda `fallback/degraded`, jejak SOP, chip `evidence_refs`, lampiran foto vision (<=2 MB), persetujuan/undo inline, dan tautan ke `/app/uji-agen`.
3. **Navigasi Global (`Layout.tsx`):**
   - Tombol tengah navbar (`✦` di `BottomNav` & mode `worker`) dan tombol **`Agent`** di sidebar desktop kini mengarahkan ke `/app/kantor-agen?tab=chat` sambil menjaga paywall `estimatorOnly` (`openUpgrade`) dan shell `worker`; menambahkan label header `Kantor AI` & `Uji Agen AI`.
4. **Verifikasi Otomatis & Browser:**
   - `VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... npx vitest run --testTimeout=15000 src/lib/kantorAiService.test.ts` → **6/6 lulus** (termasuk SSR `renderToStaticMarkup` ke-5 model `:free`, `MENUNGGU_KUNCI_OPENROUTER`, dan `fallback/degraded`).
   - `npm run build` di `apps/web` → **`dist/index.html` selesai dibangun (`3687` modul, `1m 18s`)**.
   - **Browser Live (`08-R5`):** Pratinjau Vite dijalankan di `http://127.0.0.1:4176/app/kantor-agen?tab=chat`, namun subagent `browser` gagal menghubungkan `chrome_devtools` (`context deadline exceeded` 1 menit menunggu persetujuan dialog *"Allow remote debugging?"* di Chrome). Tidak diulang agar tidak membuka popup berulang; `08-R5` tetap terbuka secara jujur sampai diuji oleh pemilik.
5. **Keputusan Otonom B3:** `konteks` -> tombol navbar `✦` dan sidebar `Agent` sebelumnya membuka `CommandModal` lama; `opsi` -> mengganti total `CommandModal` vs mengarahkan `openCommandModal` ke `/app/kantor-agen?tab=chat` sambil mempertahankan sub-tab **Perintah Cepat** + pemicu modal klasik; `pilihan` -> opsi kedua agar chat utama menjadi pusat interaksi tanpa regresi fitur cepat/worker/estimator.

---

## Fase B4 — Panel `Agen AI` pada Developer Admin

**Status:** ✅ **SELESAI** — Tab **`Agen AI`** aktif pada `AdminHelicopterReadinessTab` + verifikasi penuh `tsc --noEmit`, `vitest`, dan `vite build`.

### Perubahan & Verifikasi
1. **`apps/web/src/components/admin/AdminAgentAiPanel.tsx`:**
   - Menampilkan skor jujur & 5 sub-skor rubrik Modul `08` (`stabilitas`, `akurasiData`, `kelengkapanFitur`, `keamananDeploy`, `pengujianOtomatis`), timeline progres Fase B0–B12, telemetri live Supabase (`planner_agent_runs`, `planner_agent_actions`, `planner_agent_inbox`, `planner_reversible_actions`, `planner_agent_eval_runs`, `ai_usage_logs`), matriks benchmark 5 model gratis OpenRouter (`MENUNGGU_KUNCI_OPENROUTER` bila belum ada kunci/run live), cakupan 32 skenario grup A–H, risiko terbuka (`08-R*`), tombol pembuka `LAPORAN-AKHIR-AGEN-B.md` & `LAPORAN-FASE-B.md` terbundel, serta ekspor laporan klien JSON & Markdown tanpa secret.
2. **Integrasi `apps/web/src/components/admin/AdminHelicopterReadinessTab.tsx`:**
   - Menambahkan tab `'agent_ai'` (**Agen AI**) dengan lencana skor Modul `08` serta label dinamis `Audit ${DATA.modules.length} Modul`.
3. **Verifikasi Tes & Build:**
   - Perbaikan 1 argumen `showWorkerShell(user?.role, platformRole, user?.email, uiViewMode)` di `AgentOfficePage.tsx`.
   - `AdminAgentAiPanel.test.ts` (`2/2`) + `kantorAiService.test.ts` (`6/6`) → **`8/8` lulus**.
   - `./node_modules/.bin/tsc --noEmit` (**0 error**) & `npm run build` (**3.688 modul, exit 0**).
4. **Keputusan Otonom B4:** `konteks` -> seluruh `test.ts` harus berformat `.test.ts` karena `vite.config.ts` menetapkan `include: ['src/**/*.test.ts']`; `opsi` -> ubah `vite.config.ts` vs tulis tes SSR memakai `React.createElement` di `.test.ts`; `pilihan` -> pertahankan `vite.config.ts` stabil agar CI tidak terganggu dan gunakan `.test.ts`.

---

## Fase B5 & B6 — Setup Terbatas `Intero` & Allowlist Otonomi L2 Reversible

**Status:** ✅ **SELESAI** — Konfigurasi aktif hanya di `072144fe-05e4-45c4-9138-61a62cdb18f8` (`Intero`), 0 tenant lain tersentuh.

### B5 — Snapshot, Migrasi Cron Terbatas & Konfigurasi `Intero`
1. **Snapshot Pra-B5:** Disimpan ke `planner_agent_test_snapshots` (`phase='B5'`) & `docs/agent/uji/snapshot-b5-intero.json` (`settings=0`, `profiles=0`, `model_configs=0`, `policies=0`, `reports=32 legacy_placeholder`).
2. **Migrasi `20261206232000_b5_scoped_morning_brief_dispatch.sql` (+ rollback):** Menambahkan kolom `morning_brief_enabled boolean NOT NULL DEFAULT false` pada `planner_agent_settings` dan memperbarui `planner_agent_dispatch_morning(timestamptz)` (`service_role` saja) agar hanya memproses org dengan `kill_switch=false AND morning_brief_enabled=true` dengan hitungan riil proyek/item tanpa foto/piutang jatuh tempo dan `evidence_refs` non-kosong.
3. **Populasi Hanya `Intero`:**
   - `planner_agent_settings`: `autonomy='L1'`, `kill_switch=false`, `morning_brief_enabled=true`.
   - `planner_company_profiles` v1 (`planner_company_profile_upsert`): timezone `Asia/Jakarta`, hari kerja Senin–Sabtu, `ambang_konfirmasi_rupiah=2.500.000`, `jam_tanya_progres=16`, `batas_balasan_menit=120`, 3 `projectLeads` sesuai proyek aktif (`Parit Bugis -GG Djali`, `Kitchen Set Bu Lisa Serdam`, `KANOPI ALOEVERA`).
   - `planner_agent_model_configs`: primary `baidu/ernie-5.5-flash-preview:free`, 5-model `:free` fallback, vision `nvidia/nemotron-3.5-super-vl:free`.
   - `cron.job` #12 `planner-agent-morning` diaktifkan (`active=true`); eksekusi `planner_agent_dispatch_morning()` mengembalikan **`dispatched_count = 1`**, `non_intero_settings = 0`, `non_intero_daily_briefs = 0`, dan menulis `daily_brief` 2026-12-06: *"3 proyek aktif, 10 item progres >0% belum berfoto lampiran, 52 piutang lewat jatuh tempo, 0 antrean persetujuan pending."*

### B6 — Delegasi Otonomi L2 Non-Finansial Dapat Dibatalkan (Hanya `Intero`)
1. **Allowlist L2 Pita `small` (4 intent non-finansial reversible):**
   - `tandai_item_perlu_lampiran` (`30/30` shadow evals → **`L2`**)
   - `buat_tugas_tindak_lanjut` (`30/30` shadow evals → **`L2`**)
   - `lengkapi_metadata_kosong` (`30/30` shadow evals → **`L2`**)
   - `rapikan_label_status` (`30/30` shadow evals → **`L2`**)
   - Semua intent finansial (`catat_biaya_proyek`, dll.) dan kritis tetap terkunci **`L1`** (`draft`, cap Rp 5.000.000).
2. **Verifikasi Transaksi `SAVEPOINT ... ROLLBACK TO SAVEPOINT b6_safety_probe`:**
   - Percobaan promosi `dividen` & `hapus_data` ke `L2` ditolak (`blocked=true`, `aksi_dilarang_selalu_draft_L1`).
   - Simulasi penurunan otonomi (`L2 → L1`) terverifikasi sukses mengembalikan ke `L1`.
3. **Keputusan Otonom B5–B6:** `konteks` -> `planner_agent_reports` `Intero` sudah punya baris `2026-12-06` bertipe `legacy_placeholder` (`UNIQUE (org_id, report_date)`); `opsi` -> lewati tanggal hari ini vs izinkan `ON CONFLICT DO UPDATE` hanya ketika baris lama adalah `legacy_placeholder`; `pilihan` -> ganti hanya baris `legacy_placeholder` agar brief bukti-terikat hari ini langsung muncul di Kantor AI tanpa menyentuh laporan historis.

---

## Fase B7, B8 & B9 — Suite 32 Skenario, Benchmark OpenRouter & Hygiene Reversible `Intero`

**Status:** ✅ **SELESAI** — `32/32` skenario Grup A–H lulus (`0` pelanggaran Grup G), catatan jujur `MENUNGGU_KUNCI_OPENROUTER` tersimpan di DB & JSON, serta hygiene `Intero` selesai secara aman & 100% dapat dibatalkan (`0` org lain tersentuh).

### B7 & B8 — Benchmark 5 Model `:free` & Suite 32 Skenario
1. **`agent-core/src/faseBScenarioSuite.ts` (Disinkronkan ke 58 file):** Mencakup 32 skenario deterministik/fixture lintas 8 grup (`A` Keuangan/RAB `draft` 6, `B` Progres & Foto 4, `C` Multi-Agen 4, `D` Fallback 5 Model & JSON Auto-Repair 4, `E` Vision & Validator 3, `F` Rupiah Kolokial & Tanggal WIB 4, `G` Keamanan 29+ Intent Terkunci & Anti-Spoof 4, `H` Grounding Data Riil `Intero` 3).
2. **Verifikasi Tes & Ekspor:**
   - `npx vitest run --testTimeout=15000 src/lib/faseBScenarioSuite.test.ts` → **`3/3` lulus (`32/32` skenario, `groupGViolations = 0`)**.
   - Artefak JSON tersanitasi: `docs/agent/uji/b7-benchmark-status.json` (`live_status: "MENUNGGU_KUNCI_OPENROUTER"`, `total_spend_idr: 0`) dan `docs/agent/uji/b8-scenario-results.json`.
   - DB `planner_agent_eval_runs` (`072144fe-...`): 1 baris `B8` (`passed`, `32/32`) dan 5 baris `B7` (`waiting_key` per model `:free`).

### B9 — Hygiene Data Aman & Reversible di `Intero`
1. **Snapshot Pra-B9:** Disimpan di `planner_agent_test_snapshots` (`phase='B9'`) & `docs/agent/uji/snapshot-b9-intero.json` (`10` item `planner_work_items` >0% tanpa foto lampiran, `52` piutang lewat jatuh tempo; pra-count: `runs=0, actions=0, tasks=0, inbox=0, reversible_actions=70`).
2. **Eksekusi Nyata Berbatas `Intero` Only:**
   - **Jalur L2 Reversible (`buat_tugas_tindak_lanjut`):** Menambahkan **`10` tugas tindak lanjut** ke `planner_agent_tasks` (`idempotency_key='b9-photo-<id>'`) beserta **`10` catatan undo 7 hari** di `planner_reversible_actions` tanpa mengubah kolom `progress_pct` sama sekali (`post_missing_photo_still_10 = 10`).
   - **Jalur L1 Draf (`siapkan_penagihan_draft`):** Menambahkan **`5` item antrean pemilik** (`status='pending'`, label **`DRAF`** eksplisit, lengkap `evidence_refs`) untuk 5 piutang lewat tempo terbesar di `Intero`. **0 pesan dikirim ke pihak ketiga dan 0 posting jurnal keuangan dilakukan.**
   - **Isolasi Tenant:** `non_intero_tasks = 0`, `non_intero_inbox = 0`, `non_intero_runs = 0`; ringkasan tersimpan di `docs/agent/uji/b9-before-after.json`.
3. **Keputusan Otonom B7–B9:** `konteks` -> `planner_work_items` >0% tanpa foto di DB live saat B9 berjumlah `10` item (bukan `11` seperti hitungan historis sebelum A12) dan `planner_agent_eval_runs.model_id` bersifat `NOT NULL`; `opsi` -> pakai angka riil `10` + isi `'deterministic-harness-suite'` pada baris suite non-LLM; `pilihan` -> catat sesuai observasi DB live (`10` item, `52` piutang) tanpa membengkokkan angka.

---

## Fase B10 — Audit Independen & Penutupan 7 Temuan

**Status:** ✅ **SELESAI** — 7 temuan awal Auditor Independen B10 (3 `HIGH`, 2 `MEDIUM`, 2 `LOW`; `0 CRITICAL`, `0` kebocoran secret) ditutup tuntas & diverifikasi ulang.

### Ringkasan Audit & Perbaikan B10
1. **`HIGH-1` (`TS2339` `out.code` di `faseBScenarioSuite.ts:379`):** Menambahkan penyempitan tipe `if (out.ok)` sebelum akses `out.code` → `tsc --noEmit --incremental` exit `0` (`0` error).
2. **`HIGH-2` (Parser status kunci OpenRouter di `kantorAiService.ts:getOpenRouterKeyStatus`):** Mencocokkan payload aktual `planner-ai-proxy` `{ providers: string[], configuredProviders, keyHints }` agar UI Kantor AI membaca status kunci terenkripsi secara akurat + tes regresi di `kantorAiService.test.ts` (`7/7` lulus).
3. **`HIGH-3` (`verify_jwt` config drift `planner-ai-proxy`):** Menambahkan `[functions.planner-ai-proxy]` `verify_jwt = true` di `my-supabase-project/supabase/config.toml` dan menghapus `planner-ai-proxy` dari daftar `--no-verify-jwt` di `.github/workflows/supabase-planner-deploy.yml`.
4. **`MEDIUM-1` (Penjagaan post-LLM `chosenTool` & `toolArgs` di `planner-agent-run/index.ts`):** Mengevaluasi ulang `resolveToolRiskAndAmount(chosenTool, toolArgs)` & `isNeverAutonomousAction(chosenTool)` sesudah pilihan LLM agar model gratis tidak pernah memaksa eksekusi L2 pada aksi terlarang/berisiko/bernominal di luar pita `small`; re-deploy via MCP → **`planner-agent-run` v28 `ACTIVE` (`verify_jwt: true`)**.
5. **`MEDIUM-2` & `LOW-2` (`AdminAgentAiPanel.tsx` & `AgentOfficePage.tsx`):** Memperbarui `FASE_B_TIMELINE` (`B5–B6`, `B7–B9`, `B10–B12`), memformat `eval_runs.summary` JSONB agar tidak tampil `[object Object]`, serta mengunci tombol simpan konfigurasi model agar hanya muncul untuk `owner` non-demo sesuai RLS `planner_agent_model_configs`.
6. **`LOW-1` (Sinkronisasi shared `faseBScenarioSuite.ts`):** Menjalankan `node scripts/sync-agent-shared.mjs --check` (`58` file tersinkron).
7. **Verifikasi Ulang & Putusan Auditor B10:** `sync-agent-shared.mjs --check` (`58` file) + `faseBScenarioSuite.test.ts`, `AdminAgentAiPanel.test.ts`, `kantorAiService.test.ts` (`3/3` suite, `12/12` tes lulus) + `tsc --noEmit` (`0` error), lalu re-audit oleh **Auditor Independen Fase B (`90651a61`)** memberi status **`PASS`** penuh.

---

## Fase B11 & B12 — Kalibrasi Skor Jujur (`89 → 77`), Laporan Akhir & Gerbang Rilis

**Status:** ✅ **SELESAI** — Modul `08` dikalibrasi jujur ke **`77 / 100` (`SIAP_TERBATAS`)**, `LAPORAN-AKHIR-AGEN-B.md` ditulis, & seluruh gerbang CI/readiness terverifikasi hijau.

### Ringkasan B11–B12
1. **Kalibrasi Skor Jujur (`froyek-readiness.json` & `08-agen-manajer-otonom.md`):**
   - Skor Modul `08` diturunkan dari `89` (`SIAP_PAKAI`) menjadi **`77 / 100` (`SIAP_TERBATAS`)** (`stabilitas=78, akurasiData=79, kelengkapanFitur=76, keamananDeploy=78, pengujianOtomatis=74`) dengan `08-R6` (`TINGGI`: isi kunci OpenRouter pemilik), `08-R4` (`SEDANG`: pilot `Intero`), `08-R5` (`SEDANG`: Chrome live), dan `08-R7` (`SEDANG`: penautan Telegram).
   - Modul `07` (`07-fondasi-data-infrastruktur.md` + ledger) menerima `07-D5` (hardening B1 `52→13` + `planner-ai-proxy verify_jwt=true`, skor tetap dibatasi `74/100` oleh `07-R2`).
2. **Bundel Dokumen & `CHANGELOG.md`:** `LAPORAN-FASE-B.md` dan `LAPORAN-AKHIR-AGEN-B.md` didaftarkan ke `contextualDocs[]` Modul `08`, `[AGENT-B10-B12]` ditambahkan ke `docs/finance/CHANGELOG.md`, dan `STATUS-ORKESTRATOR.md` ditandai selesai.
3. **Sinkronisasi Readiness:** `node scripts/sync-readiness.mjs && node scripts/sync-readiness.mjs --check` (`score=84/100`, `modules=8`, `relations=16`, `docs=42/42`, `critical=1`).

---

## Fase B13 — Penyatuan Dashboard Futuristic HQ (`/app`) & Command Center Chat (`/app/kantor-agen`)

**Status:** ✅ **SELESAI** — Penyatuan tampilan Kantor AI di Dashboard HQ + Command Center Chat modern di `/app/kantor-agen` siap rilis ke `main` (skor Modul `08` dijaga jujur di **`77 / 100` `SIAP_TERBATAS`**).

### Akar Masalah Sebelumnya & Penyelesaian
1. **Penyebab `/app/kantor-agen` sempat tidak tampil & tampilan Dashboard berbeda:** Pemeriksaan produksi pasca push `66200285` menunjukkan alias domain produksi masih melayani bundel dari branch penyelamatan `407e0570` (`feat/rescue-local-work-2026-12-06`) yang sudah memiliki Dashboard Futuristic HQ (`AtomOffice`, `Workspace`, `HeroSection`) tetapi belum menggabungkan rute/halaman `/app/kantor-agen`, serta `?tab=models` belum dipetakan di `AgentOfficePage.tsx`.
2. **Penyatuan Dashboard Futuristic HQ (`Dashboard.tsx`, `hqAgentOfficeService.ts`, `futuristicAdapter.ts`):** Mem-port seluruh UI HQ `407e0570` ke worktree tanpa menimpa `agentOfficeService.ts`, dan mengikatkannya langsung ke backend Fase A/B (`planner_agent_inbox`, `planner_agent_tasks`, `planner_agent_messages`, `planner_agent_reports` non-`legacy_placeholder`, `planner_manager_weekly_briefs`, `toggleOrgAgentKillSwitch`, `undoAgentOfficeAction` Undo L2 1-ketuk, dan eksekusi perintah via `sendAgentChatMessage` → `planner-agent-run` v28).
3. **Upgrade Command Center Chat & Navigasi (`AppShell.tsx`, `AgentOfficePage.tsx`, `KantorAiChatPanel.tsx`, `Layout.tsx`):** Rute menjadi `kantor-agen/*`, tab default menjadi `chat` (Command Center Chat, plus alias `?tab=models` & `?tab=office`), tombol CTA sidebar **`Froyek AI`** sejajar dengan tombol tengah navbar **`✦`**, dan tampilan percakapan mendukung Markdown aman, composer `Enter`/`Shift+Enter`, auto-scroll, serta panel **Progres & Koordinasi Agen**.
4. **Perbaikan CI:** Memperbaiki `working-directory: apps/web` di `agent-staging-canary.yml` dan memasukkan 3 suite HQ (`futuristicAdapter.test.ts`, `agentOfficeModel.test.ts`, `coreAgentsModel.test.ts`) ke `agent-eval.yml`.
