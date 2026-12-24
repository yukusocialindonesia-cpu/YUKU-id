-- Reduce the minimum booking lead time from two hours to 30 minutes.
-- Keep the rule in the trusted booking RPC so direct API calls cannot bypass the Customer UI.
-- This updates function logic only; it does not modify existing booking rows.

DO $migration$
DECLARE
  v_definition text;
  v_updated text;
  v_old text := $old$
  IF p_start_time < NOW() + INTERVAL '2 hours' THEN
    RAISE EXCEPTION 'Booking start time must be at least two hours in the future';
  END IF;
$old$;
  v_new text := $new$
  IF p_start_time < NOW() + INTERVAL '30 minutes' THEN
    RAISE EXCEPTION 'Booking start time must be at least 30 minutes in the future';
  END IF;
$new$;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'public.create_booking(uuid,text,public.booking_mode_type,timestamp with time zone,numeric,text,text)'::regprocedure
  ) INTO v_definition;

  IF v_definition IS NULL OR position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Could not find the expected two-hour booking lead-time guard in create_booking';
  END IF;

  v_updated := replace(v_definition, v_old, v_new);

  IF v_updated = v_definition
     OR position('INTERVAL ''30 minutes''' IN v_updated) = 0
     OR position('Booking start time must be at least 30 minutes in the future' IN v_updated) = 0
     OR position('INTERVAL ''2 hours''' IN v_updated) > 0 THEN
    RAISE EXCEPTION 'Could not safely update the booking lead-time guard';
  END IF;

  EXECUTE v_updated;
END;
$migration$;
