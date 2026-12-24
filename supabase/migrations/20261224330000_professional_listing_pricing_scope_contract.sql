-- Validate structured scope on newly written Professional listings.
-- Existing legacy listings with no structured scope remain readable/updatable during
-- the compatibility rollout. Activity tables and checkout behavior are untouched.
BEGIN;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.professional_talent_services'::regclass
      AND conname = 'professional_talent_services_pricing_scope_check'
  ) THEN
    ALTER TABLE public.professional_talent_services
      ADD CONSTRAINT professional_talent_services_pricing_scope_check
      CHECK (
        -- Preserve existing listings created before structured scope was introduced.
        (
          session_duration_minutes IS NULL
          AND daily_start_time IS NULL
          AND daily_end_time IS NULL
          AND cardinality(project_deliverables) = 0
          AND included_revisions = 0
          AND project_acceptance_criteria IS NULL
        )
        OR
        (
          pricing_unit = 'per_hour'
          AND session_duration_minutes IS NULL
          AND daily_start_time IS NULL
          AND daily_end_time IS NULL
          AND cardinality(project_deliverables) = 0
          AND included_revisions = 0
          AND project_acceptance_criteria IS NULL
        )
        OR
        (
          pricing_unit = 'per_session'
          AND session_duration_minutes BETWEEN 15 AND 1440
          AND daily_start_time IS NULL
          AND daily_end_time IS NULL
          AND cardinality(project_deliverables) = 0
          AND included_revisions = 0
          AND project_acceptance_criteria IS NULL
        )
        OR
        (
          pricing_unit = 'per_day'
          AND session_duration_minutes IS NULL
          AND daily_start_time IS NOT NULL
          AND daily_end_time > daily_start_time
          AND cardinality(project_deliverables) = 0
          AND included_revisions = 0
          AND project_acceptance_criteria IS NULL
        )
        OR
        (
          pricing_unit = 'per_project'
          AND session_duration_minutes IS NULL
          AND daily_start_time IS NULL
          AND daily_end_time IS NULL
          AND cardinality(project_deliverables) BETWEEN 1 AND 20
          AND included_revisions BETWEEN 0 AND 20
          AND length(btrim(coalesce(project_acceptance_criteria, ''))) >= 20
        )
      ) NOT VALID;
  END IF;
END;
$migration$;

COMMENT ON CONSTRAINT professional_talent_services_pricing_scope_check
  ON public.professional_talent_services IS
  'Validates structured scope for new or modified Professional listings while allowing legacy rows with no structured scope during migration.';

COMMIT;
