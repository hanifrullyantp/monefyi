-- Fase B5: Dispatch morning brief terbatas pada organisasi opt-in yang tidak terkena kill_switch.

ALTER TABLE public.planner_agent_settings
  ADD COLUMN IF NOT EXISTS morning_brief_enabled boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.planner_agent_dispatch_morning(
  p_now timestamptz DEFAULT now()
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_rec record;
  v_date date;
  v_active_projects integer;
  v_missing_photos integer;
  v_overdue_ar integer;
  v_pending_inbox integer;
  v_ev jsonb;
  v_body text;
  v_rows integer := 0;
  v_dispatched integer := 0;
BEGIN
  FOR v_rec IN
    SELECT
      s.org_id,
      coalesce(o.timezone, 'Asia/Jakarta') AS tz,
      coalesce(o.name, 'Organisasi') AS org_name
    FROM public.planner_agent_settings s
    JOIN public.planner_organizations o ON o.id = s.org_id
    WHERE coalesce(s.kill_switch, false) = false
      AND s.morning_brief_enabled = true
  LOOP
    v_date := (p_now AT TIME ZONE v_rec.tz)::date;

    SELECT COUNT(*)::int
      INTO v_active_projects
      FROM public.planner_projects p
     WHERE p.org_id = v_rec.org_id
       AND p.deleted_at IS NULL
       AND p.status = 'active';

    SELECT COUNT(*)::int
      INTO v_missing_photos
      FROM public.planner_work_items wi
      JOIN public.planner_projects p ON p.id = wi.project_id
     WHERE p.org_id = v_rec.org_id
       AND p.deleted_at IS NULL
       AND coalesce(wi.progress_pct, 0) > 0
       AND (
         wi.attachments IS NULL
         OR wi.attachments = '[]'::jsonb
         OR jsonb_array_length(wi.attachments) = 0
       );

    SELECT COUNT(*)::int
      INTO v_overdue_ar
      FROM public.planner_receivables r
     WHERE r.org_id = v_rec.org_id
       AND r.status <> 'paid'
       AND r.due_date < v_date;

    SELECT COUNT(*)::int
      INTO v_pending_inbox
      FROM public.planner_agent_inbox i
     WHERE i.org_id = v_rec.org_id
       AND i.status = 'pending';

    SELECT coalesce(
      jsonb_agg('planner_projects:' || sub.id::text),
      '[]'::jsonb
    )
      INTO v_ev
      FROM (
        SELECT p.id
          FROM public.planner_projects p
         WHERE p.org_id = v_rec.org_id
           AND p.deleted_at IS NULL
         ORDER BY p.updated_at DESC NULLS LAST
         LIMIT 3
      ) sub;

    v_ev := v_ev || jsonb_build_array('planner_agent_settings:' || v_rec.org_id::text);

    v_body := format(
      'Brief Harian %s (%s): %s proyek aktif, %s item progres >0%% belum berfoto lampiran, %s piutang lewat jatuh tempo, %s antrean persetujuan pending.',
      v_rec.org_name,
      v_date::text,
      v_active_projects,
      v_missing_photos,
      v_overdue_ar,
      v_pending_inbox
    );

    INSERT INTO public.planner_agent_reports (
      org_id,
      report_date,
      report_kind,
      body,
      evidence_refs
    ) VALUES (
      v_rec.org_id,
      v_date,
      'daily_brief',
      v_body,
      v_ev
    )
    ON CONFLICT (org_id, report_date) DO UPDATE
      SET report_kind = 'daily_brief',
          body = EXCLUDED.body,
          evidence_refs = EXCLUDED.evidence_refs
      WHERE public.planner_agent_reports.report_kind = 'legacy_placeholder';

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_dispatched := v_dispatched + v_rows;
  END LOOP;

  RETURN v_dispatched;
END;
$function$;

REVOKE ALL ON FUNCTION public.planner_agent_dispatch_morning(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.planner_agent_dispatch_morning(timestamptz) TO service_role;
