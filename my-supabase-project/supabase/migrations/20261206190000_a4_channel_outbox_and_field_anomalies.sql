-- Fase A4: Tabel Antrean Keluar Multi-Kanal, Katalog Anomali Lapangan Berbukti,
-- serta Pemisahan Kolom voice_path dari photo_path pada Pertanyaan Lapangan.
-- Bersifat strictly additive.

ALTER TABLE public.planner_channel_questions
  ADD COLUMN IF NOT EXISTS voice_path text;

CREATE TABLE IF NOT EXISTS public.planner_channel_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('telegram', 'whatsapp_cloud', 'in_app_push')),
  recipient_id text NOT NULL,
  purpose text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'deferred_quiet_hours', 'queued_adapter_unconfigured', 'sent', 'failed', 'cancelled')
  ),
  defer_until timestamptz,
  sent_at timestamptz,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_planner_channel_outbox_due
  ON public.planner_channel_outbox (org_id, status, defer_until, created_at);

ALTER TABLE public.planner_channel_outbox ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.planner_field_anomalies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.planner_projects(id) ON DELETE CASCADE,
  work_item_id uuid,
  anomaly_code text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('medium', 'high', 'critical')),
  title text NOT NULL,
  reason text NOT NULL,
  impact_rupiah bigint NOT NULL DEFAULT 0,
  evidence_refs jsonb NOT NULL CHECK (
    jsonb_typeof(evidence_refs) = 'array' AND jsonb_array_length(evidence_refs) >= 1
  ),
  status text NOT NULL DEFAULT 'open' CHECK (
    status IN ('open', 'acknowledged', 'resolved', 'dismissed')
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_field_anomalies_org_project
  ON public.planner_field_anomalies (org_id, project_id, status, created_at DESC);

ALTER TABLE public.planner_field_anomalies ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_channel_outbox' AND policyname = 'planner_channel_outbox_select'
  ) THEN
    CREATE POLICY planner_channel_outbox_select
      ON public.planner_channel_outbox
      FOR SELECT
      USING (public.is_org_member(org_id, 'worker'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_channel_outbox' AND policyname = 'planner_channel_outbox_insert'
  ) THEN
    CREATE POLICY planner_channel_outbox_insert
      ON public.planner_channel_outbox
      FOR INSERT
      WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_channel_outbox' AND policyname = 'planner_channel_outbox_update'
  ) THEN
    CREATE POLICY planner_channel_outbox_update
      ON public.planner_channel_outbox
      FOR UPDATE
      USING (public.is_org_member(org_id, 'manager'))
      WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_field_anomalies' AND policyname = 'planner_field_anomalies_select'
  ) THEN
    CREATE POLICY planner_field_anomalies_select
      ON public.planner_field_anomalies
      FOR SELECT
      USING (public.is_org_member(org_id, 'worker'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_field_anomalies' AND policyname = 'planner_field_anomalies_insert'
  ) THEN
    CREATE POLICY planner_field_anomalies_insert
      ON public.planner_field_anomalies
      FOR INSERT
      WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'planner_field_anomalies' AND policyname = 'planner_field_anomalies_update'
  ) THEN
    CREATE POLICY planner_field_anomalies_update
      ON public.planner_field_anomalies
      FOR UPDATE
      USING (public.is_org_member(org_id, 'manager'))
      WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
END;
$$;
