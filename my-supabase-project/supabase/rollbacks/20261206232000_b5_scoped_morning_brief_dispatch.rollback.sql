-- Rollback B5 morning brief dispatch

CREATE OR REPLACE FUNCTION public.planner_agent_dispatch_morning(
  p_now timestamptz DEFAULT now()
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  RETURN 0;
END;
$function$;

REVOKE ALL ON FUNCTION public.planner_agent_dispatch_morning(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.planner_agent_dispatch_morning(timestamptz) TO service_role;

ALTER TABLE public.planner_agent_settings
  DROP COLUMN IF EXISTS morning_brief_enabled;
