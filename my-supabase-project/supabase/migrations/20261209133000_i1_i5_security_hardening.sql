-- Fase I Hardening (Ronde 1 Audit Remediation):
-- 1) Extend secret redaction for generic sk-* tokens & non-JSONB audit_events columns.
-- 2) Enforce aktor_id match on authenticated audit_events inserts in BEFORE INSERT trigger.
-- 3) Lay-friendly automatic audit trigger notes.
-- 4) Apply planner_redact_audit_jsonb to all 17 tables in planner_backup_dispatch_scheduled.
-- 5) Service-role-only planner_verify_pg_snapshot_checksum(uuid) RPC for pg_cron snapshots.

CREATE OR REPLACE FUNCTION public.planner_redact_secret_text(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_text IS NULL THEN NULL
    ELSE regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(
                regexp_replace(
                  p_text,
                  'sk-or-v1-[A-Za-z0-9_-]{8,}', '[DIREDAKSI]', 'gi'
                ),
                '\msk-[A-Za-z0-9_-]{18,}', '[DIREDAKSI]', 'gi'
              ),
              'AIza[0-9A-Za-z_-]{16,}', '[DIREDAKSI]', 'g'
            ),
            '(ghp_|gho_|sb_secret_|sbp_)[A-Za-z0-9_-]{8,}', '[DIREDAKSI]', 'gi'
          ),
          'eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{10,}(\.[A-Za-z0-9_-]{6,})?', '[DIREDAKSI]', 'g'
        ),
        'Bearer\s+[A-Za-z0-9._-]{12,}', 'Bearer [DIREDAKSI]', 'gi'
      ),
      'xox[baprs]-[A-Za-z0-9-]{10,}', '[DIREDAKSI]', 'gi'
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.planner_audit_events_redact_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND COALESCE(current_setting('role', true), '') = 'authenticated'
     AND NEW.aktor = 'pengguna'
     AND NEW.aktor_id IS NOT NULL
     AND NEW.aktor_id <> auth.uid()::text
     AND NOT public.is_super_admin()
  THEN
    RAISE EXCEPTION 'aktor_id tidak cocok dengan pengguna aktif' USING ERRCODE = '42501';
  END IF;

  NEW.nilai_sebelum := public.planner_redact_audit_jsonb(NEW.nilai_sebelum);
  NEW.nilai_sesudah := public.planner_redact_audit_jsonb(NEW.nilai_sesudah);
  NEW.catatan := public.planner_redact_secret_text(NEW.catatan);
  NEW.aksi := public.planner_redact_secret_text(NEW.aksi);
  NEW.entitas_id := public.planner_redact_secret_text(NEW.entitas_id);
  NEW.sesi_id := public.planner_redact_secret_text(NEW.sesi_id);
  NEW.rencana_id := public.planner_redact_secret_text(NEW.rencana_id);
  NEW.aktor_id := public.planner_redact_secret_text(NEW.aktor_id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.planner_trg_audit_business_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row jsonb;
  v_old jsonb;
  v_new jsonb;
  v_org_id uuid;
  v_project_id uuid;
  v_journal_id uuid;
  v_estimation_id uuid;
  v_entitas_id text;
  v_aksi text;
  v_aktor text;
  v_aktor_id text;
  v_sumber text;
  v_sesi_id text;
  v_rencana_id text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_old := NULL;
    v_new := to_jsonb(NEW);
    v_row := v_new;
    v_aksi := TG_TABLE_NAME || '.created';
  ELSIF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    v_row := v_new;
    v_aksi := TG_TABLE_NAME || '.updated';
  ELSE
    v_old := to_jsonb(OLD);
    v_new := NULL;
    v_row := v_old;
    v_aksi := TG_TABLE_NAME || '.deleted';
  END IF;

  IF v_row ? 'org_id' AND NULLIF(v_row->>'org_id', '') IS NOT NULL THEN
    v_org_id := (v_row->>'org_id')::uuid;
  ELSIF TG_TABLE_NAME = 'planner_organizations' AND NULLIF(v_row->>'id', '') IS NOT NULL THEN
    v_org_id := (v_row->>'id')::uuid;
  ELSIF v_row ? 'project_id' AND NULLIF(v_row->>'project_id', '') IS NOT NULL THEN
    v_project_id := (v_row->>'project_id')::uuid;
    SELECT p.org_id INTO v_org_id FROM public.planner_projects p WHERE p.id = v_project_id;
  ELSIF v_row ? 'journal_id' AND NULLIF(v_row->>'journal_id', '') IS NOT NULL THEN
    v_journal_id := (v_row->>'journal_id')::uuid;
    SELECT j.org_id INTO v_org_id FROM public.planner_journal_entries j WHERE j.id = v_journal_id;
  ELSIF v_row ? 'estimation_id' AND NULLIF(v_row->>'estimation_id', '') IS NOT NULL THEN
    v_estimation_id := (v_row->>'estimation_id')::uuid;
    SELECT e.org_id INTO v_org_id FROM public.planner_estimations e WHERE e.id = v_estimation_id;
  END IF;

  IF v_org_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.planner_organizations o WHERE o.id = v_org_id) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  v_entitas_id := COALESCE(NULLIF(v_row->>'id', ''), NULLIF(v_row->>'org_id', ''));

  v_aktor := NULLIF(current_setting('app.audit_actor', true), '');
  IF v_aktor IS NULL OR v_aktor NOT IN ('pengguna', 'ai', 'sistem') THEN
    IF TG_TABLE_NAME LIKE 'planner_agent_%' THEN
      v_aktor := 'ai';
    ELSIF auth.uid() IS NOT NULL THEN
      v_aktor := 'pengguna';
    ELSE
      v_aktor := 'sistem';
    END IF;
  END IF;

  v_aktor_id := COALESCE(
    NULLIF(current_setting('app.audit_actor_id', true), ''),
    auth.uid()::text,
    v_row->>'updated_by',
    v_row->>'created_by',
    v_row->>'recorded_by',
    'sistem'
  );

  v_sumber := NULLIF(current_setting('app.audit_source', true), '');
  IF v_sumber IS NULL OR v_sumber NOT IN ('ui', 'chat', 'plan', 'job', 'db_trigger') THEN
    v_sumber := CASE
      WHEN TG_TABLE_NAME IN ('planner_agent_plans', 'planner_agent_plan_steps') THEN 'plan'
      WHEN TG_TABLE_NAME LIKE 'planner_agent_%' THEN 'chat'
      ELSE 'db_trigger'
    END;
  END IF;

  v_sesi_id := COALESCE(NULLIF(current_setting('app.audit_session_id', true), ''), v_row->>'session_id', v_row->>'run_id');
  v_rencana_id := COALESCE(NULLIF(current_setting('app.audit_plan_id', true), ''), v_row->>'plan_id');

  INSERT INTO public.audit_events (
    org_id, aktor, aktor_id, aksi, entitas, entitas_id,
    nilai_sebelum, nilai_sesudah, sumber, sesi_id, rencana_id, hasil, catatan
  ) VALUES (
    v_org_id, v_aktor, v_aktor_id, v_aksi, TG_TABLE_NAME, v_entitas_id,
    v_old, v_new, v_sumber, v_sesi_id, v_rencana_id, 'berhasil',
    CASE TG_OP
      WHEN 'INSERT' THEN 'Penambahan data baru tercatat otomatis'
      WHEN 'UPDATE' THEN 'Perubahan data tercatat otomatis'
      ELSE 'Penghapusan data tercatat otomatis'
    END
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.planner_trg_audit_business_change() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.planner_trg_audit_business_change() TO service_role;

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
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_organizations t WHERE t.id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_organizations', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_organizations', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_projects' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_projects t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_projects', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_projects', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_work_items' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_work_items t WHERE t.project_id IN (SELECT id FROM public.planner_projects WHERE org_id = v_cfg.org_id);
      v_payload := v_payload || jsonb_build_object('planner_work_items', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_work_items', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_rap_items' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_rap_items t WHERE t.project_id IN (SELECT id FROM public.planner_projects WHERE org_id = v_cfg.org_id);
      v_payload := v_payload || jsonb_build_object('planner_rap_items', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_rap_items', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_cost_realizations' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_cost_realizations t WHERE t.project_id IN (SELECT id FROM public.planner_projects WHERE org_id = v_cfg.org_id);
      v_payload := v_payload || jsonb_build_object('planner_cost_realizations', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_cost_realizations', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_project_incomes' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_project_incomes t WHERE t.project_id IN (SELECT id FROM public.planner_projects WHERE org_id = v_cfg.org_id);
      v_payload := v_payload || jsonb_build_object('planner_project_incomes', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_project_incomes', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_finance_accounts' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_finance_accounts t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_finance_accounts', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_finance_accounts', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_wallets' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_wallets t WHERE t.org_id = v_cfg.org_id;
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
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_journal_lines t WHERE t.journal_id IN (SELECT id FROM public.planner_journal_entries WHERE org_id = v_cfg.org_id);
      v_payload := v_payload || jsonb_build_object('planner_journal_lines', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_journal_lines', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_receivables' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_receivables t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_receivables', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_receivables', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_payables' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_payables t WHERE t.org_id = v_cfg.org_id;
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
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_attendance_records t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_attendance_records', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_attendance_records', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_payroll_entries' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_payroll_entries t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_payroll_entries', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_payroll_entries', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_estimations' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_estimations t WHERE t.org_id = v_cfg.org_id;
      v_payload := v_payload || jsonb_build_object('planner_estimations', v_rows);
      v_row_counts := v_row_counts || jsonb_build_object('planner_estimations', jsonb_array_length(v_rows));
      v_total_rows := v_total_rows + jsonb_array_length(v_rows);
    END IF;

    IF NOT ('planner_estimation_items' = ANY(v_excluded)) THEN
      SELECT COALESCE(jsonb_agg(public.planner_redact_audit_jsonb(to_jsonb(t))), '[]'::jsonb) INTO v_rows FROM public.planner_estimation_items t WHERE t.estimation_id IN (SELECT id FROM public.planner_estimations WHERE org_id = v_cfg.org_id);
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

CREATE OR REPLACE FUNCTION public.planner_verify_pg_snapshot_checksum(p_snapshot_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_snap RECORD;
  v_payload jsonb;
  v_calc_checksum text;
  v_calc_manifest text;
  v_tbl text;
  v_expected_cnt integer;
  v_actual_cnt integer;
BEGIN
  SELECT * INTO v_snap FROM public.backup_snapshots WHERE id = p_snapshot_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'Snapshot tidak ditemukan');
  END IF;

  SELECT payload_jsonb INTO v_payload FROM public.backup_snapshot_payloads WHERE snapshot_id = p_snapshot_id;
  IF v_payload IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'Muatan snapshot hilang');
  END IF;

  v_calc_checksum := encode(extensions.digest(convert_to(v_payload::text, 'UTF8'), 'sha256'), 'hex');
  IF v_calc_checksum <> v_snap.checksum THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'Checksum isi snapshot terjadwal tidak cocok');
  END IF;

  v_calc_manifest := encode(extensions.digest(convert_to(v_snap.jumlah_baris_per_tabel::text || ':' || v_calc_checksum, 'UTF8'), 'sha256'), 'hex');
  IF v_calc_manifest <> v_snap.manifest_checksum THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'Checksum manifest snapshot terjadwal tidak cocok');
  END IF;

  FOR v_tbl, v_expected_cnt IN
    SELECT key, (value)::integer FROM jsonb_each_text(COALESCE(v_snap.jumlah_baris_per_tabel, '{}'::jsonb))
  LOOP
    v_actual_cnt := CASE
      WHEN jsonb_typeof(v_payload -> v_tbl) = 'array' THEN jsonb_array_length(v_payload -> v_tbl)
      ELSE -1
    END;
    IF v_actual_cnt <> v_expected_cnt THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'Jumlah baris tabel tidak cocok pada snapshot terjadwal');
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'checksum', v_calc_checksum);
END;
$$;

REVOKE ALL ON FUNCTION public.planner_verify_pg_snapshot_checksum(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.planner_verify_pg_snapshot_checksum(uuid) TO service_role;
