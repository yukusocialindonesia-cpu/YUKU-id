-- Require a Talent-configured availability window for every new booking.
-- Date-specific entries override weekly entries; unavailable ranges always block.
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
  v_start_local := NEW.start_time AT TIME ZONE 'Asia/Jakarta';
  v_end_local := NEW.end_time AT TIME ZONE 'Asia/Jakarta';

  IF v_start_local::DATE <> v_end_local::DATE THEN
    RAISE EXCEPTION 'Booking tidak dapat melewati tengah malam karena jadwal Talent menggunakan slot harian.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.talent_availability ta
    WHERE ta.talent_id = NEW.talent_id
  ) INTO v_has_any_schedule;

  IF NOT v_has_any_schedule THEN
    RAISE EXCEPTION 'Talent belum mengatur jadwal ketersediaan.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.talent_availability ta
    WHERE ta.talent_id = NEW.talent_id
      AND ta.specific_date = v_start_local::DATE
  ) INTO v_has_specific_schedule;

  IF v_has_specific_schedule THEN
    IF EXISTS (
      SELECT 1
      FROM public.talent_availability ta
      WHERE ta.talent_id = NEW.talent_id
        AND ta.specific_date = v_start_local::DATE
        AND ta.is_available IS FALSE
        AND v_start_local::TIME < ta.end_time
        AND v_end_local::TIME > ta.start_time
    ) THEN
      RAISE EXCEPTION 'Talent menandai waktu ini tidak tersedia.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.talent_availability ta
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
      SELECT 1
      FROM public.talent_availability ta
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
      SELECT 1
      FROM public.talent_availability ta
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

DROP TRIGGER IF EXISTS trg_enforce_talent_booking_availability ON public.bookings;
CREATE TRIGGER trg_enforce_talent_booking_availability
BEFORE INSERT ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.enforce_talent_booking_availability();

REVOKE ALL ON FUNCTION public.enforce_talent_booking_availability() FROM PUBLIC;
