# I-AUDIT-BACKUP — Penemuan Read-Only Infrastruktur Backup, PITR & Audit (I0)

**Tanggal:** 2026-12-09 · **Fase:** I0 (Read-Only)  
**Target Repo:** `hanifrullyantp/monefyi` (`origin/main` `0893521e`)  
**Proyek Supabase:** `zzwqfmdyncxbolestkqp` (`hanif.rullyant@gmail.com's Project`, `ap-northeast-2`, Postgres `17.6.1.063`, `ACTIVE_HEALTHY`)  
**Organisasi Uji yang Dilindungi (Hanya Baca):** `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`)

---

## 1. Status Paket Supabase & Ketersediaan PITR

- **Organisasi Supabase:** `Ukamers` (`id: elpxbcizhuvpqpnwvohy`)
- **Paket Aktif:** `free` (`tier: tier_free`)
- **PITR (Point-in-Time Recovery):** **TIDAK TERSEDIA** (`retensi PITR = 0 hari`, hanya tersedia pada paket Pro + add-on PITR).
- **Ekstensi DB Terpasang:** `pgcrypto@1.3`, `pg_stat_statements@1.11`, `supabase_vault@0.3.1`, `pg_net@0.19.5`, `vector@0.8.0`, `uuid-ossp@1.1`, `pg_cron@1.6.4`, `plpgsql@1.0`.
- **Storage Buckets Eksisting (8 bucket, 4 privat):** `estimation-images`, `planner-field-media`, `mulus-media`, `rab-uploads-private` (semua `public = false`), dan 4 bucket publik (`landing-assets`, `app-branding`, `company-assets`, `tutorial-media`).
- **Cron Jobs Eksisting:** 10 job aktif di `cron.job`, antara lain `planner-agent-morning` (`0 * * * *`), `planner-channel-dispatch` (`0 * * * *`), dan `planner-cleanup-ephemeral-logs-daily` (`30 3 * * *`).

### Keputusan Otonom I0-1: Pemilihan Jalur Pemulihan Utama (Lapis A vs Lapis B)
- **Konteks:** Proyek berjalan di paket `free` (`tier_free`) sehingga fitur PITR bawaan Supabase (Lapis A) tidak aktif dan memiliki retensi `0`.
- **Opsi:**
  1. Menunggu upgrade ke paket Pro + PITR (Lapis A) baru membangun fitur backup/mesin waktu.
  2. Menggunakan **Lapis B (Snapshot logis berkala per organisasi)** dengan manifest + checksum SHA-256 + kompresi gzip di storage privat + `pg_cron`, sambil menyiapkan antarmuka siap-tampil status PITR (Lapis A) bila paket kelak di-upgrade.
- **Pilihan:** **Lapis B sebagai jalur utama**, dengan indikator status Lapis A jujur (`"Pemulihan titik waktu tidak tersedia di paket ini. Backup memakai snapshot terjadwal."`).
- **Alasan:** Pemilik membutuhkan mesin waktu baca-saja dan pemulihan ke salinan sekarang juga tanpa memodifikasi paket tagihan, dan `pg_cron@1.6.4` + `pgcrypto@1.3` + Supabase Storage privat sudah tersedia di proyek.

---

## 2. Inventaris Tabel & Cakupan Backup (`public` = 325 tabel, `planner_*` = 139 tabel)

Total skema `public` memiliki `325` tabel (`139` tabel berprefiks `planner_`, di mana `122` memiliki kolom `org_id` dan `17` tidak memiliki `org_id`).

### 2A. Tabel Bisnis & Operasional Default Masuk Cakupan Backup (Per `org_id`)

| Tabel | Baris Total (Est.) | Baris Intero | Ukuran | Scope / FK Utama | Kolom Sensitif (Diredaksi di Ekspor) |
|---|---:|---:|---:|---|---|
| `planner_organizations` *(tanpa `org_id`)* | 50 | 1 | 120 KB | `id = org_id` | — |
| `planner_org_members` | 66 | 13 | 104 KB | `org_id -> planner_organizations` | `bank_account` |
| `planner_projects` | 24 | 19 | 216 KB | `org_id -> planner_organizations` | — |
| `planner_work_items` *(tanpa `org_id`)* | 57 | 39 | 112 KB | `project_id -> planner_projects` | — |
| `planner_rap_items` *(tanpa `org_id`)* | 780 | 766 | 312 KB | `project_id -> planner_projects` | — |
| `planner_cost_realizations` *(tanpa `org_id`)* | 768 | 767 | 336 KB | `project_id -> planner_projects` | — |
| `planner_project_incomes` *(tanpa `org_id`)* | 27 | 27 | 72 KB | `project_id -> planner_projects` | — |
| `planner_daily_logs` *(tanpa `org_id`)* | 5 | 5 | 48 KB | `project_id -> planner_projects` | — |
| `planner_analysis_snapshots` *(tanpa `org_id`)* | 1.347 | 1.338 | 456 KB | `project_id -> planner_projects` | — |
| `planner_project_members` *(tanpa `org_id`)* | 0 | 0 | 32 KB | `project_id -> planner_projects` | — |
| `planner_finance_accounts` | 65 | 40 | 448 KB | `org_id -> planner_organizations` | — |
| `planner_wallets` | 18 | 16 | 64 KB | `org_id -> planner_organizations` | — |
| `planner_parties` | 0 | 0 | 24 KB | `org_id -> planner_organizations` | — |
| `planner_journal_entries` | 1.721 | 1.721 | 608 KB | `org_id -> planner_organizations` | `prepare_token` |
| `planner_journal_lines` *(tanpa `org_id`)* | 3.444 | 3.444 | 904 KB | `journal_id -> planner_journal_entries` | — |
| `planner_receivables` | 56 | 56 | 72 KB | `org_id -> planner_organizations` | — |
| `planner_payables` | 1 | 1 | 40 KB | `org_id -> planner_organizations` | — |
| `planner_project_transfers` | 29 | 29 | 80 KB | `org_id -> planner_organizations` | — |
| `planner_opex_categories` | 10 | 10 | 32 KB | `org_id -> planner_organizations` | — |
| `planner_opex_budgets` | 1 | 1 | 48 KB | `org_id -> planner_organizations` | — |
| `planner_opex_realizations` | 8 | 8 | 32 KB | `org_id -> planner_organizations` | — |
| `planner_attendance_records` | 72 | 69 | 112 KB | `org_id -> planner_organizations` | — |
| `planner_payroll_entries` | 6 | 6 | 64 KB | `org_id -> planner_organizations` | — |
| `planner_bon_requests` | 1 | 0 | 48 KB | `org_id -> planner_organizations` | — |
| `planner_labor_slots` | 335 | 335 | 240 KB | `org_id -> planner_organizations` | — |
| `planner_member_compensation` | 3 | 3 | 48 KB | `org_id -> planner_organizations` | — |
| `planner_pricelist_items` | 1.069 | 22 | 296 KB | `org_id -> planner_organizations` | — |
| `planner_estimations` | 73 | 67 | 216 KB | `org_id -> planner_organizations` | — |
| `planner_estimation_items` *(tanpa `org_id`)* | 305 | 292 | 184 KB | `estimation_id -> planner_estimations` | — |
| `planner_todos` | 3 | 2 | 80 KB | `org_id -> planner_organizations` | — |
| `planner_pdf_settings` | 17 | 1 | 248 KB | `org_id -> planner_organizations` | `bank_account`, `bank_account_name` |
| `planner_inventory_items` | 0 | 0 | 32 KB | `org_id` | — |
| `planner_fixed_assets` | 0 | 0 | 32 KB | `org_id` | — |
| `planner_prepaid_items` | 0 | 0 | 32 KB | `org_id` | — |
| `planner_investors` | 0 | 0 | 32 KB | `org_id` | — |
| `planner_investor_transactions` *(tanpa `org_id`)* | 0 | 0 | 16 KB | `investor_id -> planner_investors` | — |
| `planner_purchase_requisitions` | 0 | 0 | 72 KB | `org_id` | — |
| `planner_vendor_quotes` | 0 | 0 | 48 KB | `org_id` | — |
| `planner_purchase_orders` | 0 | 0 | 72 KB | `org_id` | — |
| `planner_purchase_receipts` | 0 | 0 | 72 KB | `org_id` | — |
| `planner_purchase_returns` | 0 | 0 | 72 KB | `org_id` | — |

### 2B. Tabel AI, Rencana & Chat (Wajib Diaudit + Opsional Masuk Cakupan)

- **Rencana & Langkah (Fase D/E):** `planner_agent_plans` (`1` baris, kolom `tokens`), `planner_agent_plan_steps` (`16` baris, FK `plan_id`, `reversible_action_id`), `planner_agent_plan_events` (`9` baris), `planner_agent_findings` (`252` baris), `planner_agent_notices` (`1` baris), `planner_agent_limitations` (`2` baris).
- **Eksekusi Agen & Blackboard (Fase A–F):** `planner_agent_runs` (`3` baris), `planner_agent_actions` (`4` baris), `planner_agent_tasks` (`10` baris, kolom `lock_token` diredaksi), `planner_agent_inbox` (`5` baris), `planner_agent_messages` (`0` baris), `planner_agent_events` (`0` baris), `planner_agent_settings` (`1` baris), `planner_autonomy_policies` (`8` baris), `planner_autonomy_promotion_logs` (`4` baris — immutable), `planner_reversible_actions` (`85` baris).
- **Chat & Mesin Jawab (Fase B–H):** `planner_agent_chat_sessions` (`4` baris), `planner_agent_chat_messages` (`8` baris), `planner_ai_answer_traces` (`0` baris), `planner_ai_exemplars` (`0` baris), `planner_ai_answer_cache` (`0` baris), `planner_ai_gap_proposals` (`0` baris — tanpa `org_id`, khusus platform).

### 2C. Tabel Terkunci Dikecualikan (Sensitif / Kredensial / Pembayaran / Global)

Tabel berikut **wajib dikecualikan permanen** dari snapshot org dan **terkunci di UI Pengaturan Super Admin** (`lockedExcluded = true`):
- Kredensial & Rahasia: `planner_user_ai_secrets` (`ciphertext`), `planner_channel_secrets` (`ciphertext`), `planner_invitations` (`token`), `planner_client_portal_tokens` (`token_hash`), `planner_channel_link_codes` (`code_hash`), `planner_org_custom_domains` (`verification_token`), `winning_engine_config`, `admin_push_subscriptions`, `stay_push_subscriptions`.
- Pembayaran & Webhook: `planner_checkout_sessions`, `planner_org_subscriptions`, `lynk_orders`, `midtrans_webhook_events`, `mayar_webhook_events`.
- Tabel Global / Non-Org: `planner_pricing_plans`, `planner_channel_config`, `planner_channel_inbox`, `planner_rate_limits`, `planner_ai_gap_proposals`, `app_super_admins`, `app_system_settings`, `feature_flags`, `rab_app_state`, `rab_price_reference`, `rab_region_index`, `rab_price_source`.

### 2D. Tabel `planner_*` Tanpa `org_id` (Ditandai Khusus)

Total `17` tabel `planner_*` tidak memiliki kolom `org_id`:
1. **Di-scope via `org_id` langsung / parent FK (11 tabel masuk cakupan):** `planner_organizations` (`id = org_id`), `planner_work_items`, `planner_rap_items`, `planner_cost_realizations`, `planner_project_incomes`, `planner_daily_logs`, `planner_analysis_snapshots`, `planner_project_members` (semua via `project_id -> planner_projects.org_id`), `planner_journal_lines` (via `journal_id -> planner_journal_entries.org_id`), `planner_estimation_items` (via `estimation_id -> planner_estimations.org_id`), `planner_investor_transactions` (via `investor_id -> planner_investors.org_id`).
2. **Global / Terkunci Dikecualikan (6 tabel):** `planner_pricing_plans`, `planner_user_ai_secrets`, `planner_rate_limits`, `planner_channel_config`, `planner_ai_gap_proposals`, `planner_channel_inbox`.

---

## 3. Mekanisme Audit, Snapshot & Undo yang Sudah Ada

| Mekanisme Eksisting | Status & Temuan | Keputusan Penggunaan di Fase I |
|---|---|---|
| `planner_audit_logs` (`67` baris) | Client-side log sederhana (`action`, `metadata`), tidak punya `nilai_sebelum`/`nilai_sesudah`, tidak memaksa append-only DB trigger, belum mencatat aksi AI terstruktur. | Dipertahankan untuk kompatibilitas lama; jejak resmi Fase I memakai tabel baru `public.audit_events` yang **append-only mutlak** (`42501` row+statement trigger) + auto-redaksi + trigger DB & hook Edge AI. |
| `planner_proactive_audit_logs` (`0` baris) & `planner_autonomy_promotion_logs` (`4` baris) | Sudah memakai pola trigger immutable (`42501`), khusus fitur proaktif / promosi otonomi. | Mengadopsi pola trigger row+statement level `42501` dari `20261206222500_a11_promotion_log_stmt_lock.sql` ke `public.audit_events`. |
| `planner_agent_test_snapshots` (`2` baris) & `ux_data_cleanup_snapshots` | Hanya JSONB kecil untuk pengujian/cleanup, tanpa kompresi, tanpa SHA-256 manifest, tanpa retensi, tanpa mode mesin waktu. | Dibiarkan apa adanya; Fase I menambah `backup_snapshots`, `backup_settings`, `backup_snapshot_payloads`, `backup_restore_copies`, serta private Storage bucket `planner-backups-private`. |
| `planner_reversible_actions` (`85` baris) | Sudah dipakai oleh `undoService.ts` dan `planner-agent-execute-plan` untuk Undo terstruktur dengan `before_state` & `expires_at`. | **Dipakai ulang** untuk mencatat `Undo` pada Pemulihan Sebagian (I3) selain mencatat entri koreksi baru di `audit_events`. |

---

## 4. Keputusan Otonom Tambahan (I0)

### Keputusan I0-2: Penjadwalan Snapshot Harian (`pg_cron` vs Edge HTTP dengan Secret)
- **Konteks:** `pg_cron` berjalan di dalam database tanpa perlu menyimpan service-role secret di script eksternal.
- **Opsi:** (a) Memanggil Edge Function dari `pg_cron` via `pg_net` dengan secret header; (b) Menjalankan fungsi SQL `planner_backup_dispatch_scheduled(now())` di `pg_cron` yang mengekspor payload ter-redaksi ber-SHA-256 ke `backup_snapshot_payloads` (`service_role`-only) serta menyediakan ekspor terkompresi gzip ke bucket `planner-backups-private` dari Edge Function `planner-backup-ops` (`verify_jwt: true`).
- **Pilihan:** **Opsi (b) — Hybrid `pg_cron` SQL + Edge Function Storage Gzip**.
- **Alasan:** Tidak memerlukan penyimpanan secret di `cron.job`, tidak pernah mencetak atau mengekspos kunci, menjamin jadwal harian tetap berjalan bahkan saat tidak ada browser terbuka, dan tetap mendukung unduhan/verifikasi gzip SHA-256 di Storage privat.

### Keputusan I0-3: Pemulihan Default ke Salinan Terpisah (`copy_org_id`)
- **Konteks:** Pemilik mensyaratkan agar pemulihan tidak menimpa data produksi dan `Intero` (`072144fe`) tidak boleh dimutasi oleh pengujian/pemulihan fase ini.
- **Opsi:** (a) Membuat skema PostgreSQL terpisah per snapshot; (b) Membuat **organisasi salinan terpisah** di tabel bisnis ber-`org_id` (dengan remap UUID deterministik agar relasi FK tetap utuh) + metadata di `backup_restore_copies`.
- **Pilihan:** **Opsi (b) — Organisasi salinan terpisah (`copy_org_id`)**.
- **Alasan:** Halaman utama (`Proyek`, `Keuangan`, `SDM`, `Mesin Waktu`) dan seluruh kebijakan RLS Froyek sudah terisolasi murni per `org_id`; membuat org salinan terpisah membuat pemilik bisa langsung membandingkan salinan dengan produksi melalui UI yang sama tanpa risiko merusak migrasi skema Postgres.

### Keputusan I0-4: Paritas Demo & Live pada Layanan `backupAuditService.ts`
- **Konteks:** Uji I8 dan tombol uji I10 wajib berjalan nyata pada org demo dan dilarang berjalan pada `Intero` (`072144fe`).
- **Opsi:** Hanya mendukung live Supabase; atau memakai inti murni yang sama (`agent-core/src/backup/*`) untuk org demo persisten (`localStorage`) dan org live terautentikasi (`planner-backup-ops` + RLS).
- **Pilihan:** **Satu inti murni `agent-core/src/backup/*` untuk Demo & Live**.
- **Alasan:** Menjamin perilaku SHA-256, verifikasi korup, retensi, Mesin Waktu, Undo, redaksi secret, dan kalkulator laporan identik 100% di tes otomatis, pratinjau demo, maupun produksi.
