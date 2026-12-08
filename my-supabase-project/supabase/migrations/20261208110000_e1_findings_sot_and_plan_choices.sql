-- Fase E1: Satu sumber kebenaran temuan, jenis dampak, watchdog rencana macet & kebijakan audit pemilik
-- Strictly additive & idempotent: ZERO DROP TRUNCATE / DELETE data historis.

-- 1. Kolom lengkap pada planner_agent_findings agar menjadi satu-satunya sumber temuan individual
ALTER TABLE public.planner_agent_findings
  ADD COLUMN IF NOT EXISTS impact_kind text NOT NULL DEFAULT 'non_nominal'
    CHECK (impact_kind IN (
      'uang_bisa_ditagih',
      'uang_keluar_tanpa_bukti',
      'selisih_saldo',
      'nilai_pekerjaan_terancam',
      'kelebihan_biaya',
      'non_nominal'
    )),
  ADD COLUMN IF NOT EXISTS entity_display_name text,
  ADD COLUMN IF NOT EXISTS event_date date,
  ADD COLUMN IF NOT EXISTS age_days integer NOT NULL DEFAULT 0 CHECK (age_days >= 0),
  ADD COLUMN IF NOT EXISTS reason_flagged text,
  ADD COLUMN IF NOT EXISTS suggested_fix text,
  ADD COLUMN IF NOT EXISTS app_route text,
  ADD COLUMN IF NOT EXISTS priority_tier text NOT NULL DEFAULT 'penting'
    CHECK (priority_tier IN ('mendesak', 'penting', 'catatan')),
  ADD COLUMN IF NOT EXISTS plan_id uuid REFERENCES public.planner_agent_plans(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_planner_agent_findings_org_impact
  ON public.planner_agent_findings (org_id, impact_kind, priority_tier);

CREATE INDEX IF NOT EXISTS idx_planner_agent_findings_plan
  ON public.planner_agent_findings (plan_id)
  WHERE plan_id IS NOT NULL;

-- Catatan: pertahankan indeks parsial uq_planner_agent_findings_active_dedupe (WHERE status NOT IN ('selesai','diabaikan'))
-- agar riwayat temuan selesai/diabaikan tidak hilang & dapat dibuka kembali tanpa tabrakan dedupe_key.

-- 2. Kolom watchdog, rekonsiliasi, & pilihan klaster pada planner_agent_plans
ALTER TABLE public.planner_agent_plans
  ADD COLUMN IF NOT EXISTS stalled_reason text,
  ADD COLUMN IF NOT EXISTS stage_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_heartbeat_at timestamptz,
  ADD COLUMN IF NOT EXISTS reconciliation jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS cluster_choices jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.planner_agent_plans
  DROP CONSTRAINT IF EXISTS planner_agent_plans_status_check;

ALTER TABLE public.planner_agent_plans
  ADD CONSTRAINT planner_agent_plans_status_check CHECK (
    status IN (
      'menyusun',
      'tertunda',
      'siap',
      'menunggu_persetujuan',
      'disetujui',
      'berjalan',
      'dijeda',
      'selesai',
      'sebagian',
      'dibatalkan',
      'gagal'
    )
  );

-- 3. Tabel kebijakan audit per organisasi (menyimpan jawaban pemilik: batas nota, abaikan, penggabungan pihak)
CREATE TABLE IF NOT EXISTS public.planner_org_audit_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  policy_key text NOT NULL,
  policy_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  answer_label text,
  answered_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  answered_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, policy_key)
);

CREATE INDEX IF NOT EXISTS idx_planner_org_audit_policies_org
  ON public.planner_org_audit_policies (org_id, updated_at DESC);

ALTER TABLE public.planner_org_audit_policies ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.planner_org_audit_policies FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE public.planner_org_audit_policies TO authenticated, service_role;

DROP POLICY IF EXISTS planner_org_audit_policies_select ON public.planner_org_audit_policies;
CREATE POLICY planner_org_audit_policies_select
  ON public.planner_org_audit_policies
  FOR SELECT
  TO authenticated
  USING (public.is_org_member(org_id, 'worker'));

DROP POLICY IF EXISTS planner_org_audit_policies_insert ON public.planner_org_audit_policies;
CREATE POLICY planner_org_audit_policies_insert
  ON public.planner_org_audit_policies
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_org_member(org_id, 'manager'));

DROP POLICY IF EXISTS planner_org_audit_policies_update ON public.planner_org_audit_policies;
CREATE POLICY planner_org_audit_policies_update
  ON public.planner_org_audit_policies
  FOR UPDATE
  TO authenticated
  USING (public.is_org_member(org_id, 'manager'))
  WITH CHECK (public.is_org_member(org_id, 'manager'));
