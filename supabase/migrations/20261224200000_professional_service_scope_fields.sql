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


  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_service_applications'::regclass
      AND conname = 'professional_service_applications_pricing_scope_check'
  ) THEN
    ALTER TABLE public.professional_service_applications
      ADD CONSTRAINT professional_service_applications_pricing_scope_check
      CHECK (
        (pricing_unit = 'per_hour'
          AND session_duration_minutes IS NULL
          AND daily_start_time IS NULL AND daily_end_time IS NULL
          AND cardinality(project_deliverables) = 0
          AND included_revisions = 0 AND project_acceptance_criteria IS NULL)
        OR
        (pricing_unit = 'per_session'
          AND session_duration_minutes BETWEEN 15 AND 1440
          AND daily_start_time IS NULL AND daily_end_time IS NULL
          AND cardinality(project_deliverables) = 0
          AND included_revisions = 0 AND project_acceptance_criteria IS NULL)
        OR
        (pricing_unit = 'per_day'
          AND session_duration_minutes IS NULL
          AND daily_start_time IS NOT NULL AND daily_end_time > daily_start_time
          AND cardinality(project_deliverables) = 0
          AND included_revisions = 0 AND project_acceptance_criteria IS NULL)
        OR
        (pricing_unit = 'per_project'
          AND session_duration_minutes IS NULL
          AND daily_start_time IS NULL AND daily_end_time IS NULL
          AND cardinality(project_deliverables) BETWEEN 1 AND 20
          AND included_revisions BETWEEN 0 AND 20
          AND length(btrim(coalesce(project_acceptance_criteria, ''))) >= 20)
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_talent_services'::regclass
      AND conname = 'professional_talent_services_pricing_scope_check'
  ) THEN
    ALTER TABLE public.professional_talent_services
      ADD CONSTRAINT professional_talent_services_pricing_scope_check
      CHECK (
        (pricing_unit = 'per_hour'
          AND session_duration_minutes IS NULL
          AND daily_start_time IS NULL AND daily_end_time IS NULL
          AND cardinality(project_deliverables) = 0
          AND included_revisions = 0 AND project_acceptance_criteria IS NULL)
        OR
        (pricing_unit = 'per_session'
          AND session_duration_minutes BETWEEN 15 AND 1440
          AND daily_start_time IS NULL AND daily_end_time IS NULL
          AND cardinality(project_deliverables) = 0
          AND included_revisions = 0 AND project_acceptance_criteria IS NULL)
        OR
        (pricing_unit = 'per_day'
          AND session_duration_minutes IS NULL
          AND daily_start_time IS NOT NULL AND daily_end_time > daily_start_time
          AND cardinality(project_deliverables) = 0
          AND included_revisions = 0 AND project_acceptance_criteria IS NULL)
        OR
        (pricing_unit = 'per_project'
          AND session_duration_minutes IS NULL
          AND daily_start_time IS NULL AND daily_end_time IS NULL
          AND cardinality(project_deliverables) BETWEEN 1 AND 20
          AND included_revisions BETWEEN 0 AND 20
          AND length(btrim(coalesce(project_acceptance_criteria, ''))) >= 20)
      ) NOT VALID;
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


-- The existing Admin approval RPC publishes listings from the application row.
-- This trigger carries the reviewed structured scope into the public listing
-- without changing the Admin authorization or approval workflow.
BEGIN;

CREATE OR REPLACE FUNCTION public.sync_professional_listing_scope_from_application()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_application public.professional_service_applications%rowtype;
BEGIN
  SELECT a.*
    INTO v_application
  FROM public.professional_service_applications a
  WHERE a.applicant_id = NEW.provider_id
    AND a.subcategory_id = NEW.subcategory_id
  ORDER BY a.updated_at DESC, a.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    NEW.session_duration_minutes := v_application.session_duration_minutes;
    NEW.daily_start_time := v_application.daily_start_time;
    NEW.daily_end_time := v_application.daily_end_time;
    NEW.project_deliverables := v_application.project_deliverables;
    NEW.included_revisions := v_application.included_revisions;
    NEW.project_acceptance_criteria := v_application.project_acceptance_criteria;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_professional_listing_scope_from_application()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sync_professional_listing_scope_from_application
  ON public.professional_talent_services;

CREATE TRIGGER trg_sync_professional_listing_scope_from_application
BEFORE INSERT OR UPDATE OF provider_id, subcategory_id, service_description, rate_amount, pricing_unit
ON public.professional_talent_services
FOR EACH ROW
EXECUTE FUNCTION public.sync_professional_listing_scope_from_application();

COMMENT ON FUNCTION public.sync_professional_listing_scope_from_application() IS
  'Copies structured session/day/project scope from the latest provider application into the listing during the existing Admin publication/upsert path. Does not enable booking/payment.';

COMMIT;
