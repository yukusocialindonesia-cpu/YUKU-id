-- Restore Talent-city timezone validation after later Activity/Professional
-- trigger-isolation migrations replaced the timezone-aware trigger body.
-- This is intentionally idempotent: it repairs old Production definitions and
-- leaves already-correct definitions unchanged.
DO $migration$
DECLARE
  v_definition text;
  v_updated text;
  v_old text;
  v_new text;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'public.create_booking(uuid,text,public.booking_mode_type,timestamp with time zone,numeric,text,text)'::regprocedure
  ) INTO v_definition;

  v_updated := v_definition;
  IF position('public.indonesia_timezone_for_city(v_profile.city)' in v_updated) = 0 THEN
    v_updated := replace(
      v_updated,
      '  -- Availability rows are interpreted in Indonesia Western Time (Asia/Jakarta).',
      '  IF public.indonesia_timezone_for_city(v_profile.city) IS NULL THEN' || chr(10) ||
      '    RAISE EXCEPTION ''Talent harus memilih kabupaten/kota layanan Indonesia yang valid sebelum menerima booking.'';' || chr(10) ||
      '  END IF;' || chr(10) || chr(10) ||
      '  -- Availability rows are interpreted in the Talent service timezone.'
    );
    v_updated := replace(
      v_updated,
      'AT TIME ZONE ''Asia/Jakarta''',
      'AT TIME ZONE public.indonesia_timezone_for_city(v_profile.city)'
    );
    IF position('public.indonesia_timezone_for_city(v_profile.city)' in v_updated) = 0
       OR position('AT TIME ZONE ''Asia/Jakarta''' in v_updated) > 0 THEN
      RAISE EXCEPTION 'Could not safely restore create_booking Talent timezone logic';
    END IF;
    EXECUTE v_updated;
  END IF;

  SELECT pg_catalog.pg_get_functiondef(
    'public.enforce_talent_booking_availability()'::regprocedure
  ) INTO v_definition;

  v_updated := v_definition;
  IF position('public.indonesia_timezone_for_city(tp.city)' in v_updated) = 0 THEN
    v_old := 'DECLARE' || chr(10) || '  v_start_local TIMESTAMP;';
    v_new := 'DECLARE' || chr(10) || '  v_timezone text;' || chr(10) || '  v_start_local TIMESTAMP;';
    v_updated := replace(v_updated, v_old, v_new);

    v_old := '  v_start_local := NEW.start_time AT TIME ZONE ''Asia/Jakarta'';';
    v_new := '  SELECT public.indonesia_timezone_for_city(tp.city)' ||
      ' INTO v_timezone FROM public.talent_profiles tp WHERE tp.id = NEW.talent_id;' || chr(10) ||
      '  IF v_timezone IS NULL THEN' || chr(10) ||
      '    RAISE EXCEPTION ''Lokasi layanan Talent belum memiliki zona waktu Indonesia yang valid.'';' || chr(10) ||
      '  END IF;' || chr(10) ||
      '  v_start_local := NEW.start_time AT TIME ZONE v_timezone;';
    v_updated := replace(v_updated, v_old, v_new);
    v_updated := replace(
      v_updated,
      '  v_end_local := NEW.end_time AT TIME ZONE ''Asia/Jakarta'';',
      '  v_end_local := NEW.end_time AT TIME ZONE v_timezone;'
    );

    IF position('v_timezone text;' in v_updated) = 0
       OR position('public.indonesia_timezone_for_city(tp.city)' in v_updated) = 0
       OR position('NEW.start_time AT TIME ZONE v_timezone' in v_updated) = 0
       OR position('NEW.end_time AT TIME ZONE v_timezone' in v_updated) = 0
       OR position('v_timezone IS NULL' in v_updated) = 0 THEN
      RAISE EXCEPTION 'Could not safely restore Talent booking availability timezone logic';
    END IF;
    EXECUTE v_updated;
  END IF;
END;
$migration$;
