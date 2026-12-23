-- Professional booking creation remains disabled until the full shared lifecycle
-- (payment, escrow, customer-confirmed completion, refund/dispute, payout, and
-- all customer/provider/Admin consumers) is implemented and tested.
-- This guard also prevents reclassifying an existing professional booking as
-- activity to bypass downstream lifecycle protections. Activity bookings are unchanged.

CREATE OR REPLACE FUNCTION public.guard_professional_booking_creation_disabled()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  -- Keep INSERT and UPDATE record access separate: OLD is undefined on INSERT.
  IF NEW.booking_kind = 'professional_service' THEN
    RAISE EXCEPTION
      'Booking jasa profesional belum tersedia: alur pembayaran, escrow, penyelesaian, refund, dan payout belum lengkap.'
      USING ERRCODE = '55000';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.booking_kind = 'professional_service' THEN
      RAISE EXCEPTION
        'Booking jasa profesional belum tersedia: perubahan jenis booking tidak diizinkan.'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_professional_booking_creation_disabled()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_professional_booking_creation_disabled
  ON public.bookings;

CREATE TRIGGER trg_guard_professional_booking_creation_disabled
BEFORE INSERT OR UPDATE OF booking_kind
ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.guard_professional_booking_creation_disabled();

COMMENT ON FUNCTION public.guard_professional_booking_creation_disabled() IS
  'Fail-closed protection against direct professional booking inserts, changing a booking into professional_service, or downgrading a professional booking to activity before the complete shared lifecycle is ready. Activity bookings are unaffected.';
