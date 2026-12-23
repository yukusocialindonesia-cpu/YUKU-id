-- Contract test for the additive, fail-closed professional booking foundation.
DO $test$
DECLARE
  v_default text;
  v_not_null boolean;
  v_trigger_count integer;
  v_function text;
BEGIN
  SELECT column_default, is_nullable = 'NO'
    INTO v_default, v_not_null
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'bookings'
    AND column_name = 'booking_kind';

  IF v_default IS NULL
     OR v_default NOT ILIKE '%activity%'
     OR v_not_null IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Existing/new activity bookings must default to booking_kind=activity and be NOT NULL.';
  END IF;

  SELECT count(*) INTO v_trigger_count
  FROM pg_trigger
  WHERE tgrelid = 'public.bookings'::regclass
    AND NOT tgisinternal
    AND tgname = 'trg_guard_professional_booking_creation_disabled';

  IF v_trigger_count <> 1 THEN
    RAISE EXCEPTION 'Professional booking creation guard is missing.';
  END IF;

  SELECT pg_get_functiondef(
    'public.guard_professional_booking_creation_disabled()'::regprocedure
  ) INTO v_function;

  IF v_function IS NULL
     OR v_function NOT ILIKE '%professional_service%'
     OR v_function NOT ILIKE '%55000%'
     OR v_function NOT ILIKE '%OLD.booking_kind%' THEN
    RAISE EXCEPTION 'Professional booking guard does not fail closed.';
  END IF;

  IF has_function_privilege('anon',
       'public.guard_professional_booking_creation_disabled()', 'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.guard_professional_booking_creation_disabled()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Clients must not execute trigger function directly.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.bookings'::regclass
      AND NOT tgisinternal
      AND tgname = 'trg_guard_professional_booking_completion_disabled'
  ) THEN
    RAISE EXCEPTION 'Professional completion guard is missing.';
  END IF;
END;
$test$;
