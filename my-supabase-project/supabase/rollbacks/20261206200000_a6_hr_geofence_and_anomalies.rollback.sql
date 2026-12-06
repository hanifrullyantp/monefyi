-- Rencana Urungkan Manual Fase A6 (hanya dijalankan secara eksplisit oleh pemilik bila rollback dibutuhkan)

DROP POLICY IF EXISTS planner_hr_anomalies_update ON public.planner_hr_anomalies;
DROP POLICY IF EXISTS planner_hr_anomalies_insert ON public.planner_hr_anomalies;
DROP POLICY IF EXISTS planner_hr_anomalies_select ON public.planner_hr_anomalies;
DROP TABLE IF EXISTS public.planner_hr_anomalies;

DROP TRIGGER IF EXISTS trg_a6_validate_attendance_geofence ON public.planner_attendance_records;
DROP FUNCTION IF EXISTS public.planner_validate_attendance_geofence();
DROP FUNCTION IF EXISTS public.planner_haversine_meters(double precision, double precision, double precision, double precision);

ALTER TABLE public.planner_attendance_records
  DROP CONSTRAINT IF EXISTS chk_planner_attendance_geofence_distance,
  DROP CONSTRAINT IF EXISTS chk_planner_attendance_geofence_status,
  DROP COLUMN IF EXISTS geofence_status,
  DROP COLUMN IF EXISTS geofence_distance_m;

ALTER TABLE public.planner_projects
  DROP CONSTRAINT IF EXISTS chk_planner_projects_geofence_pair,
  DROP CONSTRAINT IF EXISTS chk_planner_projects_geofence_radius_m,
  DROP CONSTRAINT IF EXISTS chk_planner_projects_geofence_lng,
  DROP CONSTRAINT IF EXISTS chk_planner_projects_geofence_lat,
  DROP COLUMN IF EXISTS geofence_radius_m,
  DROP COLUMN IF EXISTS geofence_lng,
  DROP COLUMN IF EXISTS geofence_lat;
