-- Regression contract: Activity snapshot logic must never inspect Activity
-- service/category tables for Professional rows. The global fail-closed
-- creation guard remains enabled until the full Professional lifecycle is ready.
DO $test$
DECLARE
  v_definition text;
  v_guard_count integer;
BEGIN
  SELECT pg_get_functiondef('public.assign_booking_service_snapshot()'::regprocedure)
    INTO v_definition;

  IF position('IF NEW.booking_kind = ''professional_service'' THEN' IN v_definition) = 0
     OR position('RETURN NEW;' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Professional rows are not bypassing the legacy Activity snapshot resolver.';
  END IF;

  IF position('IF NEW.booking_kind = ''professional_service'' THEN' IN v_definition)
       > position('v_requested_service_id :=' IN v_definition) THEN
    RAISE EXCEPTION 'Professional kind guard must execute before reading Activity service context.';
  END IF;

  IF position('public.talent_services' IN v_definition) = 0
     OR position('public.activity_categories' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Activity snapshot resolver must remain intact for legacy Activity bookings.';
  END IF;

  SELECT count(*) INTO v_guard_count
    FROM pg_trigger
   WHERE tgrelid = 'public.bookings'::regclass
     AND tgname = 'trg_guard_professional_booking_creation_disabled'
     AND NOT tgisinternal
     AND tgenabled <> 'D';

  IF v_guard_count <> 1 THEN
    RAISE EXCEPTION 'Professional booking creation must remain fail-closed.';
  END IF;
END;
$test$;
