-- Verify the Talent availability toggle is enforced on every new booking insert.
DO $contract$
DECLARE
  v_definition text;
  v_trigger_exists boolean;
BEGIN
  SELECT pg_get_functiondef('public.enforce_talent_booking_accepting_flag()'::regprocedure)
    INTO v_definition;

  IF v_definition IS NULL
     OR position('is_accepting_bookings' IN v_definition) = 0
     OR position('Talent sedang tidak menerima booking' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Talent booking acceptance guard is missing or incomplete';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_proc p ON p.oid = t.tgfoid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'bookings'
      AND t.tgname = 'trg_enforce_talent_booking_accepting_flag'
      AND NOT t.tgisinternal
      AND p.proname = 'enforce_talent_booking_accepting_flag'
      AND (t.tgtype & 4) = 4
    ) INTO v_trigger_exists;

  IF NOT v_trigger_exists THEN
    RAISE EXCEPTION 'Talent booking acceptance trigger is not attached to bookings INSERT';
  END IF;

  IF has_function_privilege('anon', 'public.enforce_talent_booking_accepting_flag()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.enforce_talent_booking_accepting_flag()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Trigger-only booking guard must not be callable directly';
  END IF;
END;
$contract$;
