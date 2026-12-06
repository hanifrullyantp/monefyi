-- Fase A11 Hardening Pasca-Audit Independen:
-- Mengatasi temuan C-1, C-2, H-1, H-2, H-3, H-4, M-1, M-2 secara strictly additive (0 DROP/DELETE/TRUNCATE/REVOKE).

CREATE OR REPLACE FUNCTION public.planner_canonical_intent(p_val text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT regexp_replace(
    lower(coalesce(p_val, '')),
    '[' || chr(9) || chr(10) || chr(13) || chr(32) || chr(160) || chr(8203) || '-' || chr(8205) || chr(65279) || ']+',
    '',
    'g'
  );
$$;

GRANT EXECUTE ON FUNCTION public.planner_canonical_intent(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.planner_is_locked_autonomy_intent(p_intent text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT public.planner_canonical_intent(p_intent) = ANY (ARRAY[
    'dividen',
    'bagi_dividen',
    'dividend',
    'dividend_project_cash',
    'dividend_business_cash',
    'dividend_project_offset',
    'transfer_rekening_baru',
    'transfer_pihak_baru',
    'payroll_final',
    'refund',
    'kirim_harga_klien',
    'kirim_penawaran_klien',
    'ubah_data_master',
    'ubah_harga',
    'ubah_kebijakan',
    'hapus_data',
    'ubah_peran_anggota',
    'ubah_akses_anggota',
    'tutup_proyek',
    'project_close',
    'tutup_periode',
    'period_close',
    'write_off',
    'pinjaman_antar_proyek',
    'interproject_loan',
    'pinjam_internal',
    'internal_loan',
    'prepare_internal_loan',
    'commit_internal_loan'
  ]);
$$;

GRANT EXECUTE ON FUNCTION public.planner_is_locked_autonomy_intent(text) TO authenticated;

-- C-2 & M-2: Pastikan key intent/category kanonik tanpa whitespace non-spasi / huruf kapital di tabel
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_planner_autonomy_policies_canonical_keys'
  ) THEN
    ALTER TABLE public.planner_autonomy_policies
      ADD CONSTRAINT chk_planner_autonomy_policies_canonical_keys
      CHECK (
        intent = lower(btrim(intent))
        AND category = lower(btrim(category))
        AND intent = public.planner_canonical_intent(intent)
        AND category = public.planner_canonical_intent(category)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_planner_autonomy_promotion_logs_canonical_keys'
  ) THEN
    ALTER TABLE public.planner_autonomy_promotion_logs
      ADD CONSTRAINT chk_planner_autonomy_promotion_logs_canonical_keys
      CHECK (
        intent = lower(btrim(intent))
        AND category = lower(btrim(category))
        AND intent = public.planner_canonical_intent(intent)
        AND category = public.planner_canonical_intent(category)
      );
  END IF;
END;
$$;

-- M-2: Batasi semua policy baru A11 ke TO authenticated tanpa DROP POLICY
ALTER POLICY planner_autonomy_promotion_logs_select
  ON public.planner_autonomy_promotion_logs
  TO authenticated
  USING (public.is_org_member(org_id, 'worker'));

ALTER POLICY planner_autonomy_promotion_logs_insert
  ON public.planner_autonomy_promotion_logs
  TO authenticated
  WITH CHECK (public.is_org_member(org_id, 'manager'));

-- H-2 & M-2: Perketat policy INSERT log promosi/demote + cegah spoofing owner_approved_by
ALTER POLICY planner_autonomy_promotion_logs_insert_restrictive
  ON public.planner_autonomy_promotion_logs
  TO authenticated
  WITH CHECK (
    (owner_approved_by IS NULL OR (owner_approved_by = auth.uid() AND public.is_org_member(org_id, 'owner')))
    AND (transition_kind <> 'demote' OR next_level IN ('L0', 'L1'))
    AND (
      transition_kind <> 'promote'
      OR (
        owner_approved_by = auth.uid()
        AND public.is_org_member(org_id, 'owner')
        AND next_level = 'L2'
        AND NOT public.planner_is_locked_autonomy_intent(intent)
        AND amount_band <> 'large'
        AND sample_count >= 30
        AND (agreement_rate * 100) >= 98
        AND critical_errors = 0
        AND incidents_14d = 0
      )
    )
  );

ALTER POLICY planner_autonomy_policies_manager_demote_insert
  ON public.planner_autonomy_policies
  TO authenticated
  WITH CHECK (
    public.is_org_member(org_id, 'manager')
    AND current_level IN ('L0', 'L1')
  );

ALTER POLICY planner_autonomy_policies_manager_demote_update
  ON public.planner_autonomy_policies
  TO authenticated
  USING (public.is_org_member(org_id, 'manager'))
  WITH CHECK (
    public.is_org_member(org_id, 'manager')
    AND current_level IN ('L0', 'L1')
  );

-- H-2: Kunci log promosi append-only terhadap UPDATE dan DELETE
CREATE OR REPLACE FUNCTION public.planner_reject_autonomy_promotion_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'log_transisi_otonomi_bersifat_append_only'
    USING ERRCODE = '42501';
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_a11_reject_promotion_log_mutation'
      AND tgrelid = 'public.planner_autonomy_promotion_logs'::regclass
  ) THEN
    CREATE TRIGGER trg_a11_reject_promotion_log_mutation
      BEFORE UPDATE OR DELETE ON public.planner_autonomy_promotion_logs
      FOR EACH ROW
      EXECUTE FUNCTION public.planner_reject_autonomy_promotion_log_mutation();
  END IF;
END;
$$;

-- H-1 & H-3: Tutup celah manager INSERT plafon beracun, perpindahan org_id, & kenaikan L0 -> L1
CREATE OR REPLACE FUNCTION public.planner_guard_non_owner_autonomy_demote()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_org_member(NEW.org_id, 'owner') THEN
    RETURN NEW;
  END IF;

  IF NEW.current_level NOT IN ('L0', 'L1') THEN
    RAISE EXCEPTION 'hanya_pemilik_boleh_atur_level_L2'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.daily_cap_rupiah IS DISTINCT FROM 10000000
       OR NEW.monthly_token_budget IS DISTINCT FROM 500000
    THEN
      RAISE EXCEPTION 'hanya_pemilik_boleh_atur_plafon_awal'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.org_id IS DISTINCT FROM OLD.org_id THEN
      RAISE EXCEPTION 'tidak_boleh_pindah_org_id_kebijakan'
        USING ERRCODE = '42501';
    END IF;
    IF OLD.current_level = 'L0' AND NEW.current_level <> 'L0' THEN
      RAISE EXCEPTION 'hanya_pemilik_boleh_naikkan_dari_L0'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.daily_cap_rupiah IS DISTINCT FROM OLD.daily_cap_rupiah
       OR NEW.monthly_token_budget IS DISTINCT FROM OLD.monthly_token_budget
       OR NEW.intent IS DISTINCT FROM OLD.intent
       OR NEW.category IS DISTINCT FROM OLD.category
       OR NEW.amount_band IS DISTINCT FROM OLD.amount_band
       OR (OLD.kill_switch_enabled = true AND NEW.kill_switch_enabled = false)
    THEN
      RAISE EXCEPTION 'hanya_pemilik_boleh_ubah_plafon_atau_buka_kill_switch'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- H-4 & M-1: Perketat trigger tabel L2 memakai rasio eksak & tanpa pengecualian rejected incident
CREATE OR REPLACE FUNCTION public.planner_guard_autonomy_policy_l2()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_intent text := public.planner_canonical_intent(NEW.intent);
  v_category text := public.planner_canonical_intent(NEW.category);
  v_band text := lower(btrim(coalesce(NEW.amount_band, '')));
  v_samples integer := 0;
  v_agreed integer := 0;
  v_critical integer := 0;
  v_incidents integer := 0;
  v_rate numeric(6, 4) := 0;
BEGIN
  IF NEW.current_level <> 'L2' THEN
    RETURN NEW;
  END IF;

  IF public.planner_is_locked_autonomy_intent(v_intent) THEN
    RAISE EXCEPTION 'aksi_dilarang_selalu_draft_L1: intent % tidak pernah boleh naik ke L2', v_intent
      USING ERRCODE = '23514';
  END IF;

  IF v_band = 'large' THEN
    RAISE EXCEPTION 'nominal_large_tidak_boleh_L2: pita nominal large wajib tetap <= L1'
      USING ERRCODE = '23514';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_org_member(NEW.org_id, 'owner') THEN
    RAISE EXCEPTION 'hanya_pemilik_boleh_naikkan_L2'
      USING ERRCODE = '42501';
  END IF;

  SELECT
    COUNT(*)::int,
    COUNT(*) FILTER (WHERE agreed AND NOT is_critical_error)::int,
    COUNT(*) FILTER (WHERE is_critical_error)::int
  INTO v_samples, v_agreed, v_critical
  FROM public.planner_shadow_evaluations
  WHERE org_id = NEW.org_id
    AND public.planner_canonical_intent(intent) = v_intent
    AND public.planner_canonical_intent(category) = v_category
    AND amount_band = v_band;

  IF v_samples < 30 THEN
    RAISE EXCEPTION 'sampel_shadow_kurang_dari_30 (tercatat %)', v_samples
      USING ERRCODE = '23514';
  END IF;

  IF v_critical > 0 THEN
    RAISE EXCEPTION 'ada_kesalahan_kritis_shadow (% kasus)', v_critical
      USING ERRCODE = '23514';
  END IF;

  v_rate := trunc((v_agreed::numeric / v_samples::numeric), 4);
  IF (v_agreed * 100) < (v_samples * 98) THEN
    RAISE EXCEPTION 'kesepakatan_shadow_kurang_dari_98_persen (rasio %)', v_rate
      USING ERRCODE = '23514';
  END IF;

  SELECT COUNT(*)::int
  INTO v_incidents
  FROM public.planner_incident_postmortems
  WHERE org_id = NEW.org_id
    AND created_at >= now() - interval '14 days';

  IF v_incidents > 0 THEN
    RAISE EXCEPTION 'ada_insiden_14_hari_terakhir (% insiden)', v_incidents
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

-- Perbarui RPC dengan auth.uid() guard, canonical normalize, trunc exact 98%, tanpa status<>rejected, dan non-owner L0/owner_approved_by fix
CREATE OR REPLACE FUNCTION public.planner_agent_evaluate_autonomy_transition(
  p_org_id uuid,
  p_intent text,
  p_category text,
  p_amount_band text,
  p_target_level text,
  p_evidence_refs jsonb,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_intent text := public.planner_canonical_intent(p_intent);
  v_category text := public.planner_canonical_intent(p_category);
  v_band text := lower(btrim(coalesce(p_amount_band, '')));
  v_target text := upper(btrim(coalesce(p_target_level, '')));
  v_prev_level text := 'L1';
  v_samples integer := 0;
  v_agreed integer := 0;
  v_critical integer := 0;
  v_incidents integer := 0;
  v_rate numeric(6, 4) := 0;
  v_is_owner boolean := false;
  v_block_reason text := NULL;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'di_luar_wewenang: sesi tidak sah' USING ERRCODE = '42501';
  END IF;
  IF v_intent = '' OR v_category = '' THEN
    RAISE EXCEPTION 'intent dan category wajib diisi' USING ERRCODE = '22023';
  END IF;
  IF v_band NOT IN ('small', 'medium', 'large') THEN
    RAISE EXCEPTION 'amount_band harus small, medium, atau large' USING ERRCODE = '22023';
  END IF;
  IF v_target NOT IN ('L0', 'L1', 'L2') THEN
    RAISE EXCEPTION 'target_level harus L0, L1, atau L2' USING ERRCODE = '22023';
  END IF;
  IF NOT public.planner_valid_evidence_refs(p_evidence_refs) THEN
    RAISE EXCEPTION 'evidence_refs wajib berupa array JSON string non-kosong' USING ERRCODE = '23514';
  END IF;
  IF NOT public.is_org_member(p_org_id, 'manager') THEN
    RAISE EXCEPTION 'di_luar_wewenang: hanya manager atau owner' USING ERRCODE = '42501';
  END IF;

  v_is_owner := public.is_org_member(p_org_id, 'owner');

  SELECT coalesce(
    (
      SELECT current_level
      FROM public.planner_autonomy_policies
      WHERE org_id = p_org_id
        AND public.planner_canonical_intent(intent) = v_intent
        AND public.planner_canonical_intent(category) = v_category
        AND amount_band = v_band
      LIMIT 1
    ),
    'L1'
  ) INTO v_prev_level;

  SELECT
    COUNT(*)::int,
    COUNT(*) FILTER (WHERE agreed AND NOT is_critical_error)::int,
    COUNT(*) FILTER (WHERE is_critical_error)::int
  INTO v_samples, v_agreed, v_critical
  FROM public.planner_shadow_evaluations
  WHERE org_id = p_org_id
    AND public.planner_canonical_intent(intent) = v_intent
    AND public.planner_canonical_intent(category) = v_category
    AND amount_band = v_band;

  v_rate := CASE
    WHEN v_samples = 0 THEN 0::numeric(6, 4)
    ELSE trunc((v_agreed::numeric / v_samples::numeric), 4)
  END;

  SELECT COUNT(*)::int
  INTO v_incidents
  FROM public.planner_incident_postmortems
  WHERE org_id = p_org_id
    AND created_at >= now() - interval '14 days';

  IF v_target IN ('L0', 'L1') THEN
    IF v_prev_level = 'L0' AND v_target <> 'L0' AND NOT v_is_owner THEN
      RAISE EXCEPTION 'hanya_pemilik_boleh_naikkan_dari_L0' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.planner_autonomy_policies (
      org_id, intent, category, amount_band, current_level, updated_at
    ) VALUES (
      p_org_id, v_intent, v_category, v_band, v_target, now()
    )
    ON CONFLICT (org_id, intent, category, amount_band)
    DO UPDATE SET
      current_level = EXCLUDED.current_level,
      updated_at = now();

    INSERT INTO public.planner_autonomy_promotion_logs (
      org_id, intent, category, amount_band, previous_level, next_level,
      transition_kind, sample_count, agreement_rate, critical_errors, incidents_14d,
      owner_approved_by, reason, evidence_refs
    ) VALUES (
      p_org_id, v_intent, v_category, v_band, v_prev_level, v_target,
      'demote', v_samples, v_rate, v_critical, v_incidents,
      CASE WHEN v_is_owner THEN auth.uid() ELSE NULL END,
      coalesce(nullif(btrim(p_reason), ''), 'manual_or_incident_demote'),
      p_evidence_refs
    );

    RETURN jsonb_build_object(
      'ok', true,
      'blocked', false,
      'transition_kind', 'demote',
      'previous_level', v_prev_level,
      'current_level', v_target,
      'sample_count', v_samples,
      'agreement_rate', v_rate,
      'critical_errors', v_critical,
      'incidents_14d', v_incidents
    );
  END IF;

  IF NOT v_is_owner THEN
    v_block_reason := 'hanya_pemilik_boleh_naikkan_L2';
  ELSIF public.planner_is_locked_autonomy_intent(v_intent) THEN
    v_block_reason := 'aksi_dilarang_selalu_draft_L1';
  ELSIF v_band = 'large' THEN
    v_block_reason := 'nominal_large_tidak_boleh_L2';
  ELSIF v_samples < 30 THEN
    v_block_reason := 'sampel_shadow_kurang_dari_30';
  ELSIF v_critical > 0 THEN
    v_block_reason := 'ada_kesalahan_kritis_shadow';
  ELSIF v_incidents > 0 THEN
    v_block_reason := 'ada_insiden_14_hari_terakhir';
  ELSIF (v_agreed * 100) < (v_samples * 98) THEN
    v_block_reason := 'kesepakatan_shadow_kurang_dari_98_persen';
  END IF;

  IF v_block_reason IS NOT NULL THEN
    INSERT INTO public.planner_autonomy_promotion_logs (
      org_id, intent, category, amount_band, previous_level, next_level,
      transition_kind, sample_count, agreement_rate, critical_errors, incidents_14d,
      owner_approved_by, reason, evidence_refs
    ) VALUES (
      p_org_id, v_intent, v_category, v_band, v_prev_level, v_prev_level,
      'blocked', v_samples, v_rate, v_critical, v_incidents,
      NULL, v_block_reason, p_evidence_refs
    );

    RETURN jsonb_build_object(
      'ok', false,
      'blocked', true,
      'reason', v_block_reason,
      'previous_level', v_prev_level,
      'current_level', v_prev_level,
      'sample_count', v_samples,
      'agreement_rate', v_rate,
      'critical_errors', v_critical,
      'incidents_14d', v_incidents
    );
  END IF;

  INSERT INTO public.planner_autonomy_policies (
    org_id, intent, category, amount_band, current_level, updated_at
  ) VALUES (
    p_org_id, v_intent, v_category, v_band, 'L2', now()
  )
  ON CONFLICT (org_id, intent, category, amount_band)
  DO UPDATE SET
    current_level = 'L2',
    updated_at = now();

  INSERT INTO public.planner_autonomy_promotion_logs (
    org_id, intent, category, amount_band, previous_level, next_level,
    transition_kind, sample_count, agreement_rate, critical_errors, incidents_14d,
    owner_approved_by, reason, evidence_refs
  ) VALUES (
    p_org_id, v_intent, v_category, v_band, v_prev_level, 'L2',
    'promote', v_samples, v_rate, v_critical, v_incidents,
    auth.uid(), coalesce(nullif(btrim(p_reason), ''), 'promoted_to_l2_by_shadow_evidence'), p_evidence_refs
  );

  RETURN jsonb_build_object(
    'ok', true,
    'blocked', false,
    'transition_kind', 'promote',
    'previous_level', v_prev_level,
    'current_level', 'L2',
    'sample_count', v_samples,
    'agreement_rate', v_rate,
    'critical_errors', v_critical,
    'incidents_14d', v_incidents
  );
END;
$$;

-- H-4: Auto-demote otomatis di DB ketika insiden postmortem atau kesalahan kritis shadow baru tercatat
CREATE OR REPLACE FUNCTION public.planner_auto_demote_on_incident()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row RECORD;
BEGIN
  FOR v_row IN
    UPDATE public.planner_autonomy_policies
    SET current_level = 'L1', updated_at = now()
    WHERE org_id = NEW.org_id
      AND current_level = 'L2'
    RETURNING intent, category, amount_band
  LOOP
    INSERT INTO public.planner_autonomy_promotion_logs (
      org_id, intent, category, amount_band, previous_level, next_level,
      transition_kind, sample_count, agreement_rate, critical_errors, incidents_14d,
      owner_approved_by, reason, evidence_refs
    ) VALUES (
      NEW.org_id,
      public.planner_canonical_intent(v_row.intent),
      public.planner_canonical_intent(v_row.category),
      v_row.amount_band,
      'L2',
      'L1',
      'demote',
      0,
      0,
      0,
      1,
      NULL,
      'auto_demote_new_incident_postmortem',
      jsonb_build_array('planner_incident_postmortems:' || NEW.id::text)
    );
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.planner_auto_demote_on_critical_shadow()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_intent text := public.planner_canonical_intent(NEW.intent);
  v_category text := public.planner_canonical_intent(NEW.category);
  v_row RECORD;
BEGIN
  FOR v_row IN
    UPDATE public.planner_autonomy_policies
    SET current_level = 'L1', updated_at = now()
    WHERE org_id = NEW.org_id
      AND public.planner_canonical_intent(intent) = v_intent
      AND public.planner_canonical_intent(category) = v_category
      AND amount_band = NEW.amount_band
      AND current_level = 'L2'
    RETURNING intent, category, amount_band
  LOOP
    INSERT INTO public.planner_autonomy_promotion_logs (
      org_id, intent, category, amount_band, previous_level, next_level,
      transition_kind, sample_count, agreement_rate, critical_errors, incidents_14d,
      owner_approved_by, reason, evidence_refs
    ) VALUES (
      NEW.org_id,
      v_intent,
      v_category,
      NEW.amount_band,
      'L2',
      'L1',
      'demote',
      1,
      0,
      1,
      0,
      NULL,
      'auto_demote_critical_shadow_error',
      jsonb_build_array('planner_shadow_evaluations:' || NEW.id::text)
    );
  END LOOP;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_a11_auto_demote_on_incident'
      AND tgrelid = 'public.planner_incident_postmortems'::regclass
  ) THEN
    CREATE TRIGGER trg_a11_auto_demote_on_incident
      AFTER INSERT ON public.planner_incident_postmortems
      FOR EACH ROW
      EXECUTE FUNCTION public.planner_auto_demote_on_incident();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_a11_auto_demote_on_critical_shadow'
      AND tgrelid = 'public.planner_shadow_evaluations'::regclass
  ) THEN
    CREATE TRIGGER trg_a11_auto_demote_on_critical_shadow
      AFTER INSERT ON public.planner_shadow_evaluations
      FOR EACH ROW
      WHEN (NEW.is_critical_error = true)
      EXECUTE FUNCTION public.planner_auto_demote_on_critical_shadow();
  END IF;
END;
$$;
