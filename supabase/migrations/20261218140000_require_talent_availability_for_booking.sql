-- Require an explicit Talent availability schedule before accepting a booking.
-- Keep the rule in the trusted RPC so direct API calls cannot bypass the Customer UI.
-- This migration changes database code only when applied; it does not modify existing rows.

DO $migration$
DECLARE
  v_definition text;
  v_updated text;
  v_anchor text := '  IF v_has_any_schedule THEN';
  v_guard text := '  IF NOT v_has_any_schedule THEN
    RAISE EXCEPTION ''Talent belum mengatur jadwal ketersediaan.'';
  END IF;

  IF v_has_any_schedule THEN';
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'public.create_booking(uuid,text,public.booking_mode_type,timestamp with time zone,numeric,text,text)'::regprocedure
  ) INTO v_definition;

  IF v_definition IS NULL OR position(v_anchor IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Could not find the expected Talent availability guard in create_booking';
  END IF;

  v_updated := replace(v_definition, v_anchor, v_guard);

  IF v_updated = v_definition
     OR position('IF NOT v_has_any_schedule THEN' IN v_updated) = 0
     OR position('Talent belum mengatur jadwal ketersediaan.' IN v_updated) = 0 THEN
    RAISE EXCEPTION 'Could not safely enforce explicit Talent availability';
  END IF;

  EXECUTE v_updated;
END;
$migration$;
