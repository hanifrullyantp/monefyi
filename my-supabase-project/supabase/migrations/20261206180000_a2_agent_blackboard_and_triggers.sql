-- Fase A2: Blackboard Agen Bersama, Event Bus, Hub Komunikasi, Antrean Keputusan,
-- Lock Idempotensi Atomik, Trigger DB, & Telemetri ai_usage_logs.
-- Aditif penuh: TIDAK ADA DROP, DELETE, atau TRUNCATE.

-- 1) Papan Tugas Agen dengan UNIQUE(org_id, idempotency_key) & lock kolom
CREATE TABLE IF NOT EXISTS public.planner_agent_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  sop_id text NOT NULL,
  assigned_agent text NOT NULL CHECK (assigned_agent IN ('manager', 'project', 'finance', 'hr', 'purchasing', 'cs')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'locked', 'awaiting_approval', 'done', 'failed', 'cancelled')),
  priority smallint NOT NULL DEFAULT 3 CHECK (priority BETWEEN 1 AND 5),
  idempotency_key text NOT NULL,
  lock_token uuid,
  locked_until timestamptz,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_planner_agent_tasks_claim
  ON public.planner_agent_tasks (org_id, assigned_agent, status, priority, created_at);

ALTER TABLE public.planner_agent_tasks ENABLE ROW LEVEL SECURITY;

-- 2) Event Bus Internal Agen (diisi oleh DB triggers & webhook, diproses oleh kernel)
CREATE TABLE IF NOT EXISTS public.planner_agent_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  source_table text NOT NULL,
  source_row_id uuid,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_agent_events_unprocessed
  ON public.planner_agent_events (org_id, processed_at, created_at)
  WHERE processed_at IS NULL;

ALTER TABLE public.planner_agent_events ENABLE ROW LEVEL SECURITY;

-- 3) Pesan Hub-and-Spoke (spesialis tidak saling mengirim pesan langsung; harus lewat manager/owner)
CREATE TABLE IF NOT EXISTS public.planner_agent_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  task_id uuid REFERENCES public.planner_agent_tasks(id) ON DELETE CASCADE,
  from_agent text NOT NULL CHECK (from_agent IN ('manager', 'project', 'finance', 'hr', 'purchasing', 'cs', 'owner')),
  to_agent text NOT NULL CHECK (to_agent IN ('manager', 'project', 'finance', 'hr', 'purchasing', 'cs', 'owner')),
  message_type text NOT NULL DEFAULT 'report' CHECK (message_type IN ('assign', 'report', 'question', 'escalation', 'alert', 'note')),
  body text NOT NULL,
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT planner_agent_messages_hub_only CHECK (
    from_agent = 'manager' OR to_agent IN ('manager', 'owner') OR from_agent = to_agent
  )
);

CREATE INDEX IF NOT EXISTS idx_planner_agent_messages_org_created
  ON public.planner_agent_messages (org_id, created_at DESC);

ALTER TABLE public.planner_agent_messages ENABLE ROW LEVEL SECURITY;

-- 4) Antrean Keputusan Pemilik (inbox bukti-terikat)
CREATE TABLE IF NOT EXISTS public.planner_agent_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  task_id uuid REFERENCES public.planner_agent_tasks(id) ON DELETE SET NULL,
  action_id uuid REFERENCES public.planner_agent_actions(id) ON DELETE SET NULL,
  agent_id text NOT NULL CHECK (agent_id IN ('manager', 'project', 'finance', 'hr', 'purchasing', 'cs')),
  title text NOT NULL,
  reason text NOT NULL,
  priority_score integer NOT NULL DEFAULT 50 CHECK (priority_score BETWEEN 0 AND 100),
  impact_rupiah bigint NOT NULL DEFAULT 0,
  evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'cancelled')),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_agent_inbox_pending
  ON public.planner_agent_inbox (org_id, status, priority_score DESC, created_at DESC);

ALTER TABLE public.planner_agent_inbox ENABLE ROW LEVEL SECURITY;

-- 5) Kebijakan RLS idempoten per tenant berbasis is_org_member
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_tasks' AND policyname = 'planner_agent_tasks_select') THEN
    CREATE POLICY planner_agent_tasks_select ON public.planner_agent_tasks
      FOR SELECT TO authenticated USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_tasks' AND policyname = 'planner_agent_tasks_insert') THEN
    CREATE POLICY planner_agent_tasks_insert ON public.planner_agent_tasks
      FOR INSERT TO authenticated WITH CHECK (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_tasks' AND policyname = 'planner_agent_tasks_update') THEN
    CREATE POLICY planner_agent_tasks_update ON public.planner_agent_tasks
      FOR UPDATE TO authenticated USING (public.is_org_member(org_id, 'worker')) WITH CHECK (public.is_org_member(org_id, 'worker'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_events' AND policyname = 'planner_agent_events_select') THEN
    CREATE POLICY planner_agent_events_select ON public.planner_agent_events
      FOR SELECT TO authenticated USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_events' AND policyname = 'planner_agent_events_insert') THEN
    CREATE POLICY planner_agent_events_insert ON public.planner_agent_events
      FOR INSERT TO authenticated WITH CHECK (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_events' AND policyname = 'planner_agent_events_update') THEN
    CREATE POLICY planner_agent_events_update ON public.planner_agent_events
      FOR UPDATE TO authenticated USING (public.is_org_member(org_id, 'worker')) WITH CHECK (public.is_org_member(org_id, 'worker'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_messages' AND policyname = 'planner_agent_messages_select') THEN
    CREATE POLICY planner_agent_messages_select ON public.planner_agent_messages
      FOR SELECT TO authenticated USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_messages' AND policyname = 'planner_agent_messages_insert') THEN
    CREATE POLICY planner_agent_messages_insert ON public.planner_agent_messages
      FOR INSERT TO authenticated WITH CHECK (public.is_org_member(org_id, 'worker'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_inbox' AND policyname = 'planner_agent_inbox_select') THEN
    CREATE POLICY planner_agent_inbox_select ON public.planner_agent_inbox
      FOR SELECT TO authenticated USING (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_inbox' AND policyname = 'planner_agent_inbox_insert') THEN
    CREATE POLICY planner_agent_inbox_insert ON public.planner_agent_inbox
      FOR INSERT TO authenticated WITH CHECK (public.is_org_member(org_id, 'worker'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'planner_agent_inbox' AND policyname = 'planner_agent_inbox_update') THEN
    CREATE POLICY planner_agent_inbox_update ON public.planner_agent_inbox
      FOR UPDATE TO authenticated USING (public.is_org_member(org_id, 'manager')) WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
END $$;

-- 6) RPC Klaim Tugas Atomik dengan Lock Anti-Double-Execution (FOR UPDATE SKIP LOCKED)
CREATE OR REPLACE FUNCTION public.planner_agent_claim_next_task(
  p_org_id uuid,
  p_agent text,
  p_lock_seconds integer DEFAULT 120
)
RETURNS SETOF public.planner_agent_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_task_id uuid;
  v_secs integer := GREATEST(10, LEAST(900, COALESCE(p_lock_seconds, 120)));
BEGIN
  IF COALESCE(auth.role(), '') = 'anon' THEN
    RAISE EXCEPTION 'akses_ditolak';
  END IF;
  IF auth.uid() IS NOT NULL AND NOT public.is_org_member(p_org_id, 'worker') THEN
    RAISE EXCEPTION 'akses_ditolak';
  END IF;

  SELECT t.id INTO v_task_id
  FROM public.planner_agent_tasks t
  WHERE t.org_id = p_org_id
    AND t.assigned_agent = p_agent
    AND (
      t.status = 'queued'
      OR (t.status = 'locked' AND (t.locked_until IS NULL OR t.locked_until < now()))
    )
  ORDER BY t.priority ASC, t.created_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF v_task_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  UPDATE public.planner_agent_tasks
  SET status = 'locked',
      lock_token = gen_random_uuid(),
      locked_until = now() + make_interval(secs => v_secs),
      updated_at = now()
  WHERE id = v_task_id
  RETURNING *;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.planner_agent_claim_next_task(uuid, text, integer) TO authenticated, service_role;

-- 7) RPC Telemetri ke ai_usage_logs
CREATE OR REPLACE FUNCTION public.planner_agent_log_usage(
  p_tenant_id uuid,
  p_user_id uuid,
  p_session_id uuid,
  p_provider text,
  p_model text,
  p_success boolean,
  p_response_time_ms integer,
  p_confidence double precision,
  p_prompt_tokens integer,
  p_completion_tokens integer,
  p_cost_usd numeric DEFAULT 0,
  p_error_message text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
BEGIN
  IF COALESCE(auth.role(), '') = 'anon' THEN
    RAISE EXCEPTION 'akses_ditolak';
  END IF;
  IF auth.uid() IS NOT NULL AND NOT public.is_org_member(p_tenant_id, 'worker') THEN
    RAISE EXCEPTION 'akses_ditolak';
  END IF;

  INSERT INTO public.ai_usage_logs (
    user_id, tenant_id, command_session_id, provider, model,
    success, response_time_ms, confidence, prompt_tokens, completion_tokens,
    cost_usd, error_message
  )
  VALUES (
    p_user_id, p_tenant_id, p_session_id,
    COALESCE(NULLIF(p_provider, ''), 'agent-kernel'),
    COALESCE(NULLIF(p_model, ''), 'gemini-2.5-flash-lite'),
    COALESCE(p_success, true),
    p_response_time_ms,
    p_confidence,
    p_prompt_tokens,
    p_completion_tokens,
    COALESCE(p_cost_usd, 0),
    p_error_message
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.planner_agent_log_usage(uuid, uuid, uuid, text, text, boolean, integer, double precision, integer, integer, numeric, text) TO authenticated, service_role;

-- 8) Fungsi Trigger Event Bus DB (non-blocking: EXCEPTION WHEN OTHERS THEN NULL)
CREATE OR REPLACE FUNCTION public.planner_emit_agent_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_new jsonb := to_jsonb(NEW);
  v_org_id uuid;
  v_project_id uuid;
  v_row_id uuid;
  v_event_type text;
BEGIN
  v_org_id := NULLIF(v_new->>'org_id', '')::uuid;
  v_project_id := NULLIF(v_new->>'project_id', '')::uuid;
  v_row_id := NULLIF(v_new->>'id', '')::uuid;

  IF v_org_id IS NULL AND v_project_id IS NOT NULL THEN
    SELECT p.org_id INTO v_org_id
    FROM public.planner_projects p
    WHERE p.id = v_project_id
    LIMIT 1;
  END IF;

  IF v_org_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_event_type := CASE TG_TABLE_NAME
    WHEN 'planner_cost_realizations' THEN 'cost_realization_' || lower(TG_OP)
    WHEN 'planner_work_items' THEN 'work_item_' || lower(TG_OP)
    WHEN 'planner_attendance_records' THEN 'attendance_' || lower(TG_OP)
    ELSE TG_TABLE_NAME || '_' || lower(TG_OP)
  END;

  INSERT INTO public.planner_agent_events (org_id, event_type, source_table, source_row_id, payload)
  VALUES (
    v_org_id,
    v_event_type,
    TG_TABLE_NAME,
    v_row_id,
    jsonb_strip_nulls(jsonb_build_object(
      'op', TG_OP,
      'project_id', v_project_id,
      'status', v_new->>'status',
      'is_offsite', v_new->'is_offsite'
    ))
  );

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RETURN NEW;
END;
$function$;

DO $$
BEGIN
  IF to_regclass('public.planner_cost_realizations') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'trg_a2_emit_cost_realization_event' AND tgrelid = 'public.planner_cost_realizations'::regclass
  ) THEN
    CREATE TRIGGER trg_a2_emit_cost_realization_event
      AFTER INSERT OR UPDATE ON public.planner_cost_realizations
      FOR EACH ROW EXECUTE FUNCTION public.planner_emit_agent_event();
  END IF;

  IF to_regclass('public.planner_work_items') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'trg_a2_emit_work_item_event' AND tgrelid = 'public.planner_work_items'::regclass
  ) THEN
    CREATE TRIGGER trg_a2_emit_work_item_event
      AFTER INSERT OR UPDATE ON public.planner_work_items
      FOR EACH ROW EXECUTE FUNCTION public.planner_emit_agent_event();
  END IF;

  IF to_regclass('public.planner_attendance_records') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'trg_a2_emit_attendance_event' AND tgrelid = 'public.planner_attendance_records'::regclass
  ) THEN
    CREATE TRIGGER trg_a2_emit_attendance_event
      AFTER INSERT OR UPDATE ON public.planner_attendance_records
      FOR EACH ROW EXECUTE FUNCTION public.planner_emit_agent_event();
  END IF;
END $$;
