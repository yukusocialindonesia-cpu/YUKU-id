-- Structured service scope for Professional listings.
-- Additive only: does not enable booking/payment or change Activity behavior.
BEGIN;

ALTER TABLE public.professional_talent_services
  ADD COLUMN IF NOT EXISTS session_duration_minutes integer,
  ADD COLUMN IF NOT EXISTS daily_start_time time without time zone,
  ADD COLUMN IF NOT EXISTS daily_end_time time without time zone,
  ADD COLUMN IF NOT EXISTS project_deliverables text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS included_revisions integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS project_acceptance_criteria text;

ALTER TABLE public.professional_service_applications
  ADD COLUMN IF NOT EXISTS session_duration_minutes integer,
  ADD COLUMN IF NOT EXISTS daily_start_time time without time zone,
  ADD COLUMN IF NOT EXISTS daily_end_time time without time zone,
  ADD COLUMN IF NOT EXISTS project_deliverables text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS included_revisions integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS project_acceptance_criteria text;

DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_talent_services'::regclass
      AND conname = 'professional_talent_services_session_duration_check'
  ) THEN
    ALTER TABLE public.professional_talent_services
      ADD CONSTRAINT professional_talent_services_session_duration_check
      CHECK (
        session_duration_minutes IS NULL
        OR session_duration_minutes BETWEEN 15 AND 1440
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_talent_services'::regclass
      AND conname = 'professional_talent_services_daily_hours_check'
  ) THEN
    ALTER TABLE public.professional_talent_services
      ADD CONSTRAINT professional_talent_services_daily_hours_check
      CHECK (
        (daily_start_time IS NULL AND daily_end_time IS NULL)
        OR (
          daily_start_time IS NOT NULL
          AND daily_end_time IS NOT NULL
          AND daily_end_time > daily_start_time
        )
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_talent_services'::regclass
      AND conname = 'professional_talent_services_included_revisions_check'
  ) THEN
    ALTER TABLE public.professional_talent_services
      ADD CONSTRAINT professional_talent_services_included_revisions_check
      CHECK (included_revisions BETWEEN 0 AND 20) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_talent_services'::regclass
      AND conname = 'professional_talent_services_project_deliverables_count_check'
  ) THEN
    ALTER TABLE public.professional_talent_services
      ADD CONSTRAINT professional_talent_services_project_deliverables_count_check
      CHECK (cardinality(project_deliverables) <= 20) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_service_applications'::regclass
      AND conname = 'professional_service_applications_session_duration_check'
  ) THEN
    ALTER TABLE public.professional_service_applications
      ADD CONSTRAINT professional_service_applications_session_duration_check
      CHECK (session_duration_minutes IS NULL OR session_duration_minutes BETWEEN 15 AND 1440) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_service_applications'::regclass
      AND conname = 'professional_service_applications_daily_hours_check'
  ) THEN
    ALTER TABLE public.professional_service_applications
      ADD CONSTRAINT professional_service_applications_daily_hours_check
      CHECK (
        (daily_start_time IS NULL AND daily_end_time IS NULL)
        OR (daily_start_time IS NOT NULL AND daily_end_time IS NOT NULL AND daily_end_time > daily_start_time)
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_service_applications'::regclass
      AND conname = 'professional_service_applications_included_revisions_check'
  ) THEN
    ALTER TABLE public.professional_service_applications
      ADD CONSTRAINT professional_service_applications_included_revisions_check
      CHECK (included_revisions BETWEEN 0 AND 20) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_service_applications'::regclass
      AND conname = 'professional_service_applications_project_deliverables_count_check'
  ) THEN
    ALTER TABLE public.professional_service_applications
      ADD CONSTRAINT professional_service_applications_project_deliverables_count_check
      CHECK (cardinality(project_deliverables) <= 20) NOT VALID;
  END IF;

END;
$constraints$;

COMMENT ON COLUMN public.professional_talent_services.session_duration_minutes IS
  'Optional structured duration for per_session Professional listings; booking RPC must require and snapshot it before checkout.';
COMMENT ON COLUMN public.professional_talent_services.daily_start_time IS
  'Optional provider working-window start for per_day Professional listings; interpreted in the booking timezone.';
COMMENT ON COLUMN public.professional_talent_services.daily_end_time IS
  'Optional provider working-window end for per_day Professional listings; interpreted in the booking timezone.';
COMMENT ON COLUMN public.professional_talent_services.project_deliverables IS
  'Structured deliverable checklist for per_project listings; project checkout remains disabled until the full lifecycle is enabled.';
COMMENT ON COLUMN public.professional_talent_services.included_revisions IS
  'Number of included project revisions, bounded to 0..20; does not itself authorize project checkout.';
COMMENT ON COLUMN public.professional_talent_services.project_acceptance_criteria IS
  'Provider-defined acceptance criteria for per_project listings; must be snapshotted and accepted before project checkout.';

COMMIT;

COMMENT ON COLUMN public.professional_service_applications.session_duration_minutes IS
  'Structured session duration in minutes; required by application validation for per_session listings.';
COMMENT ON COLUMN public.professional_service_applications.daily_start_time IS
  'Provider daily service-window start time for per_day listings.';
COMMENT ON COLUMN public.professional_service_applications.daily_end_time IS
  'Provider daily service-window end time for per_day listings.';
COMMENT ON COLUMN public.professional_service_applications.project_deliverables IS
  'Structured project deliverables submitted for Admin review.';
COMMENT ON COLUMN public.professional_service_applications.included_revisions IS
  'Included project revision count, bounded to 0..20.';
COMMENT ON COLUMN public.professional_service_applications.project_acceptance_criteria IS
  'Project acceptance criteria submitted for Admin review.';
