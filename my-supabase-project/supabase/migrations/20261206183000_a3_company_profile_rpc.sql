-- Fase A3: RPC atomik berversi & ber-RLS untuk simpan profil perusahaan dan sinkronisasi kebijakan
-- Bersifat strictly additive.

CREATE OR REPLACE FUNCTION public.planner_company_profile_upsert(
  p_org_id uuid,
  p_document jsonb,
  p_expected_version integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_version integer := 0;
  v_next_version integer := 1;
  v_doc jsonb;
  v_pol jsonb;
  v_policy_key text;
  v_domain text;
  v_value bigint;
  v_min bigint;
  v_max bigint;
BEGIN
  IF COALESCE(auth.role(), '') = 'anon' THEN
    RAISE EXCEPTION 'akses_ditolak';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_org_member(p_org_id, 'owner') THEN
    RAISE EXCEPTION 'di_luar_wewenang';
  END IF;

  IF p_document IS NULL OR jsonb_typeof(p_document) <> 'object' THEN
    RAISE EXCEPTION 'dokumen_profil_tidak_valid';
  END IF;

  SELECT version
    INTO v_current_version
    FROM public.planner_company_profiles
   WHERE org_id = p_org_id
     FOR UPDATE;

  v_current_version := COALESCE(v_current_version, 0);

  IF p_expected_version IS NOT NULL AND p_expected_version <> v_current_version THEN
    RAISE EXCEPTION 'versi_profil_usang';
  END IF;

  v_next_version := v_current_version + 1;
  v_doc := jsonb_set(p_document, '{version}', to_jsonb(v_next_version), true);

  INSERT INTO public.planner_company_profile_versions (org_id, version, document)
  VALUES (p_org_id, v_next_version, v_doc);

  INSERT INTO public.planner_company_profiles (org_id, version, document, updated_at)
  VALUES (p_org_id, v_next_version, v_doc, now())
  ON CONFLICT (org_id) DO UPDATE
    SET version = EXCLUDED.version,
        document = EXCLUDED.document,
        updated_at = EXCLUDED.updated_at;

  IF jsonb_typeof(v_doc->'policies') = 'array' THEN
    FOR v_pol IN SELECT * FROM jsonb_array_elements(v_doc->'policies')
    LOOP
      v_policy_key := NULLIF(BTRIM(COALESCE(v_pol->>'key', '')), '');
      v_domain := COALESCE(NULLIF(BTRIM(v_pol->>'domain'), ''), 'umum');
      IF v_policy_key IS NULL THEN
        RAISE EXCEPTION 'parameter_tidak_dikenal';
      END IF;
      IF v_policy_key = ANY (ARRAY['jurnal_seimbang', 'isolasi_tenant', 'persetujuan_aksi_kritis', 'jejak_audit', 'jurnal_boleh_diubah']) THEN
        RAISE EXCEPTION 'keselamatan_platform';
      END IF;

      v_value := (v_pol->>'value')::bigint;
      v_min := COALESCE((v_pol->>'min')::bigint, 0);
      v_max := COALESCE((v_pol->>'max')::bigint, 100000000000);

      INSERT INTO public.planner_company_policies (org_id, policy_key, domain, value_integer, min_value, max_value)
      VALUES (p_org_id, v_policy_key, v_domain, v_value, v_min, v_max)
      ON CONFLICT (org_id, policy_key) DO UPDATE
        SET domain = EXCLUDED.domain,
            value_integer = EXCLUDED.value_integer,
            min_value = EXCLUDED.min_value,
            max_value = EXCLUDED.max_value;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'org_id', p_org_id,
    'version', v_next_version,
    'document', v_doc
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.planner_company_profile_upsert(uuid, jsonb, integer) TO authenticated, service_role;
