-- Contract: no client or server path may create a professional booking by
-- bypassing the not-yet-implemented shared lifecycle.
DO $test$
DECLARE
  v_trigger_count integer;
  v_definition text;
  v_function text;
BEGIN
  SELECT count(*), max(pg_get_triggerdef(t.oid))
    INTO v_trigger_count, v_definition
  FROM pg_trigger t
  WHERE t.tgrelid = 'public.bookings'::regclass
    AND NOT t.tgisinternal
    AND t.tgname = 'trg_guard_professional_booking_creation_disabled';

  IF v_trigger_count <> 1
     OR v_definition NOT ILIKE '%BEFORE INSERT OR UPDATE OF booking_kind%' THEN
    RAISE EXCEPTION 'Professional booking creation guard trigger is missing or incorrectly scoped.';
  END IF;

  SELECT pg_get_functiondef('public.guard_professional_booking_creation_disabled()'::regprocedure)
    INTO v_function;

  IF v_function NOT ILIKE '%professional_service%'
     OR v_function NOT ILIKE '%55000%'
     OR v_function NOT ILIKE '%payout%'
     OR v_function NOT ILIKE '%OLD.booking_kind%'
     OR position('IF TG_OP = ''UPDATE'' THEN' IN v_function) = 0
     OR position('IF TG_OP = ''UPDATE'' THEN' IN v_function) > position('OLD.booking_kind' IN v_function) THEN
    RAISE EXCEPTION 'Professional booking guard does not fail closed for inserts and downgrade attempts.';
  END IF;

  IF has_function_privilege('anon', 'public.guard_professional_booking_creation_disabled()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.guard_professional_booking_creation_disabled()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Clients must not execute the trigger function directly.';
  END IF;
END;
$test$;
