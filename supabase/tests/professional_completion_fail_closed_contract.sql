-- Professional completion must remain fail-closed until the customer-confirmation
-- lifecycle and provider identity mapping are implemented.

DO $test$
DECLARE
  v_function text;
  v_trigger_count integer;
BEGIN
  SELECT pg_get_functiondef(
    'public.guard_professional_booking_completion_disabled()'::regprocedure
  ) INTO v_function;

  IF position('professional_service' IN v_function) = 0
     OR position('completed' IN v_function) = 0
     OR position('konfirmasi customer' IN v_function) = 0 THEN
    RAISE EXCEPTION
      'Professional bookings must be blocked from the legacy completed/escrow-release path.';
  END IF;

  SELECT count(*) INTO v_trigger_count
  FROM pg_trigger
  WHERE tgrelid = 'public.bookings'::regclass
    AND tgname = 'trg_guard_professional_booking_completion_disabled'
    AND NOT tgisinternal;

  IF v_trigger_count <> 1 THEN
    RAISE EXCEPTION 'Professional completion fail-closed trigger is missing.';
  END IF;

  IF has_function_privilege(
       'anon',
       'public.guard_professional_booking_completion_disabled()',
       'EXECUTE'
     )
     OR has_function_privilege(
       'authenticated',
       'public.guard_professional_booking_completion_disabled()',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'Client roles must not execute the completion guard directly.';
  END IF;
END;
$test$;
