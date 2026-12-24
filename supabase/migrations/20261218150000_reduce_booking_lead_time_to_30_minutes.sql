-- Keep the trusted booking RPC minimum lead time at 30 minutes.
-- An earlier timestamped migration may already have applied this exact change.
-- This migration is intentionally idempotent across the duplicated historical entry.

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

  IF v_definition IS NULL THEN
    RAISE EXCEPTION 'Could not find public.create_booking with the expected signature';
  END IF;

  -- The earlier 20261218073929 migration may already have installed the target guard.
  IF position('INTERVAL ''30 minutes''' IN v_definition) > 0
     AND position('Booking start time must be at least 30 minutes in the future' IN v_definition) > 0
     AND position('INTERVAL ''2 hours''' IN v_definition) = 0 THEN
    RETURN;
  END IF;

  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION 'create_booking has neither the expected two-hour guard nor the verified 30-minute guard';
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
