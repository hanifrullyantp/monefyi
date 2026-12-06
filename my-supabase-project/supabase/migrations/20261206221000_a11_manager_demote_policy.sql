-- Fase A11 Hardening: Izinkan manager melakukan emergency demote ke L0/L1 atau mengaktifkan kill switch,
-- sambil melarang non-owner mengubah plafon rupiah/token atau mematikan kill switch.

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

  IF TG_OP = 'UPDATE' THEN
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

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_a11_guard_non_owner_autonomy_demote'
      AND tgrelid = 'public.planner_autonomy_policies'::regclass
  ) THEN
    CREATE TRIGGER trg_a11_guard_non_owner_autonomy_demote
      BEFORE INSERT OR UPDATE ON public.planner_autonomy_policies
      FOR EACH ROW
      EXECUTE FUNCTION public.planner_guard_non_owner_autonomy_demote();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_autonomy_policies'
      AND policyname = 'planner_autonomy_policies_manager_demote_insert'
  ) THEN
    CREATE POLICY planner_autonomy_policies_manager_demote_insert
      ON public.planner_autonomy_policies
      FOR INSERT
      WITH CHECK (
        public.is_org_member(org_id, 'manager')
        AND current_level IN ('L0', 'L1')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_autonomy_policies'
      AND policyname = 'planner_autonomy_policies_manager_demote_update'
  ) THEN
    CREATE POLICY planner_autonomy_policies_manager_demote_update
      ON public.planner_autonomy_policies
      FOR UPDATE
      USING (public.is_org_member(org_id, 'manager'))
      WITH CHECK (
        public.is_org_member(org_id, 'manager')
        AND current_level IN ('L0', 'L1')
      );
  END IF;
END;
$$;
