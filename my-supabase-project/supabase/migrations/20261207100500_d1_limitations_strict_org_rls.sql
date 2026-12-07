-- Hardening RLS planner_agent_limitations agar 100% terisolasi per org (tanpa is_platform_admin cross-org)
ALTER POLICY planner_agent_limitations_select ON public.planner_agent_limitations
  USING (public.is_org_member(org_id, 'worker'));

ALTER POLICY planner_agent_limitations_update ON public.planner_agent_limitations
  USING (public.is_org_member(org_id, 'manager'))
  WITH CHECK (public.is_org_member(org_id, 'manager'));
