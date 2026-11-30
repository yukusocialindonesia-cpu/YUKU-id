-- A confirmed session may only be started shortly before or during its reserved window.
CREATE OR REPLACE FUNCTION public.enforce_booking_session_start_window()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status = 'in_progress'::public.booking_status_type
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF now() < NEW.start_time - interval '15 minutes' THEN
      RAISE EXCEPTION 'Sesi hanya dapat dimulai maksimal 15 menit sebelum jadwal booking.';
    END IF;

    IF now() >= NEW.end_time THEN
      RAISE EXCEPTION 'Waktu booking telah berakhir. Sesi tidak dapat dimulai.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_enforce_booking_session_start_window ON public.bookings;
CREATE TRIGGER trg_enforce_booking_session_start_window
BEFORE UPDATE OF status ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.enforce_booking_session_start_window();

REVOKE ALL ON FUNCTION public.enforce_booking_session_start_window() FROM PUBLIC;
