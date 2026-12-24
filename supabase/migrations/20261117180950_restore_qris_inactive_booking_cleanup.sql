-- Reconstruct a Production-owned QRIS cleanup trigger that predates the
-- timestamped history but is required by 20261117221626's EXECUTE revocation.
-- Its body is copied from pg_get_functiondef() on Production (2026-12-25).
CREATE OR REPLACE FUNCTION public.close_qris_submissions_on_booking_inactive()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status IN (
    'cancelled_by_customer'::public.booking_status_type,
    'cancelled_by_talent'::public.booking_status_type,
    'refunded'::public.booking_status_type,
    'expired'::public.booking_status_type
  )
  AND OLD.status IS DISTINCT FROM NEW.status
  THEN
    DELETE FROM public.qris_payment_submissions
    WHERE booking_id = NEW.id
      AND status = 'pending_review';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_close_qris_submissions_on_booking_inactive ON public.bookings;
CREATE TRIGGER trg_close_qris_submissions_on_booking_inactive
  AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.close_qris_submissions_on_booking_inactive();
