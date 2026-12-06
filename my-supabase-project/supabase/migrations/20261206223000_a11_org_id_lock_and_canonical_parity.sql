-- Fase A11 Hardening Tambahan (Penutupan Temuan Audit Independen HIGH/MEDIUM/LOW):
-- 1. [HIGH] Kunci mutlak org_id immutability pada planner_guard_non_owner_autonomy_demote sebelum pengecekan owner,
--    dan pada UPDATE periksa keanggotaan owner pada OLD.org_id.
-- 2. [MEDIUM] Samakan 100% kanonikal whitespace Unicode planner_canonical_intent dengan JS canonicalizeActionKey (/\s\u00A0\u200B-\u200D\uFEFF/).
-- 3. [LOW] Trigger trg_a11_guard_promotion_log_insert memverifikasi ulang bukti shadow & insiden pada INSERT transition_kind='promote'.
-- Strictly additive: ZERO DROP / DELETE / TRUNCATE / REVOKE.

CREATE OR REPLACE FUNCTION public.planner_canonical_intent(p_val text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT regexp_replace(
    lower(coalesce(p_val, '')),
    '[[:space:]' || chr(160) || chr(5760) || chr(8192) || '-' || chr(8205) || chr(8232) || chr(8233) || chr(8239) || chr(8287) || chr(12288) || chr(65279) || ']+',
    '',
    'g'
  );
$$;

CREATE OR REPLACE FUNCTION public.planner_guard_non_owner_autonomy_demote()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.org_id IS DISTINCT FROM OLD.org_id THEN
    RAISE EXCEPTION 'tidak_boleh_pindah_org_id_kebijakan'
      USING ERRCODE = '42501';
  END IF;

  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF public.is_org_member(OLD.org_id, 'owner') THEN
      RETURN NEW;
    END IF;
  ELSIF public.is_org_member(NEW.org_id, 'owner') THEN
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

CREATE OR REPLACE FUNCTION public.planner_guard_autonomy_promotion_log_insert()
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
  IF NEW.transition_kind <> 'promote' THEN
    RETURN NEW;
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

  v_rate := CASE
    WHEN v_samples = 0 THEN 0::numeric(6, 4)
    ELSE trunc((v_agreed::numeric / v_samples::numeric), 4)
  END;

  SELECT COUNT(*)::int
  INTO v_incidents
  FROM public.planner_incident_postmortems
  WHERE org_id = NEW.org_id
    AND created_at >= now() - interval '14 days';

  IF v_samples < 30
     OR v_critical > 0
     OR (v_agreed * 100) < (v_samples * 98)
     OR v_incidents > 0
     OR NEW.sample_count IS DISTINCT FROM v_samples
     OR NEW.critical_errors IS DISTINCT FROM v_critical
     OR NEW.incidents_14d IS DISTINCT FROM v_incidents
     OR NEW.agreement_rate IS DISTINCT FROM v_rate
  THEN
    RAISE EXCEPTION 'log_promosi_tidak_cocok_bukti_shadow'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_a11_guard_promotion_log_insert'
      AND tgrelid = 'public.planner_autonomy_promotion_logs'::regclass
  ) THEN
    CREATE TRIGGER trg_a11_guard_promotion_log_insert
      BEFORE INSERT ON public.planner_autonomy_promotion_logs
      FOR EACH ROW
      EXECUTE FUNCTION public.planner_guard_autonomy_promotion_log_insert();
  END IF;
END;
$$;
