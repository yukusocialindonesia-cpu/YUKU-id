-- Restore Talent-city timezone validation after later Activity/Professional
-- trigger-isolation migrations replaced the timezone-aware trigger body.
-- Preserve Activity's established open-booking fallback when no availability
-- rows are configured; validate local wall-clock times only when a schedule exists.
DO $migration$
DECLARE
  v_definition text;
  v_updated text;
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
END;
$migration$;

CREATE OR REPLACE FUNCTION public.enforce_talent_booking_availability()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_timezone text;
  v_start_local timestamp;
  v_end_local timestamp;
  v_has_any_schedule boolean;
  v_has_specific_schedule boolean;
BEGIN
  -- Professional bookings use their separate private schedule ledger.
  IF NEW.booking_kind = 'professional_service' THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.talent_availability ta
    WHERE ta.talent_id = NEW.talent_id
  ) INTO v_has_any_schedule;

  -- Keep established Activity behavior: no schedule rows means open booking.
  IF NOT v_has_any_schedule THEN
    RETURN NEW;
  END IF;

  SELECT public.indonesia_timezone_for_city(tp.city)
    INTO v_timezone
  FROM public.talent_profiles tp
  WHERE tp.id = NEW.talent_id;

  IF v_timezone IS NULL THEN
    RAISE EXCEPTION 'Lokasi layanan Talent belum memiliki zona waktu Indonesia yang valid.';
  END IF;

  v_start_local := NEW.start_time AT TIME ZONE v_timezone;
  v_end_local := NEW.end_time AT TIME ZONE v_timezone;

  IF v_start_local::date <> v_end_local::date THEN
    RAISE EXCEPTION 'Booking tidak dapat melewati tengah malam karena jadwal Talent menggunakan slot harian.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.talent_availability ta
    WHERE ta.talent_id = NEW.talent_id
      AND ta.specific_date = v_start_local::date
  ) INTO v_has_specific_schedule;

  IF v_has_specific_schedule THEN
    IF EXISTS (
      SELECT 1
      FROM public.talent_availability ta
      WHERE ta.talent_id = NEW.talent_id
        AND ta.specific_date = v_start_local::date
        AND ta.is_available IS FALSE
        AND v_start_local::time < ta.end_time
        AND v_end_local::time > ta.start_time
    ) THEN
      RAISE EXCEPTION 'Talent menandai waktu ini tidak tersedia.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.talent_availability ta
      WHERE ta.talent_id = NEW.talent_id
        AND ta.specific_date = v_start_local::date
        AND ta.is_available IS TRUE
        AND ta.start_time <= v_start_local::time
        AND ta.end_time >= v_end_local::time
    ) THEN
      RAISE EXCEPTION 'Waktu booking berada di luar jadwal khusus Talent.';
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1
      FROM public.talent_availability ta
      WHERE ta.talent_id = NEW.talent_id
        AND ta.specific_date IS NULL
        AND ta.day_of_week = EXTRACT(DOW FROM v_start_local)::integer
        AND ta.is_available IS FALSE
        AND v_start_local::time < ta.end_time
        AND v_end_local::time > ta.start_time
    ) THEN
      RAISE EXCEPTION 'Talent menandai waktu rutin ini tidak tersedia.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.talent_availability ta
      WHERE ta.talent_id = NEW.talent_id
        AND ta.specific_date IS NULL
        AND ta.day_of_week = EXTRACT(DOW FROM v_start_local)::integer
        AND ta.is_available IS TRUE
        AND ta.start_time <= v_start_local::time
        AND ta.end_time >= v_end_local::time
    ) THEN
      RAISE EXCEPTION 'Waktu booking berada di luar jadwal rutin Talent.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
