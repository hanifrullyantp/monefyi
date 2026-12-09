# I-01 — Skema SQL Backup, Mesin Waktu, Audit Append-Only & Catatan Uji (K1/K2)

**Tujuan:** Bangun migrasi SQL idempoten (tanpa `DROP`/`TRUNCATE`) untuk `backup_settings`, `backup_snapshots`, `backup_snapshot_payloads`, `backup_restore_copies`, `audit_events` (append-only + auto-redaksi + trigger 20 tabel bisnis & AI), `uji_catatan`, `audit_reports`, bucket storage privat `planner-backups-private`, serta 2 jadwal `pg_cron`.

**Input:**
- `docs/agent/I-AUDIT-BACKUP.md`
- `my-supabase-project/supabase/migrations/20261206222500_a11_promotion_log_stmt_lock.sql`
- `my-supabase-project/supabase/migrations/20261209090000_h_answer_engine.sql`

**Batasan:**
- Dilarang `DROP`, `TRUNCATE`, penghapusan data, atau mutasi data `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`).
- `audit_events` wajib menolak `UPDATE`/`DELETE` (termasuk 0 baris) dengan `42501` dan otomatis meredaksi secret di trigger `BEFORE INSERT`.
- `get_advisors(security)` wajib `0 ERROR`.

**Definisi selesai:** Migrasi terpasang di `zzwqfmdyncxbolestkqp`, uji SQL `BEGIN; ... ROLLBACK;` lulus (audit trigger, append-only `42501`, redaksi secret, idempotensi snapshot, blokir `anon`), dan `get_advisors` bebas error baru.

**Path keluaran:**
- `my-supabase-project/supabase/migrations/20261209130000_i1_i5_i6_backup_audit_tables.sql`
- `my-supabase-project/supabase/rollbacks/20261209130000_i1_i5_i6_backup_audit_tables_rollback.sql`
