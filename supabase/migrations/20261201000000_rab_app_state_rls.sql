-- Pengaman RLS eksplisit untuk tabel rab_app_state (idempoten)
ALTER TABLE IF EXISTS rab_app_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rab_super_admin_only ON rab_app_state;
CREATE POLICY rab_super_admin_only
  ON rab_app_state
  FOR ALL
  USING (is_super_admin())
  WITH CHECK (is_super_admin());

