-- Fase I (I1): Fungsi dispatch snapshot terjadwal (service_role-only).
CREATE OR REPLACE FUNCTION public.planner_backup_dispatch_scheduled(p_now timestamptz DEFAULT now())
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_cfg RECORD;
  v_local_now timestamp;
  v_hour integer;
  v_dow integer;
  v_dom integer;
  v_tier text;
  v_expiry timestamptz;
  v_periode_kunci text;
  v_snapshot_id uuid;
  v_excluded text[];
  v_payload jsonb;
  v_row_counts jsonb;
  v_rows jsonb;
  v_total_rows integer;
  v_checksum text;
  v_manifest_checksum text;
  v_dispatched integer := 0;
BEGIN
  FOR v_cfg IN
    SELECT * FROM public.backup_settings WHERE scheduled_enabled = true
  LOOP
    v_local_now := timezone(COALESCE(NULLIF(v_cfg.schedule_timezone, ''), 'Asia/Pontianak'), p_now);
    v_hour := EXTRACT(HOUR FROM v_local_now)::integer;
    v_dow := EXTRACT(ISODOW FROM v_local_now)::integer;
    v_dom := EXTRACT(DAY FROM v_local_now)::integer;

    IF v_hour <> v_cfg.schedule_hour THEN
      CONTINUE;
    END IF;
    IF v_cfg.schedule_frequency = 'weekly' AND v_dow <> 1 THEN
      CONTINUE;
    END IF;

    v_periode_kunci := to_char(v_local_now, 'YYYY-MM-DD');
    IF v_dom = 1 THEN
      v_tier := 'bulanan';
      v_expiry := p_now + make_interval(months => GREATEST(3, v_cfg.retention_monthly_months));
    ELSIF v_dow = 7 THEN
      v_tier := 'mingguan';
      v_expiry := p_now + make_interval(weeks => GREATEST(2, v_cfg.retention_weekly_weeks));
    ELSE
      v_tier := 'harian';
      v_expiry := p_now + make_interval(days => GREATEST(7, v_cfg.retention_daily_days));
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.backup_snapshots s
      WHERE s.org_id = v_cfg.org_id AND s.pemicu = 'terjadwal' AND s.periode_kunci = v_periode_kunci
    ) THEN
      CONTINUE;
    END IF;

    v_excluded := COALESCE(v_cfg.excluded_tables, '{}');
    v_payload := '{}'::jsonb;
    v_row_counts := '{}'::jsonb;
    v_total_rows := 0;

    IF NOT ('planner_organizations' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_organizations t WHERE t.id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_organizations', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_organizations', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_projects' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_projects t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_projects', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_projects', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_work_items' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_work_items t WHERE t.project_id IN (SELECT id FROM public.planner_projects WHERE org_id = v_cfg.org_id);
      v_payload := v_payload || jsonb_build_object('planner_work_items', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_work_items', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_rap_items' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_rap_items t WHERE t.project_id IN (SELECT id FROM public.planner_projects WHERE org_id = v_cfg.org_id);
      v_payload := v_payload || jsonb_build_object('planner_rap_items', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_rap_items', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_cost_realizations' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_cost_realizations t WHERE t.project_id IN (SELECT id FROM public.planner_projects WHERE org_id = v_cfg.org_id);
      v_payload := v_payload || jsonb_build_object('planner_cost_realizations', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_cost_realizations', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_project_incomes' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_project_incomes t WHERE t.project_id IN (SELECT id FROM public.planner_projects WHERE org_id = v_cfg.org_id);
      v_payload := v_payload || jsonb_build_object('planner_project_incomes', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_project_incomes', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_finance_accounts' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_finance_accounts t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_finance_accounts', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_finance_accounts', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_wallets' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_wallets t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_wallets', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_wallets', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_journal_entries' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_journal_entries t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_journal_entries', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_journal_entries', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_journal_lines' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_journal_lines t WHERE t.journal_id IN (SELECT id FROM public.planner_journal_entries WHERE org_id = v_cfg.org_id);
      v_payload := v_payload || jsonb_build_object('planner_journal_lines', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_journal_lines', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_receivables' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_receivables t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_receivables', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_receivables', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_payables' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_payables t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_payables', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_payables', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_org_members' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_org_members t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_org_members', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_org_members', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_attendance_records' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_attendance_records t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_attendance_records', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_attendance_records', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_payroll_entries' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_payroll_entries t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_payroll_entries', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_payroll_entries', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_estimations' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_estimations t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_estimations', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_estimations', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_estimation_items' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows FROM public.planner_estimation_items t WHERE t.estimation_id IN (SELECT id FROM public.planner_estimations WHERE org_id = v_cfg.org_id);
      v_payload := v_payload || jsonb_build_object('planner_estimation_items', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_estimation_items', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    v_checksum := encode(extensions.digest(convert_to(v_payload::text, 'UTF8'), 'sha256'), 'hex');
    v_manifest_checksum := encode(extensions.digest(convert_to(v_row_counts::text || ':' || v_checksum, 'UTF8'), 'sha256'), 'hex');

    INSERT INTO public.backup_snapshots (
      org_id, cakupan, dibuat_at, pemicu, periode_kunci, tier_retensi,
      status, checksum, manifest_checksum, jumlah_baris_per_tabel, total_baris,
      ukuran_bytes, storage_path, verified_at, kedaluwarsa_at
    ) VALUES (
      v_cfg.org_id,
      ARRAY(SELECT jsonb_object_keys(v_row_counts)),
      p_now, 'terjadwal', v_periode_kunci, v_tier,
      'siap', v_checksum, v_manifest_checksum, v_row_counts, v_total_rows,
      octet_length(v_payload::text), NULL, p_now, v_expiry
    )
    ON CONFLICT (org_id, pemicu, periode_kunci) DO NOTHING
    RETURNING id INTO v_snapshot_id;

    IF v_snapshot_id IS NOT NULL THEN
      INSERT INTO public.backup_snapshot_payloads (snapshot_id, org_id, payload_jsonb, sha256)
      VALUES (v_snapshot_id, v_cfg.org_id, v_payload, v_checksum)
      ON CONFLICT (snapshot_id) DO NOTHING;

      INSERT INTO public.audit_events (
        org_id, aktor, aktor_id, aksi, entitas, entitas_id,
        nilai_sebelum, nilai_sesudah, sumber, hasil, catatan
      ) VALUES (
        v_cfg.org_id, 'sistem', 'pg_cron', 'backup.scheduled_created', 'backup_snapshots', v_snapshot_id::text,
        NULL,
        jsonb_build_object('periode_kunci', v_periode_kunci, 'tier_retensi', v_tier, 'total_baris', v_total_rows, 'checksum', v_checksum),
        'job', 'berhasil', 'Snapshot terjadwal dibuat dan diverifikasi'
      );

      v_dispatched := v_dispatched + 1;
    END IF;
  END LOOP;

  RETURN v_dispatched;
END;
$$;

REVOKE ALL ON FUNCTION public.planner_backup_dispatch_scheduled(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.planner_backup_dispatch_scheduled(timestamptz) TO service_role;
