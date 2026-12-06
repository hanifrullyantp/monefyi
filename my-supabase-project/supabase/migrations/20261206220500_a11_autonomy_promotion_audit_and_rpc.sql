-- Fase A11 (08h Keselamatan & Tangga Otonomi):
-- 1. Tabel log transisi otonomi append-only ber-RLS `planner_autonomy_promotion_logs`.
-- 2. Trigger pelindung `trg_a11_guard_autonomy_policy_l2` di `planner_autonomy_policies` untuk mencegah bypass L2 langsung ke tabel.
-- 3. RPC `planner_agent_evaluate_autonomy_transition` (SECURITY INVOKER) untuk promosi/penurunan berbasis bukti mode bayangan >=30 sampel & >=98% sepakat, 0 kesalahan kritis, 0 insiden 14 hari, bukan daftar larangan Aturan Besi #4, bukan pita `large`, & persetujuan eksplisit pemilik.
-- Strictly additive: ZERO DROP / DELETE / TRUNCATE / REVOKE.

CREATE TABLE IF NOT EXISTS public.planner_autonomy_promotion_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  intent text NOT NULL CHECK (btrim(intent) <> ''),
  category text NOT NULL CHECK (btrim(category) <> ''),
  amount_band text NOT NULL CHECK (amount_band IN ('small', 'medium', 'large')),
  previous_level text NOT NULL CHECK (previous_level IN ('L0', 'L1', 'L2')),
  next_level text NOT NULL CHECK (next_level IN ('L0', 'L1', 'L2')),
  transition_kind text NOT NULL CHECK (transition_kind IN ('promote', 'demote', 'blocked')),
  sample_count integer NOT NULL CHECK (sample_count >= 0),
  agreement_rate numeric(6, 4) NOT NULL CHECK (agreement_rate >= 0 AND agreement_rate <= 1),
  critical_errors integer NOT NULL CHECK (critical_errors >= 0),
  incidents_14d integer NOT NULL CHECK (incidents_14d >= 0),
  owner_approved_by uuid REFERENCES auth.users(id),
  reason text NOT NULL,
  evidence_refs jsonb NOT NULL CHECK (public.planner_valid_evidence_refs(evidence_refs)),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planner_autonomy_promotion_logs_org_slice
  ON public.planner_autonomy_promotion_logs (org_id, intent, category, amount_band, created_at DESC);

ALTER TABLE public.planner_autonomy_promotion_logs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.planner_autonomy_promotion_logs TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_autonomy_promotion_logs'
      AND policyname = 'planner_autonomy_promotion_logs_select'
  ) THEN
    CREATE POLICY planner_autonomy_promotion_logs_select
      ON public.planner_autonomy_promotion_logs
      FOR SELECT
      USING (public.is_org_member(org_id, 'worker'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_autonomy_promotion_logs'
      AND policyname = 'planner_autonomy_promotion_logs_insert'
  ) THEN
    CREATE POLICY planner_autonomy_promotion_logs_insert
      ON public.planner_autonomy_promotion_logs
      FOR INSERT
      WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_autonomy_promotion_logs'
      AND policyname = 'planner_autonomy_promotion_logs_insert_restrictive'
  ) THEN
    CREATE POLICY planner_autonomy_promotion_logs_insert_restrictive
      ON public.planner_autonomy_promotion_logs
      AS RESTRICTIVE
      FOR INSERT
      WITH CHECK (
        (owner_approved_by IS NULL OR owner_approved_by = auth.uid())
        AND (
          transition_kind <> 'promote'
          OR (
            owner_approved_by = auth.uid()
            AND public.is_org_member(org_id, 'owner')
            AND next_level = 'L2'
            AND amount_band <> 'large'
            AND sample_count >= 30
            AND agreement_rate >= 0.98
            AND critical_errors = 0
            AND incidents_14d = 0
          )
        )
      );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.planner_is_locked_autonomy_intent(p_intent text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT lower(btrim(coalesce(p_intent, ''))) = ANY (ARRAY[
    'dividen',
    'bagi_dividen',
    'dividend',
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
    'interproject_loan'
  ]);
$$;

GRANT EXECUTE ON FUNCTION public.planner_is_locked_autonomy_intent(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.planner_guard_autonomy_policy_l2()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_intent text := lower(btrim(coalesce(NEW.intent, '')));
  v_category text := lower(btrim(coalesce(NEW.category, '')));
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
    AND lower(btrim(intent)) = v_intent
    AND lower(btrim(category)) = v_category
    AND amount_band = v_band;

  IF v_samples < 30 THEN
    RAISE EXCEPTION 'sampel_shadow_kurang_dari_30 (tercatat %)', v_samples
      USING ERRCODE = '23514';
  END IF;

  IF v_critical > 0 THEN
    RAISE EXCEPTION 'ada_kesalahan_kritis_shadow (% kasus)', v_critical
      USING ERRCODE = '23514';
  END IF;

  v_rate := round((v_agreed::numeric / v_samples::numeric), 4);
  IF v_rate < 0.98 THEN
    RAISE EXCEPTION 'kesepakatan_shadow_kurang_dari_98_persen (rasio %)', v_rate
      USING ERRCODE = '23514';
  END IF;

  SELECT COUNT(*)::int
  INTO v_incidents
  FROM public.planner_incident_postmortems
  WHERE org_id = NEW.org_id
    AND created_at >= now() - interval '14 days'
    AND status <> 'rejected';

  IF v_incidents > 0 THEN
    RAISE EXCEPTION 'ada_insiden_14_hari_terakhir (% insiden)', v_incidents
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_a11_guard_autonomy_policy_l2'
      AND tgrelid = 'public.planner_autonomy_policies'::regclass
  ) THEN
    CREATE TRIGGER trg_a11_guard_autonomy_policy_l2
      BEFORE INSERT OR UPDATE ON public.planner_autonomy_policies
      FOR EACH ROW
      EXECUTE FUNCTION public.planner_guard_autonomy_policy_l2();
  END IF;
END;
$$;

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
  v_intent text := lower(btrim(coalesce(p_intent, '')));
  v_category text := lower(btrim(coalesce(p_category, '')));
  v_band text := lower(btrim(coalesce(p_amount_band, '')));
  v_target text := upper(btrim(coalesce(p_target_level, '')));
  v_prev_level text := 'L1';
  v_samples integer := 0;
  v_agreed integer := 0;
  v_critical integer := 0;
  v_incidents integer := 0;
  v_rate numeric(6, 4) := 0;
  v_block_reason text := NULL;
BEGIN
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

  SELECT coalesce(
    (
      SELECT current_level
      FROM public.planner_autonomy_policies
      WHERE org_id = p_org_id
        AND lower(btrim(intent)) = v_intent
        AND lower(btrim(category)) = v_category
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
    AND lower(btrim(intent)) = v_intent
    AND lower(btrim(category)) = v_category
    AND amount_band = v_band;

  v_rate := CASE
    WHEN v_samples = 0 THEN 0::numeric(6, 4)
    ELSE round((v_agreed::numeric / v_samples::numeric), 4)
  END;

  SELECT COUNT(*)::int
  INTO v_incidents
  FROM public.planner_incident_postmortems
  WHERE org_id = p_org_id
    AND created_at >= now() - interval '14 days'
    AND status <> 'rejected';

  -- Penurunan ke L0 atau L1 langsung diizinkan oleh manager/owner tanpa syarat promosi
  IF v_target IN ('L0', 'L1') THEN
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
      auth.uid(), coalesce(nullif(btrim(p_reason), ''), 'manual_or_incident_demote'), p_evidence_refs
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

  -- Promosi ke L2: cek semua syarat ketat
  IF NOT public.is_org_member(p_org_id, 'owner') THEN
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
  ELSIF v_rate < 0.98 THEN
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

GRANT EXECUTE ON FUNCTION public.planner_agent_evaluate_autonomy_transition(
  uuid, text, text, text, text, jsonb, text
) TO authenticated;
