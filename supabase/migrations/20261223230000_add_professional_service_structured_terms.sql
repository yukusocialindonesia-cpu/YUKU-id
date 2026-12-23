-- Structured professional-service terms needed before a safe direct-booking RPC.
-- Additive only: no checkout, payment, booking, or payout path is enabled here.
-- Existing listings remain readable; new booking RPCs must validate required fields
-- according to pricing_unit rather than interpreting free-form descriptions.

ALTER TABLE public.professional_service_applications
  ADD COLUMN IF NOT EXISTS session_duration_minutes INTEGER,
  ADD COLUMN IF NOT EXISTS daily_start_time TIME WITHOUT TIME ZONE,
  ADD COLUMN IF NOT EXISTS daily_end_time TIME WITHOUT TIME ZONE,
  ADD COLUMN IF NOT EXISTS project_deliverables TEXT,
  ADD COLUMN IF NOT EXISTS project_included_revisions SMALLINT,
  ADD COLUMN IF NOT EXISTS project_due_days INTEGER,
  ADD COLUMN IF NOT EXISTS project_acceptance_criteria TEXT;

ALTER TABLE public.professional_talent_services
  ADD COLUMN IF NOT EXISTS session_duration_minutes INTEGER,
  ADD COLUMN IF NOT EXISTS daily_start_time TIME WITHOUT TIME ZONE,
  ADD COLUMN IF NOT EXISTS daily_end_time TIME WITHOUT TIME ZONE,
  ADD COLUMN IF NOT EXISTS project_deliverables TEXT,
  ADD COLUMN IF NOT EXISTS project_included_revisions SMALLINT,
  ADD COLUMN IF NOT EXISTS project_due_days INTEGER,
  ADD COLUMN IF NOT EXISTS project_acceptance_criteria TEXT;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_talent_services'::regclass
      AND conname = 'professional_services_session_duration_check'
  ) THEN
    ALTER TABLE public.professional_talent_services
      ADD CONSTRAINT professional_services_session_duration_check
      CHECK (
        session_duration_minutes IS NULL
        OR session_duration_minutes BETWEEN 1 AND 1440
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_talent_services'::regclass
      AND conname = 'professional_services_daily_hours_check'
  ) THEN
    ALTER TABLE public.professional_talent_services
      ADD CONSTRAINT professional_services_daily_hours_check
      CHECK (
        (daily_start_time IS NULL AND daily_end_time IS NULL)
        OR (
          daily_start_time IS NOT NULL
          AND daily_end_time IS NOT NULL
          AND daily_start_time < daily_end_time
        )
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_talent_services'::regclass
      AND conname = 'professional_services_project_revisions_check'
  ) THEN
    ALTER TABLE public.professional_talent_services
      ADD CONSTRAINT professional_services_project_revisions_check
      CHECK (
        project_included_revisions IS NULL
        OR project_included_revisions BETWEEN 0 AND 100
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_talent_services'::regclass
      AND conname = 'professional_services_project_due_days_check'
  ) THEN
    ALTER TABLE public.professional_talent_services
      ADD CONSTRAINT professional_services_project_due_days_check
      CHECK (
        project_due_days IS NULL
        OR project_due_days BETWEEN 1 AND 365
      ) NOT VALID;
  END IF;
END;
$migration$;

COMMENT ON COLUMN public.professional_talent_services.session_duration_minutes IS
  'Structured duration for per_session listings; required by the future direct-booking RPC.';
COMMENT ON COLUMN public.professional_talent_services.daily_start_time IS
  'Provider local daily service start time for per_day listings; paired with daily_end_time.';
COMMENT ON COLUMN public.professional_talent_services.daily_end_time IS
  'Provider local daily service end time for per_day listings; paired with daily_start_time.';
COMMENT ON COLUMN public.professional_talent_services.project_deliverables IS
  'Structured deliverables summary for per_project quote contracts; not sufficient by itself to enable project checkout.';
COMMENT ON COLUMN public.professional_talent_services.project_included_revisions IS
  'Number of included project revisions, frozen into a future accepted project contract.';
COMMENT ON COLUMN public.professional_talent_services.project_due_days IS
  'Expected project delivery window in calendar days from the agreed start.';
COMMENT ON COLUMN public.professional_talent_services.project_acceptance_criteria IS
  'Customer-visible criteria used for project delivery acceptance and dispute review.';

ALTER TABLE public.professional_service_applications
  ADD CONSTRAINT professional_applications_session_duration_check
    CHECK (session_duration_minutes IS NULL OR session_duration_minutes BETWEEN 1 AND 1440) NOT VALID,
  ADD CONSTRAINT professional_applications_daily_hours_check
    CHECK (
      (daily_start_time IS NULL AND daily_end_time IS NULL)
      OR (daily_start_time IS NOT NULL AND daily_end_time IS NOT NULL AND daily_start_time < daily_end_time)
    ) NOT VALID,
  ADD CONSTRAINT professional_applications_project_revisions_check
    CHECK (project_included_revisions IS NULL OR project_included_revisions BETWEEN 0 AND 100) NOT VALID,
  ADD CONSTRAINT professional_applications_project_due_days_check
    CHECK (project_due_days IS NULL OR project_due_days BETWEEN 1 AND 365) NOT VALID;
