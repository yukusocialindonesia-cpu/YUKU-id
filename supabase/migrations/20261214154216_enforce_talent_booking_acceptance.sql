-- Prevent direct RPC/API booking inserts when a Talent has turned bookings off.
-- Public discovery already hides unavailable Talent; this closes the server-side bypass.
CREATE OR REPLACE FUNCTION public.enforce_talent_booking_accepting_flag()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_accepting_bookings boolean;
BEGIN
  SELECT tp.is_accepting_bookings
    INTO v_accepting_bookings
  FROM public.talent_profiles tp
  WHERE tp.id = NEW.talent_id
  FOR SHARE;

  IF NOT FOUND OR v_accepting_bookings IS NOT TRUE THEN
    RAISE EXCEPTION 'Talent sedang tidak menerima booking.';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_talent_booking_accepting_flag()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_talent_booking_accepting_flag ON public.bookings;
CREATE TRIGGER trg_enforce_talent_booking_accepting_flag
BEFORE INSERT ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.enforce_talent_booking_accepting_flag();
