-- Allow customers to book longer sessions when the Talent's configured availability permits it.
-- The daily availability model remains the natural upper bound: sessions may not cross midnight.
-- Guard the function definition so this migration fails safely if its expected validation changes.
DO $migration$
DECLARE
  v_signature REGPROCEDURE := 'public.create_booking(uuid,text,public.booking_mode_type,timestamp with time zone,numeric,text,text)'::REGPROCEDURE;
  v_definition TEXT;
BEGIN
  v_definition := pg_get_functiondef(v_signature);

  IF position('p_duration_hours > 5' IN v_definition) > 0 THEN
    v_definition := replace(v_definition, 'p_duration_hours > 5', 'p_duration_hours > 23');
    EXECUTE v_definition;
  ELSIF position('p_duration_hours > 23' IN v_definition) > 0 THEN
    -- An earlier replayed definition already carries the intended daily limit.
    NULL;
  ELSE
    RAISE EXCEPTION 'Expected booking duration guard was not found; inspect create_booking before applying this migration.';
  END IF;
END;
$migration$;
