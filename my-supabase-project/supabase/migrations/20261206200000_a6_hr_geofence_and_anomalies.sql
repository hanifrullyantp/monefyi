-- Fase A6 (08d): Geofence Proyek di Sisi Server, Validasi Absensi Otomatis,
-- dan Tabel Anomali SDM Berbukti (`planner_hr_anomalies`).
-- Bersifat strictly additive.

ALTER TABLE public.planner_projects
  ADD COLUMN IF NOT EXISTS geofence_lat double precision,
  ADD COLUMN IF NOT EXISTS geofence_lng double precision,
  ADD COLUMN IF NOT EXISTS geofence_radius_m integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_planner_projects_geofence_lat'
  ) THEN
    ALTER TABLE public.planner_projects
      ADD CONSTRAINT chk_planner_projects_geofence_lat
      CHECK (geofence_lat IS NULL OR (geofence_lat >= -90 AND geofence_lat <= 90));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_planner_projects_geofence_lng'
  ) THEN
    ALTER TABLE public.planner_projects
      ADD CONSTRAINT chk_planner_projects_geofence_lng
      CHECK (geofence_lng IS NULL OR (geofence_lng >= -180 AND geofence_lng <= 180));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_planner_projects_geofence_radius_m'
  ) THEN
    ALTER TABLE public.planner_projects
      ADD CONSTRAINT chk_planner_projects_geofence_radius_m
      CHECK (geofence_radius_m IS NULL OR (geofence_radius_m >= 25 AND geofence_radius_m <= 5000));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_planner_projects_geofence_pair'
  ) THEN
    ALTER TABLE public.planner_projects
      ADD CONSTRAINT chk_planner_projects_geofence_pair
      CHECK (
        (geofence_lat IS NULL AND geofence_lng IS NULL)
        OR (geofence_lat IS NOT NULL AND geofence_lng IS NOT NULL)
      );
  END IF;
END;
$$;

ALTER TABLE public.planner_attendance_records
  ADD COLUMN IF NOT EXISTS geofence_distance_m double precision,
  ADD COLUMN IF NOT EXISTS geofence_status text NOT NULL DEFAULT 'not_configured';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_planner_attendance_geofence_status'
  ) THEN
    ALTER TABLE public.planner_attendance_records
      ADD CONSTRAINT chk_planner_attendance_geofence_status
      CHECK (
        geofence_status IN (
          'inside',
          'offsite',
          'gps_low_accuracy',
          'offline_no_gps',
          'not_configured'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_planner_attendance_geofence_distance'
  ) THEN
    ALTER TABLE public.planner_attendance_records
      ADD CONSTRAINT chk_planner_attendance_geofence_distance
      CHECK (geofence_distance_m IS NULL OR geofence_distance_m >= 0);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.planner_haversine_meters(
  lat1 double precision,
  lng1 double precision,
  lat2 double precision,
  lng2 double precision
)
RETURNS double precision
LANGUAGE sql
IMMUTABLE
STRICT
PARALLEL SAFE
SET search_path = public, pg_temp
AS $$
  SELECT 2.0 * 6371000.0 * asin(
    sqrt(
      LEAST(
        1.0::double precision,
        power(sin(radians(lat2 - lat1) / 2.0), 2)
        + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2.0), 2)
      )
    )
  );
$$;

GRANT EXECUTE ON FUNCTION public.planner_haversine_meters(
  double precision,
  double precision,
  double precision,
  double precision
) TO authenticated;

CREATE OR REPLACE FUNCTION public.planner_validate_attendance_geofence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_proj_lat double precision;
  v_proj_lng double precision;
  v_proj_radius integer;
  v_effective_radius double precision;
  v_distance_m double precision;
BEGIN
  NEW.geofence_distance_m := NULL;

  IF NEW.project_id IS NULL THEN
    IF NEW.latitude IS NULL OR NEW.longitude IS NULL THEN
      NEW.geofence_status := 'offline_no_gps';
    ELSE
      NEW.geofence_status := 'not_configured';
    END IF;
    NEW.is_offsite := COALESCE(NEW.is_offsite, false);
    RETURN NEW;
  END IF;

  SELECT p.geofence_lat, p.geofence_lng, p.geofence_radius_m
    INTO v_proj_lat, v_proj_lng, v_proj_radius
  FROM public.planner_projects p
  WHERE p.id = NEW.project_id
    AND p.org_id = NEW.org_id;

  IF NOT FOUND OR v_proj_lat IS NULL OR v_proj_lng IS NULL THEN
    IF NEW.latitude IS NULL OR NEW.longitude IS NULL THEN
      NEW.geofence_status := 'offline_no_gps';
    ELSE
      NEW.geofence_status := 'not_configured';
    END IF;
    NEW.is_offsite := COALESCE(NEW.is_offsite, false);
    RETURN NEW;
  END IF;

  IF NEW.latitude IS NULL OR NEW.longitude IS NULL THEN
    NEW.geofence_status := 'offline_no_gps';
    NEW.is_offsite := false;
    RETURN NEW;
  END IF;

  v_effective_radius := COALESCE(v_proj_radius, 150)::double precision;
  v_distance_m := public.planner_haversine_meters(
    NEW.latitude,
    NEW.longitude,
    v_proj_lat,
    v_proj_lng
  );
  NEW.geofence_distance_m := round(v_distance_m::numeric, 2)::double precision;

  IF NEW.location_accuracy IS NOT NULL AND NEW.location_accuracy > 100 THEN
    NEW.geofence_status := 'gps_low_accuracy';
    NEW.is_offsite := (v_distance_m > v_effective_radius);
    RETURN NEW;
  END IF;

  IF v_distance_m <= v_effective_radius THEN
    NEW.geofence_status := 'inside';
    NEW.is_offsite := false;
  ELSE
    -- Otoritas server selalu menimpa klaim is_offsite=false dari klien.
    NEW.geofence_status := 'offsite';
    NEW.is_offsite := true;
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'trg_a6_validate_attendance_geofence'
      AND tgrelid = 'public.planner_attendance_records'::regclass
  ) THEN
    CREATE TRIGGER trg_a6_validate_attendance_geofence
      BEFORE INSERT OR UPDATE OF project_id, latitude, longitude, location_accuracy, is_offsite
      ON public.planner_attendance_records
      FOR EACH ROW
      EXECUTE FUNCTION public.planner_validate_attendance_geofence();
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.planner_hr_anomalies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.planner_organizations(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.planner_projects(id) ON DELETE SET NULL,
  user_id uuid NOT NULL,
  attendance_record_id uuid REFERENCES public.planner_attendance_records(id) ON DELETE SET NULL,
  anomaly_code text NOT NULL CHECK (
    anomaly_code IN (
      'buddy_punch_suspected',
      'impossible_location_jump',
      'abnormal_work_hours',
      'reused_photo_hash',
      'geofence_outside',
      'gps_low_accuracy',
      'offline_no_gps',
      'missing_checkout',
      'bon_limit_exceeded'
    )
  ),
  severity text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved', 'dismissed')),
  title text NOT NULL,
  description text,
  metrics_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  evidence_refs jsonb NOT NULL CHECK (
    jsonb_typeof(evidence_refs) = 'array' AND jsonb_array_length(evidence_refs) >= 1
  ),
  idempotency_key text,
  detected_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_hr_anomalies_org_idempotency
  ON public.planner_hr_anomalies (org_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_planner_hr_anomalies_org_status_detected
  ON public.planner_hr_anomalies (org_id, status, detected_at DESC);

CREATE INDEX IF NOT EXISTS idx_planner_hr_anomalies_org_user_detected
  ON public.planner_hr_anomalies (org_id, user_id, detected_at DESC);

ALTER TABLE public.planner_hr_anomalies ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.planner_hr_anomalies TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_hr_anomalies'
      AND policyname = 'planner_hr_anomalies_select'
  ) THEN
    CREATE POLICY planner_hr_anomalies_select
      ON public.planner_hr_anomalies
      FOR SELECT
      USING (
        public.is_org_member(org_id, 'manager')
        OR (user_id = auth.uid() AND public.is_org_member(org_id, 'worker'))
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_hr_anomalies'
      AND policyname = 'planner_hr_anomalies_insert'
  ) THEN
    CREATE POLICY planner_hr_anomalies_insert
      ON public.planner_hr_anomalies
      FOR INSERT
      WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'planner_hr_anomalies'
      AND policyname = 'planner_hr_anomalies_update'
  ) THEN
    CREATE POLICY planner_hr_anomalies_update
      ON public.planner_hr_anomalies
      FOR UPDATE
      USING (public.is_org_member(org_id, 'manager'))
      WITH CHECK (public.is_org_member(org_id, 'manager'));
  END IF;
END;
$$;
