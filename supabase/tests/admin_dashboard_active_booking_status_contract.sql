BEGIN;

DO $test$
DECLARE
  v_definition text;
  v_enum_labels text[];
BEGIN
  SELECT pg_get_functiondef('public.get_admin_dashboard_overview()'::regprocedure)
    INTO v_definition;

  SELECT array_agg(e.enumlabel ORDER BY e.enumsortorder)
    INTO v_enum_labels
  FROM pg_type t
  JOIN pg_enum e ON e.enumtypid = t.oid
  JOIN pg_namespace n ON n.oid = t.typnamespace
  WHERE n.nspname = 'public'
    AND t.typname = 'booking_status_type';

  IF NOT (v_enum_labels @> ARRAY[
    'paid_held_in_escrow',
    'confirmed_by_talent',
    'in_progress',
    'completed'
  ]) THEN
    RAISE EXCEPTION 'Booking status enum is missing expected active/completed states: %', v_enum_labels;
  END IF;

  IF v_definition ILIKE '%status = ''confirmed''%' THEN
    RAISE EXCEPTION 'Admin overview still compares against the invalid booking status confirmed.';
  END IF;

  IF v_definition NOT ILIKE '%confirmed_by_talent%'
     OR v_definition NOT ILIKE '%paid_held_in_escrow%'
     OR v_definition NOT ILIKE '%in_progress%' THEN
    RAISE EXCEPTION 'Admin overview active-booking metric omits one or more valid active states.';
  END IF;

  IF v_definition NOT ILIKE '%public.is_admin()%'
     OR NOT EXISTS (
       SELECT 1
       FROM pg_proc p
       WHERE p.oid = 'public.get_admin_dashboard_overview()'::regprocedure
         AND p.prosecdef
         AND coalesce(array_to_string(p.proconfig, ','), '') ILIKE '%search_path=%'
     ) THEN
    RAISE EXCEPTION 'Admin overview must retain its authorization guard and SECURITY DEFINER search_path configuration.';
  END IF;

  IF NOT has_function_privilege('authenticated', 'public.get_admin_dashboard_overview()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated execution grant for Admin overview was not preserved.';
  END IF;
END;
$test$;

ROLLBACK;
