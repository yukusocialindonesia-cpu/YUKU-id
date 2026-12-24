-- Version structured listing scope so legacy listings remain compatible without
-- allowing newly published per-session/day/project listings to omit required data.
BEGIN;

ALTER TABLE public.professional_talent_services
  ADD COLUMN IF NOT EXISTS scope_contract_version smallint NOT NULL DEFAULT 1;

-- Existing rows predate the structured scope contract. New rows keep version 1.
UPDATE public.professional_talent_services
SET scope_contract_version = 0
WHERE scope_contract_version = 1
  AND session_duration_minutes IS NULL
  AND daily_start_time IS NULL
  AND daily_end_time IS NULL
  AND cardinality(project_deliverables) = 0
  AND included_revisions = 0
  AND project_acceptance_criteria IS NULL;

ALTER TABLE public.professional_talent_services
  DROP CONSTRAINT IF EXISTS professional_talent_services_pricing_scope_check;

ALTER TABLE public.professional_talent_services
  ADD CONSTRAINT professional_talent_services_pricing_scope_check
  CHECK (
    (
      scope_contract_version = 0
      AND session_duration_minutes IS NULL
      AND daily_start_time IS NULL
      AND daily_end_time IS NULL
      AND cardinality(project_deliverables) = 0
      AND included_revisions = 0
      AND project_acceptance_criteria IS NULL
    )
    OR
    (
      scope_contract_version = 1
      AND (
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
      )
    )
  ) NOT VALID;

CREATE OR REPLACE FUNCTION public.mark_professional_listing_scope_contract_version()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  NEW.scope_contract_version := 1;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.mark_professional_listing_scope_contract_version()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_mark_professional_listing_scope_contract_version
  ON public.professional_talent_services;

CREATE TRIGGER trg_mark_professional_listing_scope_contract_version
BEFORE INSERT OR UPDATE OF
  session_duration_minutes,
  daily_start_time,
  daily_end_time,
  project_deliverables,
  included_revisions,
  project_acceptance_criteria
ON public.professional_talent_services
FOR EACH ROW
EXECUTE FUNCTION public.mark_professional_listing_scope_contract_version();

COMMENT ON COLUMN public.professional_talent_services.scope_contract_version IS
  '0 = legacy listing without structured scope; 1 = structured pricing-unit scope contract enforced on new/modified listings.';

COMMIT;
