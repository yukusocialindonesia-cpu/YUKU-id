-- Do not let a Talent accept an escrow booking after its reserved start.
CREATE OR REPLACE FUNCTION public.enforce_talent_booking_acceptance_window()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status = 'confirmed_by_talent'::public.booking_status_type
     AND OLD.status = 'paid_held_in_escrow'::public.booking_status_type
     AND NEW.status IS DISTINCT FROM OLD.status
     AND NEW.start_time <= NOW() THEN
    RAISE EXCEPTION 'Waktu sesi sudah dimulai atau terlewat. Booking perlu ditangani melalui laporan insiden/Admin.';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_enforce_talent_booking_acceptance_window ON public.bookings;
CREATE TRIGGER trg_enforce_talent_booking_acceptance_window
BEFORE UPDATE OF status ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.enforce_talent_booking_acceptance_window();

REVOKE ALL ON FUNCTION public.enforce_talent_booking_acceptance_window() FROM PUBLIC;
