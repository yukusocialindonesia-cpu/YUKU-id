-- Contract test for structured scope on Professional listings.
DO $test$
DECLARE
  v_definition text;
  v_validated boolean;
BEGIN
  SELECT pg_get_constraintdef(oid), convalidated
    INTO v_definition, v_validated
  FROM pg_constraint
  WHERE conrelid = 'public.professional_talent_services'::regclass
    AND conname = 'professional_talent_services_pricing_scope_check';

  IF v_definition IS NULL THEN
    RAISE EXCEPTION 'Professional listing pricing/scope constraint is missing.';
  END IF;

  IF v_validated IS DISTINCT FROM FALSE THEN
    RAISE EXCEPTION 'Scope constraint must remain NOT VALID until existing listings are audited and backfilled.';
  END IF;

  IF v_definition NOT ILIKE '%scope_contract_version%'
     OR v_definition NOT ILIKE '%per_hour%'
     OR v_definition NOT ILIKE '%per_session%'
     OR v_definition NOT ILIKE '%per_day%'
     OR v_definition NOT ILIKE '%per_project%'
     OR v_definition NOT ILIKE '%session_duration_minutes%'
     OR v_definition NOT ILIKE '%daily_start_time%'
     OR v_definition NOT ILIKE '%project_deliverables%'
     OR v_definition NOT ILIKE '%project_acceptance_criteria%' THEN
    RAISE EXCEPTION 'Professional listing scope constraint does not enforce versioned rules for all pricing units.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public'
      AND table_name='professional_talent_services'
      AND column_name='scope_contract_version'
      AND column_default LIKE '%1%'
      AND is_nullable='NO'
  ) THEN
    RAISE EXCEPTION 'New Professional listings must default to structured scope contract version 1.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.professional_talent_services'::regclass
      AND tgname='trg_mark_professional_listing_scope_contract_version'
      AND NOT tgisinternal
      AND tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Updating structured listing scope must activate version 1 validation.';
  END IF;
END;
$test$;
