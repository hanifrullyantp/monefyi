# D-DESAIN.md — Arsitektur Orkestrator Rencana Perbaikan & Pemeriksa Bisnis (Fase D)

**Tanggal:** 2026-12-07  
**Baseline Repo:** `hanifrullyantp/monefyi` (`277ff943` / `feat/fase-d-orchestrator-plans`)  
**Database Referensi:** Supabase `zzwqfmdyncxbolestkqp` (`129` tabel diaudit langsung via `information_schema.columns`)

---

## 1. Inventaris Skema Data Nyata (`information_schema`) & Baseline `Intero`

Seluruh nama tabel dan kolom diverifikasi langsung dari `information_schema.columns` pada `zzwqfmdyncxbolestkqp` tanpa menebak. Berikut pemetaan domain terhadap tabel produksi beserta jumlah baris read-only pada organisasi uji `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`):

| Domain | Tabel Nyata & Kolom Kunci yang Diaudit | Jumlah Baris Intero (Read-Only) |
|---|---|---|
| **Proyek (`proyek`)** | `planner_projects` (`id, org_id, name, client_name, planned_start, planned_end, actual_start, actual_end, status, progress_pct, total_budget, total_spent, total_received, finance_status, deleted_at, updated_at`), `planner_work_items` (`id, project_id, name, planned_start, planned_end, weight, progress_pct, status, dependencies, rap_item_ids, assigned_member_id`), `planner_rap_items` (`id, project_id, quantity, unit_price, is_critical`), `planner_cost_realizations` (`id, project_id, rap_item_id, date, description, quantity, unit_price, total_amount, receipt_url, supplier, status, journal_entry_id, deleted_at, party_id`), `planner_daily_logs` (`id, project_id, work_item_id, date, progress_increment, photo_urls`) | Proyek: `17`, Work Items: `39`, RAP: `759`, Realisasi: `767`, Daily Logs: `5` |
| **Keuangan (`keuangan`)** | `planner_receivables` (`id, org_id, debtor_name, debtor_project_id, amount, paid_amount, due_date, status, party_id`), `planner_payables` (`id, org_id, creditor_name, creditor_project_id, amount, paid_amount, due_date, status, party_id`), `planner_journal_entries` (`id, org_id, entry_date, description, reference_type, reference_id, total_amount, source, idempotency_key`), `planner_journal_lines` (`id, journal_id, account_id, debit, credit, project_id, party_id, needs_review`), `planner_wallets` (`id, org_id, account_id, project_id, name`), `planner_finance_accounts` (`id, org_id, type, current_balance, is_active`), `planner_project_incomes` (`id, project_id, date, amount, status, journal_entry_id, deleted_at`), `planner_opex_realizations` (`id, org_id, category_id, paid_date, amount, attachment_url`), `planner_parties` (`id, org_id, display_name, kind`), `planner_revenue_recognition_schedules`, `planner_bank_statement_rows` | Jurnal: `1.721`, Baris Jurnal: `3.444`, Piutang: `56`, Hutang: `1`, Parties: `0` *(celah nyata!)*, Wallets: `16`, Akun: `40`, Pemasukan Proyek: `27`, Opex: `8`, Rekening Koran: `0` |
| **SDM / HRD (`sdm`)** | `planner_org_members` (`id, org_id, user_id, role, status, position, phone, last_active_at, joined_at, employee_id, bank_account, removed_at`), `planner_attendance_records` (`id, org_id, user_id, type, recorded_at, project_id, geofence_status, is_offsite`), `planner_payroll_entries` (`id, org_id, user_id, period_month, days_present, base_amount, bonus_amount, deduction_amount, net_amount, status`), `planner_bon_requests` (`id, org_id, user_id, amount, status, created_at`), `planner_hr_anomalies` (`id, org_id, anomaly_code, severity, status`) | Anggota: `13`, Absensi: `69`, Payroll: `6`, Bon: `0`, HR Anomalies: `0` |
| **Purchasing (`purchasing`)** | `planner_purchase_requisitions` (`id, org_id, project_id, rap_item_id, pr_number, estimated_total, needed_by, status`), `planner_vendor_quotes` (`id, org_id, pr_id, vendor_party_id, vendor_name, total_price, valid_until, is_selected`), `planner_purchase_orders` (`id, org_id, project_id, pr_id, rap_item_id, vendor_party_id, vendor_name, po_number, ordered_qty, unit_price, total_amount, rap_budget_amount, status`), `planner_purchase_receipts` (`id, org_id, po_id, received_qty, accepted_qty, delivery_note_ref, photo_path`), `planner_purchase_returns`, `planner_inventory_items` | PR: `0`, PO: `0`, GRN: `0`, Stok: `0` *(ditandai `perlu_data` saat evaluasi domain kosong)* |
| **CS & Klien (`cs`)** | `planner_cs_tickets` (`id, org_id, project_id, estimation_id, ticket_number, priority, status, client_name, created_at, updated_at, resolved_at`), `planner_cs_outbound_drafts`, `planner_client_portal_tokens` (`id, org_id, project_id, client_name, expires_at, revoked_at, created_at`), `planner_estimations` (`id, org_id, code, title, customer_name, project_id, subtotal_hpp, margin_pct, discount_amount, total_selling_price, status, deleted_at, updated_at`), `planner_estimation_items` (`id, estimation_id, qty, hpp_per_unit, selling_price_per_unit, total_hpp, total_selling, included`) | Tiket CS: `0`, Estimasi: `64` |
| **Fondasi Agen & Undo** | `planner_agent_settings` (`paused_agents`, `kill_switch`, `autonomy`), `planner_agent_model_configs`, `planner_agent_tasks`, `planner_agent_events`, `planner_agent_messages`, `planner_agent_inbox`, `planner_agent_reports`, `planner_agent_runs`, `planner_agent_actions`, `planner_agent_chat_messages`, `planner_agent_correction_memory`, `planner_autonomy_policies`, `planner_reversible_actions`, `planner_shadow_evaluations`, `planner_notifications` | Re-use total lewat jalur tunggal `agent-core/` & `_shared/agent/` |

---

## 2. Integrasi Jalur Agen Eksisting (Zero Duplication)

Fase D memperluas — bukan menggandakan — infrastruktur A–C:

1. **Tool Registry & Validasi (`agent-core/src/registry.ts`):** Setiap langkah rencana yang akan dieksekusi otomatis atau disiapkan oleh `planner-agent-execute-plan` wajib lolos `validateToolArgs` terhadap `TOOLS` (14 tool inti) atau RPC reversible terverifikasi di allowlist. Langkah yang tidak memiliki padanan tool nyata/aman otomatis turun menjadi **Kelas D (`D_keterbatasan_sistem`)** dan dicatat ke `planner_agent_limitations`.
2. **Keamanan Otonomi & Locked Intents (`agent-core/src/runtime.ts`, `autonomyEvalEngine.ts`):**
   - `NEVER_AUTONOMOUS_ACTIONS` + `EXTRA_HIGH_RISK_LOCKED_ACTIONS` (`29` intent: `dividen`, `hapus_data`, `ubah_harga`, `ubah_peran_anggota`, `payroll_final`, `kirim_harga_klien`, `tutup_proyek`, `tutup_periode`, dll.) selalu ditandai `fix_class = 'B_draf_persetujuan'` (atau `C_tanya_manusia`) dan **tidak pernah** dieksekusi tanpa persetujuan eksplisit pemilik di langkah terkait.
   - `planner_agent_settings.kill_switch = true` langsung memblokir eksekusi & pengingat harian.
   - `planner_agent_settings.paused_agents` (kolom C2) dibaca baik oleh `planner-agent-run`, `planner-agent-plan`, maupun `planner-agent-execute-plan` sehingga tombol Jeda di Popup Agen memblokir eksekusi agen bersangkutan di server.
3. **Reversibilitas (`planner_reversible_actions` & `undoService.ts`):** Semua langkah Kelas A yang dieksekusi (`status = 'selesai'`) mencatat `before_state` dan `after_state` ke `planner_reversible_actions` (berlaku 7 hari) dan menautkan `reversible_action_id` di `planner_agent_plan_steps` agar Halaman Perbaikan memiliki Undo 1-klik.
4. **Single Source of Truth (`scripts/sync-agent-shared.mjs`):** Seluruh modul logika murni (`businessAuditor.ts`, `planOrchestrator.ts`, `faseDModelStudy.ts`) ditaruh di `agent-core/src/` dan disinkronkan ke `my-supabase-project/supabase/functions/_shared/agent/` dan `apps/web/vendor/agent-core/`.

---

## 3. Model Data Fase D (Migrasi D1 Aditif Ber-RLS)

Tujuh tabel baru + perluasan `planner_agent_chat_messages`:

1. `planner_agent_findings`: temuan deterministik lintas 6 domain + `kandidat_detektor` (usulan Pengamat Terbuka). Partial unique index `(org_id, dedupe_key) WHERE status NOT IN ('selesai','diabaikan')` mencegah duplikasi saat pindai ulang.
2. `planner_agent_notices`: kartu pertama **Notifikasi AI** di Dashboard. Partial unique index `(org_id, kind) WHERE status IN ('baru','dilihat','ditunda','diproses')` menjamin paling banyak 1 notifikasi aktif per jenis (anti-spam) dengan dukungan `snoozed_until` dan tautan `plan_id`.
3. `planner_agent_plans`: versi rencana orkestrasi (`version`, `parent_plan_id` untuk revisi/diff), `analysis jsonb` (ringkasan eksekutif, skor per domain sebelum/target, akar masalah, urutan ketergantungan, daftar `tidak_disentuh`), `health_before`, `health_after`, `tokens`, `cost`, `request_count`, `request_budget`.
4. `planner_agent_plan_steps`: langkah per agen (`manager`, `proyek`, `keuangan`, `sdm`, `purchasing`, `cs`), `fix_class` (`A_otomatis_reversible`, `B_draf_persetujuan`, `C_tanya_manusia`, `D_keterbatasan_sistem`), `depends_on`, `verification`, `rollback_note`, `directive` (arahan pemilik), `previous_snapshot` (untuk diff bila direvisi), `kanban_column`, `reversible_action_id`, `evidence_refs`.
5. `planner_agent_plan_events`: aliran progres langsung per tahap penyusunan & eksekusi.
6. `planner_agent_limitations`: antrean **Keluhan Sistem** (hambatan, penyebab, usulan, contoh temuan, `jumlah_terdampak`, status tinjauan admin `baru/ditinjau/diterima/ditolak/selesai`).
7. `planner_agent_chat_sessions` + `planner_agent_chat_messages.session_id` + `mode`: sesi chat persisten (cari, pin, arsip tanpa hapus, scope konteks, `rolling_summary`, `parent_session_id`, `forked_from_message_id`). Pesan lama dipetakan idempoten ke satu sesi bawaan per org.
8. **Supabase Realtime:** diaktifkan dengan RLS pada `planner_agent_plan_events`, `planner_agent_plans`, `planner_agent_plan_steps`, dan `planner_agent_notices`, disertai fallback polling `3 detik` di frontend.

---

## 4. Rumus Skor Kerapian Bisnis (0–100) vs Skor Kesiapan Aplikasi

> **Pemisahan Tegas:** **Skor Kerapian Bisnis** mengukur kesehatan data operasional suatu organisasi (`0–100`). **Skor Kesiapan Aplikasi** (Modul `08` di Developer Admin) mengukur kematangan fitur & pembuktian kode Froyek. Keduanya TIDAK pernah dicampur.

### Rumus Skor Domain & Total
Untuk setiap domain aktif $d \in \{\text{keuangan}, \text{proyek}, \text{sdm}, \text{kualitas\_data}, \text{purchasing}, \text{cs}\}$:

1. **Penalti per temuan terbuka** $f$ di domain $d$:
   - Bobot dasar severity: `kritis = 18`, `tinggi = 9`, `sedang = 4`, `rendah = 1.5`, `info = 0`.
   - Faktor dampak rupiah: $1 + \min(0{,}75,\ \log_{10}(1 + \text{rupiah\_impact} / 1\,000\,000) \times 0{,}25)$ (untuk temuan dengan nominal $> 0$).
   - Faktor umur: $1 + \min(0{,}50,\ \text{umur\_hari} / 60 \times 0{,}50)$.
   - Penalti temuan $f$: $p_f = \text{base} \times \text{faktor\_dampak} \times \text{faktor\_umur}$.
   - Pengaman *diminishing-return* per jenis detektor yang sama berulang massal: temuan ke-$k$ pada `detector` yang sama di domain yang sama berkontribusi $p_f / \sqrt{k}$ hingga batas maksimum $32$ poin per satu detektor, sehingga ratusan baris berpola sama tetap menyakitkan namun tidak mengunci seluruh skor di 0 dari 1 isu tunggal.
2. **Skor domain $d$:** $\text{skor}_d = \text{round}(\max(0,\ 100 - \sum p_f))$. Domain tanpa data bisnis dan tanpa temuan (`rowCount === 0 && findings.length === 0`) ditandai `status: 'perlu_data'` (skor `null`, ditampilkan sebagai `Perlu data`) dan tidak ikut pembagi bobot.
3. **Bobot baku domain:** Keuangan `28%`, Proyek `26%`, SDM `16%`, Kualitas Data `14%`, Purchasing `8%`, CS/Klien `8%`. Untuk domain yang berstatus aktif, bobot dinormalisasi sehingga total bobot domain aktif = `100%`.
4. **Ambang Pemicu Notifikasi AI (0 permintaan LLM):** memicu atau memperbarui `planner_agent_notices` (`kind = 'data_tidak_rapi'`) jika memenuhi **minimal satu** syarat:
   - `totalScore < 70`, ATAU
   - `criticalCount >= 1`, ATAU
   - `openFindingsCount >= 10`.
   Pemicu menghormati `kill_switch` dan `snoozed_until`.

---

## 5. Arsitektur Penyusunan & Eksekusi Bertahap (D3 & D6) + Anggaran Kuota

Supabase Edge Functions memiliki batas waktu eksekusi singkat, sehingga **satu panggilan HTTP tidak pernah menjalankan seluruh siklus LLM**. Rancangan memakai mesin status bertahap (`stage`) yang dapat dipanggil bertahap atau dilanjutkan otomatis per segmen:

### Alur `planner-agent-plan`
| Tahap | Sumber Kerja | Permintaan LLM | Luaran |
|---|---|---|---|
| `1. pindai` | `runBusinessAudit()` (SQL + kode) | **0** | Upsert `planner_agent_findings`, `health_before`, buat/update `planner_agent_notices`, event tahap 1. |
| `2. akar_masalah` | Ringkasan statistik per domain aktif | Maks `1` per domain aktif (`<= 6`) | Klaster akar masalah (`root_cause_key`), peta sebab-akibat, event tahap 2. |
| `3. urutan` | Aturan ketergantungan deterministik + koreksi urutan LLM | `0`–`1` | Graf ketergantungan (`master/parties -> absensi/RAP -> payroll/realisasi -> penagihan`). |
| `4. langkah_agen` | 1 panggilan ringkas per agen yang punya temuan | Maks `1` per agen aktif (`<= 6`) | Draf langkah terstruktur (A/B/C/D) + JSON schema & 1x auto-repair. Jika 1 agen gagal total, tandai kelompok `"perlu ditinjau"` tanpa menggagalkan rencana lain. |
| `5. validasi` | Validator deterministik TS | **0** | Cek `TOOLS` + `validateToolArgs`, paksa 29 locked intent ke `B_draf_persetujuan`, hitung nominal hanya dari DB/kode, cek `evidence_refs`, pindahkan celah tool menjadi `D_keterbatasan_sistem` ke `planner_agent_limitations`. |
| `6. finalisasi` | Ringkasan eksekutif & estimasi dampak | `0`–`1` | Status rencana `menunggu_persetujuan`, tautkan ke `planner_agent_notices.plan_id`, sinkron `plan_events`. |

- **Anggaran Permintaan Keras:** maksimal **`60` permintaan OpenRouter per rencana penuh** (rata-rata target operasional **`6–14` permintaan** berkat agregasi per domain/agen).
- **Meter Kuota OpenRouter:** Edge Function `planner-ai-proxy` menyediakan `action: "quota"` yang memanggil `GET https://openrouter.ai/api/v1/key` di sisi server menggunakan kunci terenkripsi user (`planner_user_ai_secrets`) dan hanya mengembalikan metrik non-rahasia (`remaining`, `limit`, `usage_daily`, `free_model_daily_requests` / status rate-limit) tanpa pernah mengembalikan API key ke browser.
- **Penanganan 429 / 402:** fallback ke model berikutnya di `planner_agent_model_configs` (`baidu/ernie-5.5-flash-preview:free`, `particle-ai/particle-1:free`, `nvidia/nemotron-3-ultra-550b-a55b:free`, `nvidia/nemotron-3.5-lightning:free`, `nvidia/nemotron-3.5-super-vl:free`); jika seluruh rantai kena batas kuota, simpan checkpoint `status = 'dijeda'` (atau `menunggu_kuota` pada event/step) agar dapat dilanjutkan dari tahap terakhir tanpa mengulang langkah yang sudah selesai.

### Alur `planner-agent-execute-plan`
1. Cek `kill_switch`, `paused_agents`, otorisasi role (`manager`/`owner`), dan `daily_cap_rupiah`.
2. Ambil batch langkah yang berstatus `disetujui` dan seluruh `depends_on`-nya sudah `selesai`.
3. Eksekusi deterministik/tool `prepare` → `commit` dengan `idempotency_key` (`plan:<id>:step:<id>`). Langkah yang bergantung pada langkah `gagal` dilewati (`dilewati`) dengan alasan jelas, sementara cabang independen tetap berlanjut.
4. Catat `planner_reversible_actions` untuk langkah reversible, pancarkan `planner_agent_plan_events`, lalu jalankan pindai ulang `health_after` saat seluruh langkah beres dan perbarui `planner_agent_notices`.

---

## 6. Peta Route & Tabel Paritas Fitur Fase C → Fase D

Seluruh halaman baru tetap berada di shell `/app?tab=home` dengan **default Light Mode AA** (`froyek.hq.theme.v2`):

| Route | Komponen / Halaman | Fungsi Utama |
|---|---|---|
| `/app?tab=home` (`view=ringkasan`) | `Dashboard.tsx` + `NotificationAiCard` + `OrchestratorPlanCard` + `HeroSection` + `AtomOffice` + `KendaliSection` | Kartu pertama **Notifikasi AI** (6 status + meter kuota), kartu **Rencana Orkestrator**, pemicu popup agen 3D. |
| `/app?tab=home&view=rencana&plan=<id>` | `OrchestratorPlanPage` | Analisa lengkap, skor domain sebelum/target, peta akar masalah, temuan & bukti, *"Yang tidak disentuh & alasan"*, persetujuan per langkah/batch, *"Setujui semua kelas A"*, *"Setujui dengan arahan"* + diff + *"Ingat untuk seterusnya"*, edit param, riwayat revisi (`parent_plan_id`), tombol `Jalankan perbaikan`, `Jeda/Lanjut/Hentikan`, `Bahas di chat utama`. |
| `/app?tab=home&view=perbaikan&plan=<id>` | `PlanExecutionResultPage` | Hasil sebelum/sesudah per langkah, `evidence_refs`, Undo 1-klik, daftar gagal/menunggu/tersisa, perbandingan `health_before → health_after`, Keluhan Sistem yang muncul, & Riwayat Rencana. |
| `/app?tab=home&view=chat&session=<id>` | `KantorAiChatPanel` (upgrade Multi-Sesi) | Sidebar sesi (cari, pin, arsip tanpa hapus, fork, ringkasan bergulir), chip `@proyek`/`#temuan`/`/perintah`, kartu rencana tersinkron (`Jalankan`/`Revisi`), persisten lintas tab & `dry_run`. |
| `/app?tab=home&view=monitor\|model\|audit` | Paritas penuh Fase C + tab `Agen AI` di Developer Admin | Monitor 6 Agen, Konfigurasi OpenRouter & Meter Kuota, Audit/Undo + Keluhan Sistem. |
| `/app/kantor-agen` | Redirect kompatibel (`Dashboard.tsx`) | Tetap mengalihkan mulus ke `/app?tab=home&view=chat` (dan tab setara). |

### Tabel Paritas Fitur C → D

| Fitur Fase C | Lokasi di Fase C | Status & Penempatan di Fase D |
|---|---|---|
| Chat Utama Kantor AI + Perintah Cepat + Tes Koneksi + Kunci OpenRouter bottom-anchored | `view=chat` & `view=model` (`KantorAiChatPanel`, `OpenRouterSettingsPanel`) | **Dipertahankan + Diperluas** di D7 (multi-sesi, scope, fork, ringkasan bergulir, persisten saat ganti tab/mode `dry_run`). |
| Light Mode Default WCAG AA + Toggle Tema (`froyek.hq.theme.v2`) | `Dashboard.tsx` & `hqTheme.ts` | **Dipertahankan** sebagai fondasi warna untuk seluruh kartu, Halaman Rencana, Perbaikan, dan Popup Agen. |
| Hero + AtomOffice 6 Node Agen 3D/SVG + Status Real | `HeroSection.tsx`, `AtomOffice.tsx` | **Dipertahankan**, diperkaya badge temuan & rencana per agen; klik membuka Popup Agen 7 Tab. |
| Popup `AgentDrawer` | `Overlays.tsx` | **Diperluas** menjadi Modal Desktop besar / Bottom Sheet penuh di Mobile dengan 7 tab (Ringkasan, Proses, Kanban 6 kolom, Rencana, Aktivitas & Bukti, Keluhan, Model & Biaya) + Pause persisten server. |
| Kendali Antrean & Brief + Kill Switch + Undo (`planner_reversible_actions`) | `Workspace.tsx`, `view=audit`, `undoService.ts` | **Dipertahankan** dan dihubungkan langsung dengan `planner_agent_plan_steps` & Halaman Perbaikan. |
| Developer Admin Tab `Agen AI` | `AdminAgentAiPanel.tsx` | **Diperluas** di D9 (temuan per domain, Skor Kerapian & tren, daftar rencana, antrean Keluhan Sistem, studi model D8, meter kuota, bukti UI D9). |
