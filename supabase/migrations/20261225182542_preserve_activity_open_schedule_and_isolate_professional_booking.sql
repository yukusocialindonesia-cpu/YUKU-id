-- Keep Activity bookings open when a Talent has not configured availability.
-- Professional bookings use their separate schedule ledger and must bypass this
-- Activity-only trigger.
CREATE OR REPLACE FUNCTION public.enforce_talent_booking_availability()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_start_local TIMESTAMP;
  v_end_local TIMESTAMP;
  v_has_any_schedule BOOLEAN;
  v_has_specific_schedule BOOLEAN;
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN
    RETURN NEW;
  END IF;

  v_start_local := NEW.start_time AT TIME ZONE 'Asia/Jakarta';
  v_end_local := NEW.end_time AT TIME ZONE 'Asia/Jakarta';

  IF v_start_local::DATE <> v_end_local::DATE THEN
    RAISE EXCEPTION 'Booking tidak dapat melewati tengah malam karena jadwal Talent menggunakan slot harian.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.talent_availability ta
    WHERE ta.talent_id = NEW.talent_id
  ) INTO v_has_any_schedule;

  IF NOT v_has_any_schedule THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.talent_availability ta
    WHERE ta.talent_id = NEW.talent_id
      AND ta.specific_date = v_start_local::DATE
  ) INTO v_has_specific_schedule;

  IF v_has_specific_schedule THEN
    IF EXISTS (
      SELECT 1 FROM public.talent_availability ta
      WHERE ta.talent_id = NEW.talent_id
        AND ta.specific_date = v_start_local::DATE
        AND ta.is_available IS FALSE
        AND v_start_local::TIME < ta.end_time
        AND v_end_local::TIME > ta.start_time
    ) THEN
      RAISE EXCEPTION 'Talent menandai waktu ini tidak tersedia.';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.talent_availability ta
      WHERE ta.talent_id = NEW.talent_id
        AND ta.specific_date = v_start_local::DATE
        AND ta.is_available IS TRUE
        AND ta.start_time <= v_start_local::TIME
        AND ta.end_time >= v_end_local::TIME
    ) THEN
      RAISE EXCEPTION 'Waktu booking berada di luar jadwal khusus Talent.';
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM public.talent_availability ta
      WHERE ta.talent_id = NEW.talent_id
        AND ta.specific_date IS NULL
        AND ta.day_of_week = EXTRACT(DOW FROM v_start_local)::INTEGER
        AND ta.is_available IS FALSE
        AND v_start_local::TIME < ta.end_time
        AND v_end_local::TIME > ta.start_time
    ) THEN
      RAISE EXCEPTION 'Talent menandai waktu rutin ini tidak tersedia.';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.talent_availability ta
      WHERE ta.talent_id = NEW.talent_id
        AND ta.specific_date IS NULL
        AND ta.day_of_week = EXTRACT(DOW FROM v_start_local)::INTEGER
        AND ta.is_available IS TRUE
        AND ta.start_time <= v_start_local::TIME
        AND ta.end_time >= v_end_local::TIME
    ) THEN
      RAISE EXCEPTION 'Waktu booking berada di luar jadwal rutin Talent.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
