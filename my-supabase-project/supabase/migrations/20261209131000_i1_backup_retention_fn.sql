-- Fase I (I1): Fungsi retensi snapshot (service_role-only).
CREATE OR REPLACE FUNCTION public.planner_backup_run_retention(p_now timestamptz DEFAULT now())
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row RECORD;
  v_count integer := 0;
BEGIN
  FOR v_row IN
    SELECT id, org_id, tier_retensi, dibuat_at, kedaluwarsa_at
    FROM public.backup_snapshots
    WHERE status = 'siap' AND kedaluwarsa_at < p_now
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.backup_snapshots
    SET status = 'kedaluwarsa'
    WHERE id = v_row.id;

    DELETE FROM public.backup_snapshot_payloads
    WHERE snapshot_id = v_row.id;

    INSERT INTO public.audit_events (
      org_id, aktor, aktor_id, aksi, entitas, entitas_id,
      nilai_sebelum, nilai_sesudah, sumber, hasil, catatan
    ) VALUES (
      v_row.org_id, 'sistem', 'pg_cron', 'backup.retention_expired', 'backup_snapshots', v_row.id::text,
      jsonb_build_object('status', 'siap', 'tier_retensi', v_row.tier_retensi, 'kedaluwarsa_at', v_row.kedaluwarsa_at),
      jsonb_build_object('status', 'kedaluwarsa'),
      'job', 'berhasil', 'Pembersihan retensi otomatis snapshot kedaluwarsa'
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.planner_backup_run_retention(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.planner_backup_run_retention(timestamptz) TO service_role;
