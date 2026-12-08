-- Fase G6 & G7 (Lokal / Preview): Snapshot Kesehatan Bisnis per Periode, Aturan Selalu Setuju Aman, & Feature Flags Permukaan Lama
-- JANGAN dijalankan di produksi sebelum pemilik meninjau & menyetujui pratinjau lokal.

CREATE TABLE IF NOT EXISTS public.planner_business_health_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  periode text NOT NULL,
  skor integer NULL,
  skor_per_domain jsonb NOT NULL DEFAULT '{}'::jsonb,
  jumlah_perlu_perhatian integer NOT NULL DEFAULT 0,
  jumlah_bisa_dibereskan_ai integer NOT NULL DEFAULT 0,
  jumlah_butuh_keputusan integer NOT NULL DEFAULT 0,
  klaster_ringkas jsonb NOT NULL DEFAULT '[]'::jsonb,
  sumber_scan text NOT NULL DEFAULT 'manual',
  dibuat_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_bhs_org_periode
  ON public.planner_business_health_snapshots (org_id, periode, dibuat_at DESC);

ALTER TABLE public.planner_business_health_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS planner_bhs_org_select ON public.planner_business_health_snapshots;
CREATE POLICY planner_bhs_org_select
  ON public.planner_business_health_snapshots
  FOR SELECT
  TO authenticated
  USING (public.is_org_member(org_id, 'worker'::text));

DROP POLICY IF EXISTS planner_bhs_org_insert ON public.planner_business_health_snapshots;
CREATE POLICY planner_bhs_org_insert
  ON public.planner_business_health_snapshots
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_org_member(org_id, 'manager'::text));

REVOKE ALL ON public.planner_business_health_snapshots FROM PUBLIC, anon;
GRANT SELECT, INSERT ON public.planner_business_health_snapshots TO authenticated;

CREATE TABLE IF NOT EXISTS public.planner_agent_auto_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  action_type text NOT NULL,
  label text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz NULL,
  CONSTRAINT planner_agent_auto_approvals_non_money_chk CHECK (
    action_type IN (
      'update_empty_metadata',
      'propose_field_followup_task',
      'recalc_project_progress_cache',
      'expire_stale_portal_tokens',
      'group_duplicate_notifications'
    )
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_auto_approvals_active
  ON public.planner_agent_auto_approvals (org_id, action_type)
  WHERE is_active = true;

ALTER TABLE public.planner_agent_auto_approvals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS planner_auto_approvals_rls ON public.planner_agent_auto_approvals;
CREATE POLICY planner_auto_approvals_rls
  ON public.planner_agent_auto_approvals
  FOR ALL
  TO authenticated
  USING (public.is_org_member(org_id, 'owner'::text))
  WITH CHECK (public.is_org_member(org_id, 'owner'::text) AND user_id = auth.uid());

REVOKE ALL ON public.planner_agent_auto_approvals FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.planner_agent_auto_approvals TO authenticated;

CREATE TABLE IF NOT EXISTS public.planner_ui_feature_flags (
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  flag_key text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, flag_key)
);

ALTER TABLE public.planner_ui_feature_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS planner_ui_flags_select ON public.planner_ui_feature_flags;
CREATE POLICY planner_ui_flags_select
  ON public.planner_ui_feature_flags
  FOR SELECT
  TO authenticated
  USING (public.is_org_member(org_id, 'worker'::text));

DROP POLICY IF EXISTS planner_ui_flags_write ON public.planner_ui_feature_flags;
CREATE POLICY planner_ui_flags_write
  ON public.planner_ui_feature_flags
  FOR ALL
  TO authenticated
  USING (public.is_org_member(org_id, 'owner'::text))
  WITH CHECK (public.is_org_member(org_id, 'owner'::text));

REVOKE ALL ON public.planner_ui_feature_flags FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.planner_ui_feature_flags TO authenticated;
