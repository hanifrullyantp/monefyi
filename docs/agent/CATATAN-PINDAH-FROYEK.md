# CATATAN-PINDAH-FROYEK — Inventaris Ketergantungan ke `my-supabase-project/`

Semua kode baru diupayakan berada di folder bersama `agent-core/`, `apps/`, `packages/`, `docs/`, dan `scripts/`. File di bawah ini berada di `my-supabase-project/` sehingga **wajib ikut disalin / di-port** saat repositori `hanifrullyantp/froyek` disinkronkan dari `monefyi`.

| Fase | Path di `monefyi` | Peran | Ketergantungan / Catatan Porting ke `froyek` |
|---|---|---|---|
| **A1** | `my-supabase-project/supabase/functions/_shared/agent/runtime.ts` | Runtime keselamatan agen (hasil generate dari `agent-core/src/runtime.ts`) | Sinkronkan via `node scripts/sync-agent-shared.mjs`; impor relatif `../domain/{errors,dates}.ts` harus tetap ada di `_shared/domain/`. |
| **A1** | `my-supabase-project/supabase/functions/planner-agent-run/index.ts` | Endpoint utama run agen | Membutuhkan `_shared/agent/{runtime,flow}.ts`, `_shared/{audit,cors,monitoring}.ts`, serta tabel `planner_autonomy_policies`, `planner_agent_settings/runs/actions/usage`. |
| **A1** | `my-supabase-project/supabase/migrations/20261206170000_a1_agent_reports_legacy_flag_and_stop_static_cron.sql` (+ rollback `rollbacks/20261206170000_*`) | Tambah `report_kind` + `evidence_refs`, tandai 775 baris statis `legacy_placeholder`, nonaktifkan cron laporan pagi statis | Bergantung pada `planner_agent_reports`, `planner_agent_dispatch_morning(timestamptz)`, dan `cron.job` via `cron.alter_job` (jika `pg_cron` aktif di target Supabase). |
| **A1** | `my-supabase-project/supabase/migrations/20261206170500_a1_rls_presentation_tables.sql` (+ rollback `rollbacks/20261206170500_*`) | RLS minimum aman untuk 6 tabel aplikasi presentasi (`attendees`, `questions`, `rt_events`, `scores`, `sessions`, `stage_state`) | Khusus schema `public` yang masih dipakai bersama `interactive-luxury-presentation-app`; jika repo `froyek` punya DB terpisah tanpa 6 tabel ini, lewati migrasi ini. |
