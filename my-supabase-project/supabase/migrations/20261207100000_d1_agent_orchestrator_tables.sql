-- Fase D1: Tabel Orkestrator Rencana Perbaikan, Mesin Pemeriksa Bisnis, Keluhan Sistem & Chat Sesi
-- Strictly additive & idempotent: ZERO DROP / TRUNCATE / DELETE.
-- Mengikuti baseline schema zzwqfmdyncxbolestkqp dan helper RLS is_org_member / is_platform_admin.

-- 1. planner_agent_findings
CREATE TABLE IF NOT EXISTS public.planner_agent_findings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  domain text NOT NULL CHECK (domain IN ('proyek', 'keuangan', 'sdm', 'purchasing', 'cs', 'kualitas_data', 'kandidat_detektor')),
  detector text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('kritis', 'tinggi', 'sedang', 'rendah', 'info')),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  rupiah_impact bigint NOT NULL DEFAULT 0 CHECK (rupiah_impact >= 0),
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key text NOT NULL,
  status text NOT NULL DEFAULT 'baru' CHECK (status IN ('baru', 'ditriase', 'dalam_rencana', 'dikerjakan', 'selesai', 'diabaikan', 'dieskalasi')),
  root_cause_key text,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_agent_findings_active_dedupe
  ON public.planner_agent_findings (org_id, dedupe_key)
  WHERE status NOT IN ('selesai', 'diabaikan');

CREATE INDEX IF NOT EXISTS idx_planner_agent_findings_org_status
  ON public.planner_agent_findings (org_id, status, domain, severity);

CREATE INDEX IF NOT EXISTS idx_planner_agent_findings_org_seen
  ON public.planner_agent_findings (org_id, first_seen_at DESC);

-- 2. planner_agent_plans
CREATE TABLE IF NOT EXISTS public.planner_agent_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  parent_plan_id uuid REFERENCES public.planner_agent_plans(id) ON DELETE SET NULL,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'menyusun' CHECK (
    status IN ('menyusun', 'siap', 'menunggu_persetujuan', 'disetujui', 'berjalan', 'dijeda', 'selesai', 'sebagian', 'dibatalkan', 'gagal')
  ),
  trigger text NOT NULL DEFAULT 'klik_pemilik' CHECK (trigger IN ('klik_pemilik', 'jadwal', 'notifikasi', 'revisi_chat')),
  current_stage text NOT NULL DEFAULT 'pindai',
  summary text NOT NULL DEFAULT '',
  analysis jsonb NOT NULL DEFAULT '{}'::jsonb,
  health_before integer CHECK (health_before IS NULL OR (health_before BETWEEN 0 AND 100)),
  health_after integer CHECK (health_after IS NULL OR (health_after BETWEEN 0 AND 100)),
  model_used text,
  tokens integer NOT NULL DEFAULT 0 CHECK (tokens >= 0),
  cost numeric(12, 6) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  request_budget integer NOT NULL DEFAULT 60 CHECK (request_budget >= 1),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_agent_plans_org_created
  ON public.planner_agent_plans (org_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_planner_agent_plans_org_status
  ON public.planner_agent_plans (org_id, status);

CREATE INDEX IF NOT EXISTS idx_planner_agent_plans_parent
  ON public.planner_agent_plans (parent_plan_id)
  WHERE parent_plan_id IS NOT NULL;

-- 3. planner_agent_notices (satu notifikasi aktif per kind per org — anti-spam)
CREATE TABLE IF NOT EXISTS public.planner_agent_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'data_tidak_rapi',
  severity text NOT NULL DEFAULT 'sedang' CHECK (severity IN ('kritis', 'tinggi', 'sedang', 'rendah', 'info')),
  title text NOT NULL,
  summary text NOT NULL,
  finding_count integer NOT NULL DEFAULT 0 CHECK (finding_count >= 0),
  rupiah_impact bigint NOT NULL DEFAULT 0 CHECK (rupiah_impact >= 0),
  health_score integer NOT NULL DEFAULT 100 CHECK (health_score BETWEEN 0 AND 100),
  affected_domains jsonb NOT NULL DEFAULT '[]'::jsonb,
  plan_id uuid REFERENCES public.planner_agent_plans(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'baru' CHECK (status IN ('baru', 'dilihat', 'ditunda', 'diproses', 'ditutup')),
  snoozed_until timestamptz,
  dedupe_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_agent_notices_active_kind
  ON public.planner_agent_notices (org_id, kind)
  WHERE status IN ('baru', 'dilihat', 'ditunda', 'diproses');

CREATE INDEX IF NOT EXISTS idx_planner_agent_notices_org_updated
  ON public.planner_agent_notices (org_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_planner_agent_notices_plan
  ON public.planner_agent_notices (plan_id)
  WHERE plan_id IS NOT NULL;

-- 4. planner_agent_plan_steps
CREATE TABLE IF NOT EXISTS public.planner_agent_plan_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.planner_agent_plans(id) ON DELETE CASCADE,
  seq integer NOT NULL CHECK (seq >= 1),
  owner_agent text NOT NULL CHECK (owner_agent IN ('manager', 'proyek', 'keuangan', 'sdm', 'purchasing', 'cs')),
  domain text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  finding_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  fix_class text NOT NULL CHECK (fix_class IN ('A_otomatis_reversible', 'B_draf_persetujuan', 'C_tanya_manusia', 'D_keterbatasan_sistem')),
  risk text NOT NULL DEFAULT 'sedang' CHECK (risk IN ('rendah', 'sedang', 'tinggi', 'kritis')),
  rupiah_impact bigint NOT NULL DEFAULT 0 CHECK (rupiah_impact >= 0),
  tool_name text,
  intent text,
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  depends_on jsonb NOT NULL DEFAULT '[]'::jsonb,
  verification text NOT NULL DEFAULT '',
  rollback_note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'diusulkan' CHECK (
    status IN ('diusulkan', 'disetujui', 'ditolak', 'antre', 'berjalan', 'selesai', 'gagal', 'dilewati', 'diurungkan')
  ),
  requires_approval boolean NOT NULL DEFAULT true,
  directive text,
  previous_snapshot jsonb,
  kanban_column text NOT NULL DEFAULT 'direncanakan' CHECK (
    kanban_column IN ('temuan', 'direncanakan', 'menunggu_persetujuan', 'dikerjakan', 'selesai', 'gagal_dibatalkan')
  ),
  result jsonb,
  reversible_action_id uuid REFERENCES public.planner_reversible_actions(id) ON DELETE SET NULL,
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  idempotency_key text,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  executed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_agent_plan_steps_plan_seq
  ON public.planner_agent_plan_steps (plan_id, seq);

CREATE INDEX IF NOT EXISTS idx_planner_agent_plan_steps_org_agent
  ON public.planner_agent_plan_steps (org_id, owner_agent, status);

CREATE INDEX IF NOT EXISTS idx_planner_agent_plan_steps_reversible
  ON public.planner_agent_plan_steps (reversible_action_id)
  WHERE reversible_action_id IS NOT NULL;

-- 5. planner_agent_plan_events (aliran progres langsung)
CREATE TABLE IF NOT EXISTS public.planner_agent_plan_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.planner_agent_plans(id) ON DELETE CASCADE,
  step_id uuid REFERENCES public.planner_agent_plan_steps(id) ON DELETE SET NULL,
  stage text NOT NULL,
  message text NOT NULL,
  level text NOT NULL DEFAULT 'info' CHECK (level IN ('info', 'sukses', 'peringatan', 'galat')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_agent_plan_events_plan_created
  ON public.planner_agent_plan_events (plan_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_planner_agent_plan_events_org_created
  ON public.planner_agent_plan_events (org_id, created_at DESC);

-- 6. planner_agent_limitations (keluhan sistem kelas D)
CREATE TABLE IF NOT EXISTS public.planner_agent_limitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  plan_id uuid REFERENCES public.planner_agent_plans(id) ON DELETE SET NULL,
  owner_agent text NOT NULL DEFAULT 'manager' CHECK (owner_agent IN ('manager', 'proyek', 'keuangan', 'sdm', 'purchasing', 'cs')),
  domain text NOT NULL,
  feature text NOT NULL,
  hambatan text NOT NULL,
  penyebab text NOT NULL,
  usulan text NOT NULL,
  contoh_temuan jsonb NOT NULL DEFAULT '[]'::jsonb,
  jumlah_terdampak integer NOT NULL DEFAULT 1 CHECK (jumlah_terdampak >= 0),
  severity text NOT NULL DEFAULT 'sedang' CHECK (severity IN ('kritis', 'tinggi', 'sedang', 'rendah')),
  status text NOT NULL DEFAULT 'baru' CHECK (status IN ('baru', 'ditinjau', 'diterima', 'ditolak', 'selesai')),
  reviewer_note text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  dedupe_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_agent_limitations_active_dedupe
  ON public.planner_agent_limitations (org_id, dedupe_key)
  WHERE status NOT IN ('ditolak', 'selesai');

CREATE INDEX IF NOT EXISTS idx_planner_agent_limitations_org_status
  ON public.planner_agent_limitations (org_id, status, severity);

CREATE INDEX IF NOT EXISTS idx_planner_agent_limitations_plan
  ON public.planner_agent_limitations (plan_id)
  WHERE plan_id IS NOT NULL;

-- 7. planner_agent_chat_sessions + perluasan planner_agent_chat_messages
CREATE TABLE IF NOT EXISTS public.planner_agent_chat_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT 'Sesi Utama',
  scope_type text NOT NULL DEFAULT 'global' CHECK (scope_type IN ('global', 'proyek', 'domain', 'rencana', 'langkah', 'temuan')),
  scope_id text,
  scope_label text,
  pinned boolean NOT NULL DEFAULT false,
  archived boolean NOT NULL DEFAULT false,
  rolling_summary text,
  parent_session_id uuid REFERENCES public.planner_agent_chat_sessions(id) ON DELETE SET NULL,
  forked_from_message_id uuid,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_agent_chat_sessions_org_activity
  ON public.planner_agent_chat_sessions (org_id, archived, pinned DESC, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_planner_agent_chat_sessions_parent
  ON public.planner_agent_chat_sessions (parent_session_id)
  WHERE parent_session_id IS NOT NULL;

ALTER TABLE public.planner_agent_chat_messages
  ADD COLUMN IF NOT EXISTS session_id uuid REFERENCES public.planner_agent_chat_sessions(id) ON DELETE SET NULL;

ALTER TABLE public.planner_agent_chat_messages
  ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'execute';

CREATE INDEX IF NOT EXISTS idx_planner_agent_chat_messages_org_session_created
  ON public.planner_agent_chat_messages (org_id, session_id, created_at ASC);

-- Backfill idempoten: buat satu sesi bawaan per org yg memiliki pesan tanpa session_id
WITH orgs_with_orphan_msgs AS (
  SELECT DISTINCT m.org_id
  FROM public.planner_agent_chat_messages m
  WHERE m.session_id IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.planner_agent_chat_sessions s
      WHERE s.org_id = m.org_id AND s.scope_type = 'global' AND s.archived = false
    )
)
INSERT INTO public.planner_agent_chat_sessions (org_id, title, scope_type, scope_label)
SELECT org_id, 'Sesi Utama (Bawaan)', 'global', 'Semua Domain'
FROM orgs_with_orphan_msgs;

UPDATE public.planner_agent_chat_messages m
SET session_id = (
  SELECT s.id
  FROM public.planner_agent_chat_sessions s
  WHERE s.org_id = m.org_id AND s.archived = false
  ORDER BY (s.scope_type = 'global') DESC, s.created_at ASC
  LIMIT 1
)
WHERE m.session_id IS NULL;

-- ============================================================
-- Keamanan: Revoke anon/PUBLIC & RLS Ketat per Organisasi
-- ============================================================

REVOKE ALL ON TABLE
  public.planner_agent_findings,
  public.planner_agent_plans,
  public.planner_agent_notices,
  public.planner_agent_plan_steps,
  public.planner_agent_plan_events,
  public.planner_agent_limitations,
  public.planner_agent_chat_sessions
FROM anon, PUBLIC;

GRANT SELECT, INSERT, UPDATE ON TABLE
  public.planner_agent_findings,
  public.planner_agent_plans,
  public.planner_agent_notices,
  public.planner_agent_plan_steps,
  public.planner_agent_plan_events,
  public.planner_agent_limitations,
  public.planner_agent_chat_sessions
TO authenticated;

GRANT ALL ON TABLE
  public.planner_agent_findings,
  public.planner_agent_plans,
  public.planner_agent_notices,
  public.planner_agent_plan_steps,
  public.planner_agent_plan_events,
  public.planner_agent_limitations,
  public.planner_agent_chat_sessions
TO service_role;

ALTER TABLE public.planner_agent_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planner_agent_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planner_agent_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planner_agent_plan_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planner_agent_plan_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planner_agent_limitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planner_agent_chat_sessions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  -- planner_agent_findings
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_findings' AND policyname='planner_agent_findings_select') THEN
    CREATE POLICY planner_agent_findings_select ON public.planner_agent_findings
      FOR SELECT TO authenticated USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_findings' AND policyname='planner_agent_findings_insert') THEN
    CREATE POLICY planner_agent_findings_insert ON public.planner_agent_findings
      FOR INSERT TO authenticated WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_findings' AND policyname='planner_agent_findings_update') THEN
    CREATE POLICY planner_agent_findings_update ON public.planner_agent_findings
      FOR UPDATE TO authenticated USING (public.is_org_member(org_id, 'manager')) WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  -- planner_agent_plans
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_plans' AND policyname='planner_agent_plans_select') THEN
    CREATE POLICY planner_agent_plans_select ON public.planner_agent_plans
      FOR SELECT TO authenticated USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_plans' AND policyname='planner_agent_plans_insert') THEN
    CREATE POLICY planner_agent_plans_insert ON public.planner_agent_plans
      FOR INSERT TO authenticated WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_plans' AND policyname='planner_agent_plans_update') THEN
    CREATE POLICY planner_agent_plans_update ON public.planner_agent_plans
      FOR UPDATE TO authenticated USING (public.is_org_member(org_id, 'manager')) WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  -- planner_agent_notices
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_notices' AND policyname='planner_agent_notices_select') THEN
    CREATE POLICY planner_agent_notices_select ON public.planner_agent_notices
      FOR SELECT TO authenticated USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_notices' AND policyname='planner_agent_notices_insert') THEN
    CREATE POLICY planner_agent_notices_insert ON public.planner_agent_notices
      FOR INSERT TO authenticated WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_notices' AND policyname='planner_agent_notices_update') THEN
    CREATE POLICY planner_agent_notices_update ON public.planner_agent_notices
      FOR UPDATE TO authenticated USING (public.is_org_member(org_id, 'manager')) WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  -- planner_agent_plan_steps
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_plan_steps' AND policyname='planner_agent_plan_steps_select') THEN
    CREATE POLICY planner_agent_plan_steps_select ON public.planner_agent_plan_steps
      FOR SELECT TO authenticated USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_plan_steps' AND policyname='planner_agent_plan_steps_insert') THEN
    CREATE POLICY planner_agent_plan_steps_insert ON public.planner_agent_plan_steps
      FOR INSERT TO authenticated WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_plan_steps' AND policyname='planner_agent_plan_steps_update') THEN
    CREATE POLICY planner_agent_plan_steps_update ON public.planner_agent_plan_steps
      FOR UPDATE TO authenticated USING (public.is_org_member(org_id, 'manager')) WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  -- planner_agent_plan_events
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_plan_events' AND policyname='planner_agent_plan_events_select') THEN
    CREATE POLICY planner_agent_plan_events_select ON public.planner_agent_plan_events
      FOR SELECT TO authenticated USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_plan_events' AND policyname='planner_agent_plan_events_insert') THEN
    CREATE POLICY planner_agent_plan_events_insert ON public.planner_agent_plan_events
      FOR INSERT TO authenticated WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  -- planner_agent_limitations (RLS ketat per org — zero cross-org leak)
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_limitations' AND policyname='planner_agent_limitations_select') THEN
    CREATE POLICY planner_agent_limitations_select ON public.planner_agent_limitations
      FOR SELECT TO authenticated USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_limitations' AND policyname='planner_agent_limitations_insert') THEN
    CREATE POLICY planner_agent_limitations_insert ON public.planner_agent_limitations
      FOR INSERT TO authenticated WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_limitations' AND policyname='planner_agent_limitations_update') THEN
    CREATE POLICY planner_agent_limitations_update ON public.planner_agent_limitations
      FOR UPDATE TO authenticated
      USING (public.is_org_member(org_id, 'manager'))
      WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  -- planner_agent_chat_sessions
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_chat_sessions' AND policyname='planner_agent_chat_sessions_select') THEN
    CREATE POLICY planner_agent_chat_sessions_select ON public.planner_agent_chat_sessions
      FOR SELECT TO authenticated USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_chat_sessions' AND policyname='planner_agent_chat_sessions_insert') THEN
    CREATE POLICY planner_agent_chat_sessions_insert ON public.planner_agent_chat_sessions
      FOR INSERT TO authenticated WITH CHECK (
        public.is_org_member(org_id, 'worker')
        AND (user_id IS NULL OR user_id = (SELECT auth.uid()))
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planner_agent_chat_sessions' AND policyname='planner_agent_chat_sessions_update') THEN
    CREATE POLICY planner_agent_chat_sessions_update ON public.planner_agent_chat_sessions
      FOR UPDATE TO authenticated
      USING (public.is_org_member(org_id, 'worker') AND (user_id IS NULL OR user_id = (SELECT auth.uid()) OR public.is_org_member(org_id, 'manager')))
      WITH CHECK (public.is_org_member(org_id, 'worker'));
  END IF;
END;
$$;

-- ============================================================
-- Supabase Realtime Publication (plan_events, plans, plan_steps, notices)
-- ============================================================

DO $$
DECLARE
  t text;
  realtime_tables text[] := ARRAY[
    'planner_agent_plan_events',
    'planner_agent_plans',
    'planner_agent_plan_steps',
    'planner_agent_notices'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY realtime_tables LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END;
$$;
