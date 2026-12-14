-- Regression contract for Talent-local availability timezones.
DO $contract$
DECLARE
  v_booking_definition text;
  v_trigger_definition text;
BEGIN
  IF public.indonesia_timezone_for_city('Kabupaten Bogor') IS DISTINCT FROM 'Asia/Jakarta'
     OR public.indonesia_timezone_for_city('Bogor') IS DISTINCT FROM 'Asia/Jakarta'
     OR public.indonesia_timezone_for_city('Pontianak') IS DISTINCT FROM 'Asia/Jakarta'
     OR public.indonesia_timezone_for_city('Kabupaten Sambas') IS DISTINCT FROM 'Asia/Jakarta'
     OR public.indonesia_timezone_for_city('Palangkaraya') IS DISTINCT FROM 'Asia/Jakarta' THEN
    RAISE EXCEPTION 'WIB city mapping regression';
  END IF;

  IF public.indonesia_timezone_for_city('Denpasar') IS DISTINCT FROM 'Asia/Makassar'
     OR public.indonesia_timezone_for_city('Kabupaten Jembrana') IS DISTINCT FROM 'Asia/Makassar'
     OR public.indonesia_timezone_for_city('Banjarmasin') IS DISTINCT FROM 'Asia/Makassar'
     OR public.indonesia_timezone_for_city('Kabupaten Paser') IS DISTINCT FROM 'Asia/Makassar' THEN
    RAISE EXCEPTION 'WITA city mapping regression';
  END IF;

  IF public.indonesia_timezone_for_city('Jayapura') IS DISTINCT FROM 'Asia/Jayapura'
     OR public.indonesia_timezone_for_city('Kabupaten Jayapura') IS DISTINCT FROM 'Asia/Jayapura'
     OR public.indonesia_timezone_for_city('Ambon') IS DISTINCT FROM 'Asia/Jayapura' THEN
    RAISE EXCEPTION 'WIT city mapping regression';
  END IF;

  IF public.indonesia_timezone_for_city('Kota Tidak Dikenal') IS NOT NULL THEN
    RAISE EXCEPTION 'Unknown city must not silently default to WIB';
  END IF;

  SELECT pg_catalog.pg_get_functiondef(
    'public.create_booking(uuid,text,public.booking_mode_type,timestamp with time zone,numeric,text,text)'::regprocedure
  ) INTO v_booking_definition;

  IF position('public.indonesia_timezone_for_city(v_profile.city)' in v_booking_definition) = 0
     OR position('AT TIME ZONE ''Asia/Jakarta''' in v_booking_definition) > 0 THEN
    RAISE EXCEPTION 'create_booking does not consistently use Talent service timezone';
  END IF;

  SELECT pg_catalog.pg_get_functiondef(
    'public.enforce_talent_booking_availability()'::regprocedure
  ) INTO v_trigger_definition;

  IF position('public.indonesia_timezone_for_city(tp.city)' in v_trigger_definition) = 0
     OR position('NEW.start_time AT TIME ZONE v_timezone' in v_trigger_definition) = 0
     OR position('NEW.end_time AT TIME ZONE v_timezone' in v_trigger_definition) = 0
     OR position('v_timezone IS NULL' in v_trigger_definition) = 0
     OR position('AT TIME ZONE ''Asia/Jakarta''' in v_trigger_definition) > 0 THEN
    RAISE EXCEPTION 'Booking availability trigger does not consistently use Talent service timezone';
  END IF;
END;
$contract$;
