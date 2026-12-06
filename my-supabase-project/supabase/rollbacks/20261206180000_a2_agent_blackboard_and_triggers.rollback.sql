-- Rollback Plan untuk 20261206180000_a2_agent_blackboard_and_triggers.sql
-- Nonaktifkan trigger terlebih dahulu tanpa menghapus data histori; tabel blackboard bisa diarsip.

DO $$
BEGIN
  IF to_regclass('public.planner_cost_realizations') IS NOT NULL THEN
    ALTER TABLE public.planner_cost_realizations DISABLE TRIGGER trg_a2_emit_cost_realization_event;
  END IF;
  IF to_regclass('public.planner_work_items') IS NOT NULL THEN
    ALTER TABLE public.planner_work_items DISABLE TRIGGER trg_a2_emit_work_item_event;
  END IF;
  IF to_regclass('public.planner_attendance_records') IS NOT NULL THEN
    ALTER TABLE public.planner_attendance_records DISABLE TRIGGER trg_a2_emit_attendance_event;
  END IF;
END $$;
