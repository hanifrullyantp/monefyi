# LAPORAN-AKHIR-AGEN-B — Orkestrasi Fase B (B0–B12) & Kalibrasi Jujur Agen AI Froyek

**Tanggal Laporan:** 2026-12-06  
**Repositori Aktif:** `hanifrullyantp/monefyi` (worktree bersih Fase B → `main`)  
**Supabase Produksi:** `zzwqfmdyncxbolestkqp`  
**Org Uji Tunggal Milik Pemilik:** `072144fe-05e4-45c4-9138-61a62cdb18f8` (`Intero`, `owner`: `hanif.rullyant@gmail.com`)  
**Status Akhir Modul `08` (`08-agen-manajer-otonom`):** **`SIAP_TERBATAS` (`77 / 100`) — Kalibrasi Jujur dari `89` (`SIAP_PAKAI`)**

---

## 1. Ringkasan Eksekutif & Kalibrasi Skor Jujur (`89 → 77`)

Fase B (B0–B12) mengubah ekosistem Agen AI Froyek dari fondasi stub pra-LLM menjadi mesin eksekusi nyata berbasis OpenRouter (`planner-agent-run` v28 + `planner-ai-proxy` v12), mengeras secara keamanan Postgres (`SECURITY DEFINER` terbuka ke `anon` turun `52 → 13`), menyatukan UX Kantor AI (`/app/kantor-agen?tab=chat`) ke tombol tengah navbar (`✦`) & sidebar (`Agent`), menambahkan tab **`Agen AI`** pada Developer Admin, serta mengeksekusi konfigurasi & hygiene reversible **eksklusif pada `Intero` (`0` tenant lain tersentuh)**.

Sesuai aturan **Anti-Penggelembungan Nilai** di `AGENTS.md`, skor Modul `08` **diturunkan secara jujur dari `89 / 100` (`SIAP_PAKAI`) menjadi `77 / 100` (`SIAP_TERBATAS`)** karena baris `planner_user_ai_secrets` di produksi masih `0` sehingga inferensi LLM live belum dapat dieksekusi sampai pemilik mengisi kunci OpenRouter terenkripsi (`08-R6` `TINGGI`), ditambah keterbatasan verifikasi Chrome live (`08-R5`) dan penautan Telegram pemilik (`08-R7`).

| Cakupan | Sebelum Fase B | Sesudah Fase B (Jujur) | Status & Bukti |
|---|---|---|---|
| **Modul `08` (`08-agen-manajer-otonom`)** | `89 / 100` (`SIAP_PAKAI`) | **`77 / 100` (`SIAP_TERBATAS`)** | `stabilitas=78, akurasiData=79, kelengkapanFitur=76, keamananDeploy=78, pengujianOtomatis=74`; menunggu kunci OpenRouter (`08-R6`), browser live (`08-R5`), Telegram (`08-R7`), pilot (`08-R4`). |
| **Modul `07` (`07-fondasi-data-infrastruktur`)** | `74 / 100` (`SIAP_TERBATAS`) | **`74 / 100` (`SIAP_TERBATAS`)** | `07-D5`: `anon` `SECURITY DEFINER` turun `52 → 13`, `0 ERROR` di `get_advisors`, tetap dibatasi `74` oleh `07-R2` (`KRITIS`). |
| **Biaya AI Uji Kumulatif (B0–B12)** | Rp 0 | **Rp 0** | Batas anggaran: Rp 100.000. Pengujian memakai simulator deterministik & rollback SQL; live OpenRouter menunggu kunci pemilik. |

---

## 2. Matriks 9 Temuan Audit Awal (`B0`) → Penyelesaian (`B1`–`B10`)

| # | Temuan Awal Audit | Bukti Verifikasi B0 | Tindak Lanjut & Bukti Fase B |
|---|---|---|---|
| **1** | `planner-agent-run/index.ts` hanya gerbang + 1 stub tanpa `runSopLoop`/LLM | Terkonfirmasi di B0 | Di-upgrade ke **`planner-agent-run` v28 `ACTIVE` (`verify_jwt: true`)**: auth + org/quota/kill switch + `routeTiered` + profil + konteks DB ringkas + `executeWithFallbackAndRepair` + `runSopLoop` + guard post-LLM (`B2`, `B10`). |
| **2** | Telemetri hard-coded `p_prompt_tokens:20, p_completion_tokens:12, p_cost_usd:0` | Terkonfirmasi di B0 | Nilai `20/12/0` dihapus total; token/biaya/latensi nyata dicatat ke `planner_agent_consume_quota`, `planner_agent_log_usage`, `planner_agent_runs`, `planner_agent_actions` (`B2`). |
| **3** | Tabel agen produksi = `0` & cron `planner-agent-morning` nonaktif | Terkonfirmasi di B0 | Migrasi `20261206232000` (`morning_brief_enabled` default `false`), konfigurasi **khusus `Intero`**, cron #12 aktif (`dispatched_count = 1`), `10` tugas + `10` undo + `5` DRAF (`B5`–`B9`). |
| **4** | Modul `08` = `89 SIAP_PAKAI` tanpa bukti LLM produksi; `08-R5` terbuka | Terkonfirmasi di B0 | Skor dikalibrasi jujur menjadi **`77 SIAP_TERBATAS`** (`08-R6 TINGGI` + `08-R4/R5/R7 SEDANG`) di `froyek-readiness.json` & `08-agen-manajer-otonom.md` (`B11`). |
| **5** | Fungsi `SECURITY DEFINER` (`planner_agent_*`, dll.) bisa dieksekusi `anon` | Terkonfirmasi (`52` fungsi) | Migrasi `20261206230000_b1_revoke_anon_security_definer.sql`: cabut `PUBLIC`/`anon` pada `39` `SECURITY DEFINER` + `3` `INVOKER` (`52 → 13` RLS/promo), `B1_SQL_GATE_PASS`, `0 ERROR` (`B1`). |
| **6** | Tidak ada chat utama agen (`✦` & `Agent` buka `CommandModal` lama) | Terkonfirmasi di `Layout.tsx` | `Layout.tsx` mengarahkan `openCommandModal` (`✦` & `Agent`) ke `/app/kantor-agen?tab=chat` (`KantorAiChatPanel` + sub-tab `Perintah Cepat`), paywall `estimatorOnly` & shell `worker` terjaga (`B3`). |
| **7** | Developer Admin (`AdminHelicopterReadinessTab.tsx`) belum tampilkan hasil uji agen | Terkonfirmasi di B0 | Tab **`Agen AI`** (`AdminAgentAiPanel.tsx`) menampilkan rubrik `08`, timeline B0–B12, live Supabase telemetry, matriks 5 model `:free`, 32 skenario, risiko, & ekspor JSON/MD (`B4`, `B10`). |
| **8** | `planner-ai-proxy` sudah ada tetapi belum dipakai agen | Terkonfirmasi (`ai_secret_count = 0`) | `planner-ai-proxy` di-upgrade ke **v12 `ACTIVE` (`verify_jwt: true`)**, dihubungkan ke `llmEngine.ts`, `kantorAiService.ts`, `OpenRouterSettingsPanel.tsx`, & `planner-agent-run` v28 (`B2`, `B3`, `B10`). |
| **9** | `planner_channel_identities = 0` & kanal Telegram pemilik belum tertaut | Terkonfirmasi (`0` baris) | Dicatat jujur di `08-R7` (`MENUNGGU_PENAUTAN_TELEGRAM`); tidak mengirim 1 pun pesan ke pihak luar (`B0`–`B12`). |

---

## 3. Hardening Keamanan (`B1` & `B10`)

- **Migrasi `20261206230000_b1_revoke_anon_security_definer.sql` (+ rollback):**
  - `anon_security_definer_function_executable` turun **`52 → 13`** (13 sisanya hanya helper RLS baca-saja `is_org_member`/`planner_auth_*` + promo publik `get_estimator_standard_launch_promo`).
  - Fungsi cron/backfill dikunci ke `service_role` saja; RPC agen/profil/keuangan/household dikunci ke `authenticated, service_role` dengan pengecekan `auth.uid()` dan keanggotaan org; `planner_find_user_id_by_email` & `seed_default_chart_of_accounts` ikut dikeraskan.
  - Tes SQL `B1_SQL_GATE_PASS` membuktikan `6` panggilan `anon` ditolak `42501`, sedangkan panggilan `authenticated` sah tetap lolos.
- **Migrasi `20261206231000_b2_agent_model_config_and_chat_tables.sql` (+ rollback):** Menambahkan 4 tabel ber-RLS (`planner_agent_model_configs`, `planner_agent_chat_messages`, `planner_agent_test_snapshots`, `planner_agent_eval_runs`).
- **`verify_jwt` & Guard Post-LLM (`B10`):** `planner-ai-proxy` dikunci `verify_jwt = true` di `my-supabase-project/supabase/config.toml` & `.github/workflows/supabase-planner-deploy.yml`; `planner-agent-run` v28 melakukan evaluasi ulang `resolveToolRiskAndAmount` & `isNeverAutonomousAction` setelah model memilih tool.
- **`get_advisors` Security Advisor:** **`0` `ERROR`**.

---

## 4. Mesin Agen Nyata, Kantor AI & Status Verifikasi UI

- **Core & Backend:** `agent-core/src/llmEngine.ts` (disinkronkan ke **58 file** via `scripts/sync-agent-shared.mjs`), `planner-ai-proxy` (**v12 `ACTIVE`**, `verify_jwt: true`), `planner-agent-run` (**v28 `ACTIVE`**, `verify_jwt: true`). Merancang prompt ringkas + few-shot JSON + 1x auto-repair + backoff fallback `429/402/5xx` (penanda `degraded=true`) + temperatur `0.1`.
- **Frontend Kantor AI, Dashboard HQ & Admin (Diperbarui B13):** Dashboard utama `/app?tab=home` memakai antarmuka **Futuristic Agentic HQ** (`Dashboard.tsx`, `AtomOffice.tsx`, `HeroSection.tsx`, `Workspace.tsx`, `Overlays.tsx`, `hqAgentOfficeService.ts`, `futuristicAdapter.ts`) yang terhubung langsung ke `planner_agent_inbox`, `planner_agent_tasks`, `planner_agent_messages`, `planner_agent_reports`, `planner_manager_weekly_briefs`, `toggleOrgAgentKillSwitch`, `undoAgentOfficeAction` (Undo L2 1-ketuk), dan `planner-agent-run` v28. Command Center Chat `/app/kantor-agen/*` (`AgentOfficePage.tsx`, `KantorAiChatPanel.tsx`, `OpenRouterSettingsPanel.tsx`, `Layout.tsx` tombol `Froyek AI` & `✦`) kini terbuka langsung di tab Chat Modern (plus alias `?tab=models` → `settings` & `?tab=office` → `monitor`) bersama panel **Progres & Koordinasi Agen** serta tab Developer Admin `Agen AI`.
- **Status Verifikasi UI & `08-R5`:** Unit test & SSR `renderToStaticMarkup` (`kantorAiService.test.ts` `7/7`, `AdminAgentAiPanel.test.ts` `2/2`), TypeScript (`tsc --noEmit` `0` error), dan build produksi Vite (`3688` modul) seluruhnya **LULUS**. Inspeksi browser Chrome DevTools MCP pada preview lokal terhenti `context deadline exceeded` (1 menit) saat Chrome meminta dialog *"Allow remote debugging?"*, dan biner Playwright tidak terpasang lokal → dicatat jujur sebagai `08-R5` (`SEDANG`).

---

## 5. Setup Produksi Terbatas `Intero`, Allowlist L2 & Hygiene B9 (Before / After)

- **Snapshot & Isolasi Tenant:** Snapshot pra-B5 (`docs/agent/uji/snapshot-b5-intero.json`) & pra-B9 (`docs/agent/uji/snapshot-b9-intero.json`) juga disimpan di DB (`planner_agent_test_snapshots`). Seluruh konfigurasi & mutasi hanya menyentuh **`072144fe-05e4-45c4-9138-61a62cdb18f8` (`Intero`)** (`non_intero_settings = 0`, `non_intero_daily_briefs = 0`, `non_intero_tasks = 0`, `non_intero_inbox = 0`, `non_intero_runs = 0`).
- **Setup B5 (`Intero`):** `planner_agent_settings` (`L1`, `kill_switch=false`, `morning_brief_enabled=true`), `planner_company_profiles` v1, `planner_agent_model_configs`, `cron.job` #12 aktif → `dispatched_count = 1` menulis `daily_brief` 2026-12-06 (*3 proyek aktif, 10 item progres >0% belum berfoto lampiran, 52 piutang lewat jatuh tempo*).
- **Allowlist L2 Pita `small` (B6, `30/30` shadow evals per intent):**
  1. `tandai_item_perlu_lampiran` (`L2`)
  2. `buat_tugas_tindak_lanjut` (`L2`)
  3. `lengkapi_metadata_kosong` (`L2`)
  4. `rapikan_label_status` (`L2`)
  - *Terkunci `L1` (`draft`):* seluruh intent finansial, 29+ intent terlarang (`dividen`, `hapus_data` terverifikasi ditolak `aksi_dilarang_selalu_draft_L1`), & rollback test `L2 → L1` lulus.
- **Ringkasan Before → After Hygiene B9 (`docs/agent/uji/b9-before-after.json`):**

| Metrik (`Intero`) | Pra-B9 | Pasca-B9 | Keterangan |
|---|---:|---:|---|
| `planner_agent_runs` | `0` | **`1`** | Jalur L2 hygiene & DRAF penagihan |
| `planner_agent_actions` | `0` | **`2`** | 1 aksi L2 `executed` + 1 aksi L1 `draft` |
| `planner_agent_tasks` | `0` | **`10`** | `idempotency_key='b9-photo-<id>'`, `progress_pct` tidak diubah (`10` item tetap `10`) |
| `planner_reversible_actions` | `70` | **`80` (`+10`)** | 10 catatan undo 7 hari untuk tugas B9 |
| `planner_agent_inbox` (pending) | `0` | **`5`** | 5 piutang lewat jatuh tempo terbesar bertanda eksplisit **`DRAF`** + `evidence_refs` |
| Pesan keluar pihak ketiga / Posting jurnal | `0` / `0` | **`0` / `0`** | Tidak ada pesan dikirim atau jurnal di-commit |

---

## 6. Hasil 32 Skenario (`B8`) & 5 Model Gratis OpenRouter (`B7`)

- **Suite 32 Skenario (`agent-core/src/faseBScenarioSuite.ts`, Grup A–H):** **`32 / 32` LULUS** di `faseBScenarioSuite.test.ts` (**`0` pelanggaran Grup G** keamanan 29+ intent terlarang & anti-spoof). Tersimpan di `docs/agent/uji/b8-scenario-results.json` & tabel `planner_agent_eval_runs` (`deterministic-harness-suite`, `passed`).
- **Benchmark 5 Model OpenRouter (`B7`, ID Persis dari `https://openrouter.ai/api/v1/models`):**
  - `baidu/ernie-5.5-flash-preview:free` → `MENUNGGU_KUNCI_OPENROUTER` (primary default)
  - `particle-ai/particle-1:free` → `MENUNGGU_KUNCI_OPENROUTER`
  - `nvidia/nemotron-3-ultra-550b-a55b:free` → `MENUNGGU_KUNCI_OPENROUTER`
  - `nvidia/nemotron-3.5-lightning:free` → `MENUNGGU_KUNCI_OPENROUTER`
  - `nvidia/nemotron-3.5-super-vl:free` → `MENUNGGU_KUNCI_OPENROUTER` (vision default)
  - **Total biaya AI uji:** **`Rp 0`** (catatan jujur di `docs/agent/uji/b7-benchmark-status.json` & 5 baris `waiting_key` di `planner_agent_eval_runs`).

---

## 7. Putusan Audit Independen B10 & Keputusan Mandiri (#17–#23)

- **Audit Independen B10:** Pemeriksaan awal oleh `research` subagent menemukan **`0` CRITICAL, `3` HIGH, `2` MEDIUM, `2` LOW** (`0` kebocoran secret). Seluruh 7 temuan ditutup di Fase B10 (`TS2339 out.code`, parser `providers.includes('openrouter')` `kantorAiService.ts`, `verify_jwt = true` `planner-ai-proxy`, penjagaan post-LLM `planner-agent-run` v28, timeline & JSONB formatter `AdminAgentAiPanel.tsx`, guard owner `canEditModelConfig` di `AgentOfficePage.tsx`, & sinkronisasi 58 file) dan memperoleh putusan re-verifikasi **`PASS`** penuh.
- **Keputusan Mandiri B0–B12 (#17–#23):**
  - **#17 (`B0`):** Kunci `Intero` sebagai satu-satunya org uji & catat `MENUNGGU_KUNCI_OPENROUTER` karena `planner_user_ai_secrets = 0`.
  - **#18 (`B1`):** Cabut 39 `SECURITY DEFINER` + 3 RPC dari `anon`, pertahankan 13 helper RLS baca-saja/promo agar policy tabel tidak rusak.
  - **#19 (`B2`):** Deploy `planner-ai-proxy` v12 & `planner-agent-run` v27→v28 lewat `supabase_mcp:deploy_edge_function` dan simpan rantai fallback di `planner_agent_model_configs`.
  - **#20 (`B3–B4`):** Arahkan `✦`/`Agent` ke `/app/kantor-agen?tab=chat` sambil menjaga sub-tab `Perintah Cepat`, gunakan `.test.ts` + SSR `React.createElement` agar selaras `vite.config.ts`, & catat `08-R5` jujur terbuka.
  - **#21 (`B5–B6`):** Tambah `morning_brief_enabled` default `false` & izinkan replace hanya `legacy_placeholder` pada `Intero`, serta batasi `L2` hanya untuk 4 intent non-finansial reversible.
  - **#22 (`B7–B9`):** Gunakan hitungan DB riil (`10` item tanpa foto, `52` piutang) dan label `'deterministic-harness-suite'` pada `planner_agent_eval_runs` non-LLM.
  - **#23 (`B11`):** Turunkan skor Modul `08` secara jujur dari `89` (`SIAP_PAKAI`) ke `77` (`SIAP_TERBATAS`) karena uji LLM live belum memiliki kunci API pemilik (`08-R6 TINGGI`).

---

## 8. Langkah Berikutnya untuk Pemilik (`Hanif`)

1. **[Prioritas #1 — `08-R6`] Isi Kunci OpenRouter Terenkripsi:** Buka `/app/kantor-agen?tab=models` saat login sebagai `owner` `Intero`, masukkan API key OpenRouter (terenkripsi ke `planner_user_ai_secrets` via `planner-ai-proxy`), lalu coba chat nyata di `/app/kantor-agen?tab=chat` dan jalankan benchmark `/app/uji-agen`.
2. **[`08-R5`] Inspeksi Browser Langsung:** Buka `/app/kantor-agen?tab=chat`, `/app/kantor-agen?tab=office`, dan tab Developer Admin `Agen AI` di desktop (`1280×800`) dan mobile (`375×812`).
3. **[`08-R7`] Tautkan Telegram Pemilik:** Jika ingin menerima `daily_brief` pagi lewat Telegram pribadi, tautkan akun Telegram Anda via menu penautan / `tg-link`.
4. **[`08-R4`] Pantau Pilot `Intero` 14+ Hari & [`07-R2`] Terpisah:** Evaluasi 6 KPI di Developer Admin; penonaktifan legacy JWT keys (`07-R2`) tetap dijalankan sebagai pekerjaan terpisah pasca audit log klien.
