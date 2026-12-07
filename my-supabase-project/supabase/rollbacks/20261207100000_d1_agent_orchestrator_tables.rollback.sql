-- Rollback dokumentasi untuk Fase D1 (hanya untuk emergency rollback manual, JANGAN dijalankan rutin di produksi)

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
      IF EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END;
$$;

DROP INDEX IF EXISTS public.idx_planner_agent_chat_messages_org_session_created;
ALTER TABLE public.planner_agent_chat_messages DROP COLUMN IF EXISTS mode;
ALTER TABLE public.planner_agent_chat_messages DROP COLUMN IF EXISTS session_id;

DROP TABLE IF EXISTS public.planner_agent_plan_events;
DROP TABLE IF EXISTS public.planner_agent_plan_steps;
DROP TABLE IF EXISTS public.planner_agent_limitations;
DROP TABLE IF EXISTS public.planner_agent_notices;
DROP TABLE IF EXISTS public.planner_agent_plans;
DROP TABLE IF EXISTS public.planner_agent_findings;
DROP TABLE IF EXISTS public.planner_agent_chat_sessions;
