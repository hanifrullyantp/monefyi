# LAPORAN-AKHIR-AGEN-D — Orkestrator Rencana Perbaikan, Pemeriksa Bisnis, Chat Multi-Sesi & Studi Model

**Tanggal Laporan:** 2026-12-07  
**Repositori Aktif:** `hanifrullyantp/monefyi` (`feat/fase-d-orchestrator-plans` → `main`)  
**Org Uji Referensi (`owner` aktif `hanif.rullyant@gmail.com`):** `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`)  
**Skor Kesiapan Modul 08 (Kalibrasi Jujur):** **82 / 100 (`SIAP_TERBATAS`)**  
**Total Biaya Uji AI Nyata (Fase A–D):** **$0.0000 (`Rp 0`)**  
**Mutasi Data Bisnis `Intero` oleh Orkestrator:** **0 baris** *(hanya `SELECT` read-only & uji RLS ber-`ROLLBACK`)*

---

## 1. Ringkasan Eksekutif

Fase D (`D0–D9`) membangun fitur **Orkestrator Rencana Perbaikan & Pemeriksa Bisnis Terpadu** langsung di dalam Dashboard Kantor AI (`/app?tab=home`) tanpa mengubah satu baris pun data bisnis produksi organisasi `Intero`:

1. **Pemisahan Tegas Dua Ukuran:**
   - **Skor Kerapian Bisnis (`0–100`)** mengukur kesehatan data operasional organisasi (`keuangan`, `proyek`, `sdm`, `kualitas_data`, `purchasing`, `cs`) dengan status `perlu_data` untuk domain yang belum memiliki baris agar skor tidak terdistorsi.
   - **Skor Kesiapan Aplikasi (`0–100`, Modul `08`)** di Developer Admin tetap terpisah dan mengikuti aturan Anti-Penggelembungan Nilai (`AGENTS.md`).
2. **Alur Pemilik 6 Langkah:**
   - **Kartu Pertama Dashboard:** `Notifikasi AI` (6 status visual + meter kuota OpenRouter + rincian cara hitung).
   - **Penyusunan Rencana Bertahap & Dapat Dilanjutkan:** dikelola oleh `planner-agent-plan` v1 dengan anggaran permintaan terukur (`<= 60` req/rencana) dan event progres real-time (`planner_agent_plan_events`).
   - **Kartu Ringkasan `Rencana Orkestrator`** beserta distribusi beban kerja 6 agen.
   - **Halaman Rencana (`/app?tab=home&view=rencana&plan=<id>`):** analisa menyeluruh, peta akar masalah + tombol `"Kirim ke chat"`, urutan dependensi, daftar `"Yang Tidak Disentuh Agen"`, klasifikasi risiko `A/B/C/D`, persetujuan langkah/batch, Setujui dengan arahan + memori koreksi, serta pembuatan revisi berversi (`parent_plan_id` v2+).
   - **Halaman Perbaikan (`/app?tab=home&view=perbaikan&plan=<id>`):** progres eksekusi, verifikasi, Undo 1-klik (`planner_reversible_actions`), riwayat rencana, dan **Antrean Keluhan Sistem (Kelas D)**.
   - **Popup Dashboard Per Agen 7 Tab:** Ringkasan, Proses & SOP, Kanban Aman (`validateKanbanTransition`), Rencana, Aktivitas & Bukti, Keluhan Sistem, dan Model & Biaya (lengkap dengan Jeda/Aktif persisten server & mobile full-sheet).
3. **Chat AI Multi-Sesi Persisten (`D7`):** riwayat sesi percakapan (`planner_agent_chat_sessions`) + pesan di `dry_run` maupun `execute` kini persisten lintas tab/view, mendukung cari, pin, ubah judul, arsip (tanpa hapus), ringkasan bergulir, fork sesi, scope konteks, chip `@proyek`/`#temuan`/`/perintah`, kutipan teks, dan kartu rencana tersinkron.

---

## 2. Inventaris Skema Database (`D1`) & Edge Functions (`D3`, `D6b`)

### Migrasi SQL Aditif & Terverifikasi (`zzwqfmdyncxbolestkqp`)
- [`20261207100000_d1_agent_orchestrator_tables.sql`](../../my-supabase-project/supabase/migrations/20261207100000_d1_agent_orchestrator_tables.sql) + [`20261207100500_d1_limitations_strict_org_rls.sql`](../../my-supabase-project/supabase/migrations/20261207100500_d1_limitations_strict_org_rls.sql) (+ rollback masing-masing di `rollbacks/`):
  - 7 tabel baru ber-RLS ketat `public.is_org_member`: `planner_agent_findings`, `planner_agent_notices`, `planner_agent_plans`, `planner_agent_plan_steps`, `planner_agent_plan_events`, `planner_agent_limitations`, `planner_agent_chat_sessions`.
  - Perluasan `planner_agent_chat_messages` (`session_id`, `mode`) + backfill sesi bawaan idempoten.
  - Supabase Realtime aktif pada `planner_agent_notices`, `planner_agent_plans`, `planner_agent_plan_steps`, dan `planner_agent_plan_events`.
  - **Hasil Uji SQL & Advisor:** `D1_RLS_ROLLBACK_PASS` (`0` akses `anon`, `0` kebocoran lintas-org termasuk akun admin platform, `0` baris residu) & `get_advisors(security)` = **`0` ERROR / `0` lint** pada seluruh 7 tabel baru.

### Edge Functions Produksi (`verify_jwt: true`, `ACTIVE`)
| Fungsi | Versi | Peran Utama Fase D |
|---|---:|---|
| `planner-ai-proxy` | **v15** | Tambah aksi `quota` (`GET https://openrouter.ai/api/v1/key`) mengembalikan sisa kuota non-rahasia |
| `planner-agent-run` | **v31** | Dukung `session_id`, `scope_type/id/label`, `rolling_summary` & simpan riwayat chat baik di `dry_run` maupun `execute` (`0` mutasi runs/actions/bisnis saat `dry_run`) |
| `planner-agent-plan` | **v2** | Aksi `scan_only`, `snooze_notice`, `start_plan`, `continue_plan` (`<= 60` req/rencana + fallback deterministik), `revise_step` (+ memori koreksi & penguncian `owner` langkah kritis), `revise_plan` (`parent_plan_id`) |
| `planner-agent-execute-plan` | **v3** | Aksi `approve_batch`, `reject_step`, `execute_batch` (`pause`/`resume`/`cancel`, kuota harian DB, `ownerUserIds`, alias `paused_agents`, Kelas A + draf Kelas B ber-`planner_reversible_actions`), `undo_step` 7 hari, `review_limitation` |

---

## 3. Pemeriksa Bisnis (`D2`) & Mesin Rencana (`D3`)

- [`agent-core/src/businessAuditor.ts`](../../agent-core/src/businessAuditor.ts): memeriksa 6 domain (`proyek`, `keuangan`, `sdm`, `purchasing`, `cs`, `kualitas_data`) + Pengamat Terbuka (`reviewOnly: true`), dengan penalti diminishing-return `1 / sqrt(k)` (batas `32`/detektor) dan normalisasi bobot atas domain `perlu_data`.
- [`agent-core/src/planOrchestrator.ts`](../../agent-core/src/planOrchestrator.ts): mengelompokkan temuan berdasarkan akar masalah, menyusun graf ketergantungan asiklik (`Master → Proyek → Keuangan`), memvalidasi seluruh tool terhadap `TOOLS` + `validateToolArgs`, mengunci 29 intent terlarang ke Kelas B (`approved_by` pemilik), menurunkan hambatan tanpa tool aman ke Kelas D (`Keluhan Sistem`), serta memvalidasi transisi Kanban aman (`validateKanbanTransition`).
- Ketiga modul inti (`businessAuditor.ts`, `planOrchestrator.ts`, `faseDModelStudy.ts`) disinkronkan serentak via `node scripts/sync-agent-shared.mjs --check` (`67` file).

---

## 4. Studi Kecukupan 5 Model OpenRouter `:free` & Upgrade Berbayar Minimal (`D8`)

Diambil dari katalog publik langsung `https://openrouter.ai/api/v1/models` (2026-12-07) dan pemeriksaan read-only DB `zzwqfmdyncxbolestkqp` (`docs/agent/uji/d8-model-study.json`, `agent-core/src/faseDModelStudy.ts`):

- **Status Kunci DB Pemilik (`Intero`):** tabel `planner_user_ai_secrets` kini mencatat **`1` kunci terenkripsi OpenRouter** milik pemilik (`key_hint: sk-...c401`, `updated_at: 2026-12-07 02:11:14Z`). Namun karena agen CLI tidak mem-bypass autentikasi JWT pemilik maupun mendekripsi secret, uji inferensi LLM live 5 model di server berstatus jujur **`MENUNGGU_SESI_PEMILIK`** (`realAiSpendUsd: 0`).
- **Temuan Penting Katalog OpenRouter (2026-12-07):** **4 dari 5** model `:free` tetap aktif gratis, sedangkan **`baidu/ernie-5.5-flash-preview:free` kehilangan sufiks `:free` di katalog OpenRouter** (kini terdaftar sebagai varian berbayar `baidu/ernie-5.5-flash-preview`). Oleh karena itu, studi D8 merekomendasikan **`particle-ai/particle-1:free`** (konteks 1.05M, tools, structured outputs, vision) sebagai model `:free` utama pada urutan fallback, tanpa mengubah rantai konfigurasi organisasi secara otomatis (`autoSwitchOrgModel: false`).
- **Rekomendasi Upgrade Berbayar Minimal (Read-Only):** **`google/gemini-2.5-flash-lite`** (`$0.10` prompt / `$0.40` completion per 1M token, konteks 1.05M, tools + structured outputs + multimodal, estimasi `~$0.0025` per rencana), diikuti `openai/gpt-4o-mini` (`$0.15/$0.60`) dan `deepseek/deepseek-chat-v3-0324` (`$0.25/$1.00`).

---

## 5. Verifikasi QA Browser Playwright (`D9`), Tes CI & Panel Developer Admin

- **Playwright Chromium `D9` (`docs/agent/uji/d9-browser-report.json`, 10 screenshot di `docs/agent/uji/screenshots/d/`):**
  - **Desktop `1280×800`:** `desktop-ringkasan-light.png`, `desktop-rencana-light.png`, `desktop-perbaikan-light.png`, `desktop-agent-modal-light.png`, `desktop-chat-multisession-light.png`, `desktop-ringkasan-dark.png`.
  - **Mobile `380×812`:** `mobile-ringkasan-light.png`, `mobile-rencana-light.png`, `mobile-chat-light.png`, `mobile-agent-modal-light.png`.
  - **Hasil Inspeksi & Perbaikan:** inspeksi visual screenshot putaran pertama mendeteksi tata letak sempit pada kartu `Notifikasi AI` di layar `380px`, `<select>` versi rencana yang kepanjangan di mobile `OrchestratorPlanPage`, serta latar transparan di dark mode; ketiganya diperbaiki di TSX (`flex-col lg:flex-row`, permukaan kartu solid, `max-w-full truncate`), dibuild ulang ke bundle QA terisolasi, dan diverifikasi ulang dengan **`0` horizontal overflow (`1280===1280`, `380===380`)**, Light mode default, zero `'Intero Studio'`, pesan chat persisten lintas ganti view, dan **`0` `pageErrors`/`consoleErrors`**.
- **Developer Admin (`Agen AI`):** `AdminAgentAiPanel.tsx` kini menampilkan timeline D0–D9, hasil cek browser D9, matriks D8 Tier 0/1/2 + rekomendasi berbayar minimal, penghitung live tabel D1 (`findings`, `plans`, `limitations`, `chat_sessions`), serta tombol akses cepat ke dokumen `LAPORAN-AKHIR-AGEN-D.md`.
- **Verifikasi Build, CI & Audit Independen (`VERDICT: PASS`):** `node scripts/sync-agent-shared.mjs --check` (`67` file), `node scripts/sync-readiness.mjs --check` (`80/100`, Modul `08` `82/100 SIAP_TERBATAS`, `66/66` docs), `node scripts/docs-gate-check.mjs` (`PASS`), **`40/40` suite Vitest CI (`336/336` tes)**, `tsc --noEmit` (`0` error), & `npm run build` produksi (`3710` modul, `dist/index.html 12,965.86 kB` tanpa `VITE_DEV_DEMO_AUTH`) lulus setelah seluruh penutupan temuan Audit Independen Ronde 1–3 (**`VERDICT: PASS`**, `0 CRITICAL / 0 HIGH / 0 MEDIUM / 0 LOW`).
- **Kalibrasi Skor Jujur Modul `08`:** dinaikkan terukur dari `79` → **`82 / 100` (`SIAP_TERBATAS`)** *(Stabilitas `82`, Akurasi Data `81`, Kelengkapan Fitur `85`, Keamanan & Deploy `82`, Pengujian Otomatis `80`)* dengan `maxStatus: "SIAP_TERBATAS"` di `sync-readiness.mjs`. Blocker **`08-R6` (`TINGGI`)** tetap dipertahankan terbuka dengan catatan jujur bahwa kunci `sk-...c401` sudah tersimpan, menunggu sesi pemilik terautentikasi untuk mengeksekusi benchmark live 5 model dan rencana nyata di `Intero`.

---

## 6. Bukti Keamanan Batas `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`)

- **0 mutasi data bisnis** dijalankan oleh agen pengembang pada tabel operasional `Intero` (`planner_projects`, `planner_journal_entries`, `planner_receivables`, `planner_work_items`, `planner_payroll_entries`, `planner_attendance_records`).
- **0 pesan keluar** ke pihak ketiga.
- Seluruh pengujian SQL menulis hanya berjalan dalam transaksi `BEGIN ... ROLLBACK` ber-org sintetis (`D1_RLS_ROLLBACK_PASS`) dan verifikasi UI menggunakan Demo Mode / fixture terisolasi.

---

## 7. Panduan Pemilik — Cara Menggunakan Alur 6 Langkah & Uji Live

1. **Buka Dashboard (`/app?tab=home`):** kartu paling atas menampilkan **Notifikasi AI** beserta **Skor Kerapian Bisnis** dan **Kuota OpenRouter**.
2. **Susun & Tinjau Rencana:** klik **`Buka Halaman Rencana`** untuk melihat peta akar masalah, daftar langkah per agen (`Kelas A/B/C/D`), dan hal yang tidak disentuh agen. Gunakan **`Setujui semua Kelas A`** atau edit arahan tiap langkah sebelum meninjau **Kelas B**.
3. **Jalankan & Pantau di Halaman Perbaikan:** hanya setelah Anda menekan **`Jalankan perbaikan yang disetujui`**, agen mengeksekusi langkah terjadwal. Setiap mutasi dapat dibatalkan dengan 1 klik **`Urungkan`** selama 7 hari.
4. **Antrean Keluhan Sistem (Kelas D):** temuan yang belum punya tool aman otomatis terkumpul di bagian bawah Halaman Perbaikan beserta usulan fitur agar bisa Anda tandai status tinjauannya.
5. **Popup 7 Tab & Chat Multi-Sesi:** klik simpul agen mana saja di kanvas HQ untuk membuka Popup 7 Tab (termasuk Kanban Aman & Jeda Agen), atau gunakan **Chat AI** (`/app?tab=home&view=chat`) dengan riwayat sesi yang kini tersimpan permanen lintas tab.
6. **Aktifkan Uji Live 5 Model (`08-R6`):** karena kunci OpenRouter Anda (`sk-...c401`) sudah tersimpan di server, login sebagai Owner di `https://froyek.com/app?tab=home&view=chat` lalu kirim pertanyaan pertama (mode `dry_run` atau `execute`), atau buka `/app/uji-agen` untuk melengkapi catatan evaluasi 5 model secara langsung.
