-- Fase I (I1, I3, I6): Tabel cadangan, mesin waktu, salinan pemulihan, catatan uji, laporan, & bucket privat.
-- Idempoten penuh, RLS ketat, bebas DROP / TRUNCATE.

-- 1. Storage bucket privat
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'planner-backups-private',
  'planner-backups-private',
  false,
  52428800,
  ARRAY['application/gzip', 'application/x-gzip', 'application/json']
)
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'planner_backups_private_select_owner'
  ) THEN
    CREATE POLICY planner_backups_private_select_owner
      ON storage.objects
      FOR SELECT
      TO authenticated
      USING (
        bucket_id = 'planner-backups-private'
        AND (
          public.is_super_admin()
          OR (
            (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            AND public.is_org_member(((storage.foldername(name))[1])::uuid, 'owner')
          )
        )
      );
  END IF;
END $$;

-- 2. Pengaturan cadangan per organisasi (I10)
CREATE TABLE IF NOT EXISTS public.backup_settings (
  org_id uuid PRIMARY KEY REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  scheduled_enabled boolean NOT NULL DEFAULT false,
  schedule_frequency text NOT NULL DEFAULT 'daily' CHECK (schedule_frequency IN ('daily', 'weekly')),
  schedule_hour integer NOT NULL DEFAULT 2 CHECK (schedule_hour >= 0 AND schedule_hour <= 23),
  schedule_timezone text NOT NULL DEFAULT 'Asia/Pontianak',
  retention_daily_days integer NOT NULL DEFAULT 14 CHECK (retention_daily_days >= 7 AND retention_daily_days <= 365),
  retention_weekly_weeks integer NOT NULL DEFAULT 8 CHECK (retention_weekly_weeks >= 2 AND retention_weekly_weeks <= 104),
  retention_monthly_months integer NOT NULL DEFAULT 12 CHECK (retention_monthly_months >= 3 AND retention_monthly_months <= 60),
  excluded_tables text[] NOT NULL DEFAULT '{}',
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.backup_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.backup_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.backup_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.backup_settings TO service_role;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'backup_settings' AND policyname = 'backup_settings_select_owner'
  ) THEN
    CREATE POLICY backup_settings_select_owner
      ON public.backup_settings
      FOR SELECT
      TO authenticated
      USING (public.is_org_member(org_id, 'owner') OR public.is_super_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'backup_settings' AND policyname = 'backup_settings_insert_owner'
  ) THEN
    CREATE POLICY backup_settings_insert_owner
      ON public.backup_settings
      FOR INSERT
      TO authenticated
      WITH CHECK (public.is_org_member(org_id, 'owner') OR public.is_super_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'backup_settings' AND policyname = 'backup_settings_update_owner'
  ) THEN
    CREATE POLICY backup_settings_update_owner
      ON public.backup_settings
      FOR UPDATE
      TO authenticated
      USING (public.is_org_member(org_id, 'owner') OR public.is_super_admin())
      WITH CHECK (public.is_org_member(org_id, 'owner') OR public.is_super_admin());
  END IF;
END $$;

-- 3. Metadata snapshot & payload internal (I1)
CREATE TABLE IF NOT EXISTS public.backup_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  cakupan text[] NOT NULL DEFAULT '{}',
  dibuat_at timestamptz NOT NULL DEFAULT now(),
  pemicu text NOT NULL CHECK (pemicu IN ('terjadwal', 'manual', 'sebelum_perubahan_besar', 'sebelum_pemulihan')),
  periode_kunci text NOT NULL,
  tier_retensi text NOT NULL DEFAULT 'harian' CHECK (tier_retensi IN ('harian', 'mingguan', 'bulanan')),
  status text NOT NULL DEFAULT 'membuat' CHECK (status IN ('membuat', 'siap', 'rusak', 'kedaluwarsa', 'dihapus_retensi')),
  checksum text NOT NULL DEFAULT '',
  manifest_checksum text NOT NULL DEFAULT '',
  jumlah_baris_per_tabel jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_baris integer NOT NULL DEFAULT 0 CHECK (total_baris >= 0),
  ukuran_bytes bigint NOT NULL DEFAULT 0 CHECK (ukuran_bytes >= 0),
  storage_path text NULL,
  verified_at timestamptz NULL,
  verification_error text NULL,
  kedaluwarsa_at timestamptz NOT NULL,
  created_by uuid NULL,
  CONSTRAINT uq_backup_snapshots_idempotent UNIQUE (org_id, pemicu, periode_kunci)
);

CREATE INDEX IF NOT EXISTS idx_backup_snapshots_org_time
  ON public.backup_snapshots (org_id, dibuat_at DESC);

CREATE INDEX IF NOT EXISTS idx_backup_snapshots_status_expiry
  ON public.backup_snapshots (status, kedaluwarsa_at);

ALTER TABLE public.backup_snapshots ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.backup_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.backup_snapshots TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.backup_snapshots TO service_role;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'backup_snapshots' AND policyname = 'backup_snapshots_select_owner'
  ) THEN
    CREATE POLICY backup_snapshots_select_owner
      ON public.backup_snapshots
      FOR SELECT
      TO authenticated
      USING (public.is_org_member(org_id, 'owner') OR public.is_super_admin());
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.backup_snapshot_payloads (
  snapshot_id uuid PRIMARY KEY REFERENCES public.backup_snapshots(id) ON DELETE CASCADE,
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  payload_jsonb jsonb NOT NULL,
  sha256 text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_backup_snapshot_payloads_org
  ON public.backup_snapshot_payloads (org_id, created_at DESC);

ALTER TABLE public.backup_snapshot_payloads ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.backup_snapshot_payloads FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.backup_snapshot_payloads TO service_role;

-- 4. Pelacak salinan pemulihan (I3)
CREATE TABLE IF NOT EXISTS public.backup_restore_copies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  snapshot_id uuid NOT NULL REFERENCES public.backup_snapshots(id) ON DELETE RESTRICT,
  copy_org_id uuid NULL REFERENCES public.planner_organizations(id) ON DELETE SET NULL,
  copy_name text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('salinan_penuh', 'pemulihan_sebagian')),
  status text NOT NULL DEFAULT 'siap' CHECK (status IN ('siap', 'gagal', 'dibatalkan')),
  row_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  checksum text NOT NULL DEFAULT '',
  pre_restore_snapshot_id uuid NULL REFERENCES public.backup_snapshots(id) ON DELETE SET NULL,
  reversible_action_id uuid NULL,
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_backup_restore_copies_source
  ON public.backup_restore_copies (source_org_id, created_at DESC);

ALTER TABLE public.backup_restore_copies ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.backup_restore_copies FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.backup_restore_copies TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.backup_restore_copies TO service_role;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'backup_restore_copies' AND policyname = 'backup_restore_copies_select_owner'
  ) THEN
    CREATE POLICY backup_restore_copies_select_owner
      ON public.backup_restore_copies
      FOR SELECT
      TO authenticated
      USING (public.is_org_member(source_org_id, 'owner') OR public.is_super_admin());
  END IF;
END $$;

-- 5. Catatan uji & dokumen laporan terstruktur (I6)
CREATE TABLE IF NOT EXISTS public.uji_catatan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  skenario_id text NOT NULL,
  peran text NOT NULL,
  input_ringkas text NOT NULL,
  hasil_diharapkan text NOT NULL,
  hasil_aktual text NOT NULL,
  status text NOT NULL CHECK (status IN ('lulus', 'gagal', 'kebutuhan_konfirmasi')),
  bukti jsonb NOT NULL DEFAULT '{}'::jsonb,
  model_dipakai text NULL,
  waktu timestamptz NOT NULL DEFAULT now(),
  created_by uuid NULL
);

CREATE INDEX IF NOT EXISTS idx_uji_catatan_org_waktu
  ON public.uji_catatan (org_id, waktu DESC);

ALTER TABLE public.uji_catatan ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.uji_catatan FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.uji_catatan TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.uji_catatan TO service_role;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'uji_catatan' AND policyname = 'uji_catatan_select_owner'
  ) THEN
    CREATE POLICY uji_catatan_select_owner
      ON public.uji_catatan
      FOR SELECT
      TO authenticated
      USING (public.is_org_member(org_id, 'owner') OR public.is_super_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'uji_catatan' AND policyname = 'uji_catatan_insert_owner'
  ) THEN
    CREATE POLICY uji_catatan_insert_owner
      ON public.uji_catatan
      FOR INSERT
      TO authenticated
      WITH CHECK (
        (public.is_org_member(org_id, 'owner') OR public.is_super_admin())
        AND org_id <> '072144fe-05e4-45c4-9138-61a62cdb18f8'::uuid
      );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.audit_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  fase text NOT NULL,
  versi text NOT NULL,
  rentang_mulai timestamptz NOT NULL,
  rentang_selesai timestamptz NOT NULL,
  ringkasan_sumber jsonb NOT NULL DEFAULT '{}'::jsonb,
  ringkasan_angka jsonb NOT NULL DEFAULT '{}'::jsonb,
  dokumen_markdown text NOT NULL,
  dibuat_oleh uuid NULL,
  dibuat_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_reports_org_dibuat
  ON public.audit_reports (org_id, dibuat_at DESC);

ALTER TABLE public.audit_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.audit_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.audit_reports TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.audit_reports TO service_role;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'audit_reports' AND policyname = 'audit_reports_select_owner'
  ) THEN
    CREATE POLICY audit_reports_select_owner
      ON public.audit_reports
      FOR SELECT
      TO authenticated
      USING (public.is_org_member(org_id, 'owner') OR public.is_super_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'audit_reports' AND policyname = 'audit_reports_insert_owner'
  ) THEN
    CREATE POLICY audit_reports_insert_owner
      ON public.audit_reports
      FOR INSERT
      TO authenticated
      WITH CHECK (public.is_org_member(org_id, 'owner') OR public.is_super_admin());
  END IF;
END $$;
