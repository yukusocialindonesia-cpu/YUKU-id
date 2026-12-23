-- Structured professional listing terms contract.
-- Verifies additive typed fields and bounds without requiring legacy listings
-- to be backfilled or changing existing activity booking behavior.
DO $test$
DECLARE
  v_missing TEXT[];
  v_approval_definition TEXT;
BEGIN
  SELECT array_agg(required.name)
    INTO v_missing
  FROM (VALUES
    ('session_duration_minutes'),
    ('daily_start_time'),
    ('daily_end_time'),
    ('project_deliverables'),
    ('project_included_revisions'),
    ('project_due_days'),
    ('project_acceptance_criteria')
  ) AS required(name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name IN ('professional_talent_services','professional_service_applications')
      AND c.column_name = required.name
    GROUP BY required.name
    HAVING count(DISTINCT c.table_name) = 2
  );

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Structured professional service columns missing: %', v_missing;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_talent_services'::regclass
      AND conname = 'professional_services_session_duration_check'
      AND contype = 'c'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_talent_services'::regclass
      AND conname = 'professional_services_daily_hours_check'
      AND contype = 'c'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_talent_services'::regclass
      AND conname = 'professional_services_project_revisions_check'
      AND contype = 'c'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_talent_services'::regclass
      AND conname = 'professional_services_project_due_days_check'
      AND contype = 'c'
  ) THEN
    RAISE EXCEPTION 'One or more structured professional service bounds are missing.';
  END IF;

  SELECT pg_get_functiondef('public.admin_review_professional_service_application(uuid,text,text,text)'::regprocedure)
    INTO v_approval_definition;
  IF position('v_application.session_duration_minutes' in v_approval_definition) = 0
     OR position('v_application.daily_start_time' in v_approval_definition) = 0
     OR position('v_application.project_deliverables' in v_approval_definition) = 0
     OR position('v_application.project_acceptance_criteria' in v_approval_definition) = 0 THEN
    RAISE EXCEPTION 'Admin approval RPC does not copy structured terms into the published listing.';
  END IF;

  IF position('Durasi per sesi wajib diisi' in v_approval_definition) = 0
     OR position('Jam mulai dan selesai layanan per hari wajib diisi' in v_approval_definition) = 0
     OR position('Rincian proyek, revisi, estimasi hari, dan kriteria penerimaan wajib lengkap' in v_approval_definition) = 0 THEN
    RAISE EXCEPTION 'Admin approval RPC does not enforce unit-specific structured terms before publication.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_service_applications'::regclass
      AND conname = 'professional_applications_session_duration_check'
      AND contype = 'c'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_service_applications'::regclass
      AND conname = 'professional_applications_daily_hours_check'
      AND contype = 'c'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_service_applications'::regclass
      AND conname = 'professional_applications_project_revisions_check'
      AND contype = 'c'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_service_applications'::regclass
      AND conname = 'professional_applications_project_due_days_check'
      AND contype = 'c'
  ) THEN
    RAISE EXCEPTION 'Structured professional application bounds are missing.';
  END IF;

  -- This migration must not make any of the structured fields mandatory globally:
  -- older listings require a compatibility period and unit-specific RPC validation.
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'professional_talent_services'
      AND column_name IN (
        'session_duration_minutes',
        'daily_start_time',
        'daily_end_time',
        'project_deliverables',
        'project_included_revisions',
        'project_due_days',
        'project_acceptance_criteria'
      )
      AND is_nullable <> 'YES'
  ) THEN
    RAISE EXCEPTION 'Structured terms must remain nullable during compatibility rollout.';
  END IF;

  -- The migration is schema-only and must not activate professional booking.
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'create_professional_booking',
        'create_professional_service_booking'
      )
  ) THEN
    RAISE EXCEPTION 'Unexpected professional booking RPC appeared in schema-only migration test.';
  END IF;
END;
$test$;
