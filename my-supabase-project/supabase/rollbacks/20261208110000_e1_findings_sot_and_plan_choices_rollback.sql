-- Rollback untuk 20261208110000_e1_findings_sot_and_plan_choices.sql
DROP TABLE IF EXISTS public.planner_org_audit_policies;

UPDATE public.planner_agent_plans
  SET status = 'dijeda'
  WHERE status = 'tertunda';

ALTER TABLE public.planner_agent_plans
  DROP CONSTRAINT IF EXISTS planner_agent_plans_status_check;

ALTER TABLE public.planner_agent_plans
  ADD CONSTRAINT planner_agent_plans_status_check CHECK (
    status IN ('menyusun', 'siap', 'menunggu_persetujuan', 'disetujui', 'berjalan', 'dijeda', 'selesai', 'sebagian', 'dibatalkan', 'gagal')
  );

ALTER TABLE public.planner_agent_plans
  DROP COLUMN IF EXISTS stalled_reason,
  DROP COLUMN IF EXISTS stage_started_at,
  DROP COLUMN IF EXISTS last_heartbeat_at,
  DROP COLUMN IF EXISTS reconciliation,
  DROP COLUMN IF EXISTS cluster_choices;

DROP INDEX IF EXISTS public.idx_planner_agent_findings_org_impact;
DROP INDEX IF EXISTS public.idx_planner_agent_findings_plan;

ALTER TABLE public.planner_agent_findings
  DROP COLUMN IF EXISTS impact_kind,
  DROP COLUMN IF EXISTS entity_display_name,
  DROP COLUMN IF EXISTS event_date,
  DROP COLUMN IF EXISTS age_days,
  DROP COLUMN IF EXISTS reason_flagged,
  DROP COLUMN IF EXISTS suggested_fix,
  DROP COLUMN IF EXISTS app_route,
  DROP COLUMN IF EXISTS priority_tier,
  DROP COLUMN IF EXISTS plan_id;
