-- AUD-003 — Pengerasan RLS `public.planner_ai_lessons`.
-- Hanya manager aktif (atau super admin) yang boleh menulis/mengubah/menghapus pelajaran.
-- Menutup celah `OR user_id = (select auth.uid())` tanpa cek keanggotaan aktif dan mencegah
-- peran worker meracuni prompt Owner. Bersifat additive: data & tabel tidak diubah.

DROP POLICY IF EXISTS planner_ai_lessons_insert ON public.planner_ai_lessons;
CREATE POLICY planner_ai_lessons_insert
  ON public.planner_ai_lessons
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (public.is_org_member(org_id, 'manager') OR public.is_super_admin())
    AND user_id = (select auth.uid())
  );

DROP POLICY IF EXISTS planner_ai_lessons_update ON public.planner_ai_lessons;
CREATE POLICY planner_ai_lessons_update
  ON public.planner_ai_lessons
  FOR UPDATE
  TO authenticated
  USING (public.is_org_member(org_id, 'manager') OR public.is_super_admin())
  WITH CHECK (public.is_org_member(org_id, 'manager') OR public.is_super_admin());

DROP POLICY IF EXISTS planner_ai_lessons_delete ON public.planner_ai_lessons;
CREATE POLICY planner_ai_lessons_delete
  ON public.planner_ai_lessons
  FOR DELETE
  TO authenticated
  USING (public.is_org_member(org_id, 'manager') OR public.is_super_admin());
