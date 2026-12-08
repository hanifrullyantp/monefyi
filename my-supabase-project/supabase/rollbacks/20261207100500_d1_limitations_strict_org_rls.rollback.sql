-- Rollback 20261207100500: kembalikan policy planner_agent_limitations ke definisi migrasi 20261207100000
ALTER POLICY planner_agent_limitations_select ON public.planner_agent_limitations
  USING (public.is_org_member(org_id, 'worker') OR public.is_platform_admin());

ALTER POLICY planner_agent_limitations_update ON public.planner_agent_limitations
  USING (public.is_org_member(org_id, 'manager') OR public.is_platform_admin())
  WITH CHECK (public.is_org_member(org_id, 'manager') OR public.is_platform_admin());
