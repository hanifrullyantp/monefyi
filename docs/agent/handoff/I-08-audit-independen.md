# Handoff I-08 — Audit Keamanan Independen Fase I (Opus 5.5 / `pro`)

- **Tujuan:** Melakukan audit independen read-only atas seluruh artefak Fase I (migrasi SQL, RPC/Edge Function, `agent-core/src/backup/`, layanan frontend, integrasi Chat AI, dan halaman Super Admin / Pengaturan Cadangan & Uji).
- **Lingkup Audit Wajib:**
  1. **Kebocoran data snapshot lintas org:** Pastikan RLS pada `backup_snapshots`, `backup_settings`, `backup_restore_copies`, `uji_catatan`, `audit_reports`, dan bucket Storage privat `planner-backups-private` hanya mengizinkan pemilik org bersangkutan atau Super Admin; pastikan `backup_snapshot_payloads` `service_role`-only.
  2. **Celah pemulihan ke produksi & perlindungan Intero (`072144fe-05e4-45c4-9138-61a62cdb18f8`):** Pastikan tidak ada jalur pemulihan penuh ke produksi; pemulihan sebagian pada Intero wajib menolak tanpa persetujuan tertulis pemilik; tombol Uji pada Intero wajib nonaktif di UI & ditolak di server/service.
  3. **Integritas jejak audit (`audit_events`):** Pastikan tidak ada UPDATE/DELETE via SQL/RLS/Edge Function; pastikan `redactAuditPayload` & trigger redaksi memblokir kebocoran secret (`sk-or-v1-`, `AIza`, `ghp_`, `sb_secret_`, `sbp_`, JWT, kolom sensitif).
  4. **Kebenaran dokumen laporan (`audit_reports`):** Pastikan angka pada laporan dihitung deterministik dari tabel `uji_catatan`, `audit_events`, dan `backup_snapshots` (bukan ditulis manual), serta bebas secret/PII berlebihan.
  5. **Kepatuhan I10 & I2 UI:** Pastikan 9 bagian halaman Super Admin & banner Mode Lihat memiliki teks wajib, kontrol terkunci yang tepat, dan bahasa Indonesia sehari-hari tanpa memaparkan detail tabel mentah di permukaan utama.
- **Input Path:**
  - `my-supabase-project/supabase/migrations/20261209130000_i1_backup_tables.sql`
  - `my-supabase-project/supabase/migrations/20261209130500_i5_audit_events_and_redaction.sql`
  - `my-supabase-project/supabase/migrations/20261209131000_i1_backup_retention_fn.sql`
  - `my-supabase-project/supabase/migrations/20261209131200_i1_backup_dispatch_fn.sql`
  - `my-supabase-project/supabase/functions/planner-backup-ops/index.ts`
  - `my-supabase-project/supabase/functions/planner-agent-execute-plan/index.ts`
  - `my-supabase-project/supabase/functions/planner-agent-run/index.ts`
  - `my-supabase-project/supabase/functions/planner-ai-answer/index.ts`
  - `agent-core/src/backup/*.ts`
  - `apps/web/src/services/backupAuditService.ts`
  - `apps/web/src/services/timeMachineChatHelper.ts`
  - `apps/web/src/store/timeMachineStore.ts`
  - `apps/web/src/components/admin/BackupAuditSettingsPanel.tsx`
  - `apps/web/src/pages/SuperAdmin.tsx` & `apps/web/src/pages/Settings.tsx`
- **Batasan:** Read-only. Jangan mengubah kode atau mengeksekusi mutasi database. Laporkan temuan dengan tingkat keparahan `KRITIS | TINGGI | SEDANG | RENDAH` serta status akhir `VERDICT: PASS` atau `VERDICT: FAIL`.
- **Definisi Selesai:** Laporan audit lengkap dengan verifikasi file:line nyata dan `VERDICT: PASS` (0 `KRITIS`, 0 `TINGGI`).
