-- Keep Professional Service payments disabled at the database boundary until
-- its booking, escrow, refund, dispute and payout lifecycle is fully integrated.
-- Activity payment behavior is unchanged.
BEGIN;

CREATE OR REPLACE FUNCTION public.guard_activity_only_booking_payment_path()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking_kind text;
BEGIN
  IF TG_TABLE_NAME = 'bookings' THEN
    IF TG_OP = 'UPDATE'
       AND NEW.booking_kind IS DISTINCT FROM OLD.booking_kind THEN
      RAISE EXCEPTION 'Jenis booking tidak dapat diubah setelah dibuat.';
    END IF;

    IF NEW.booking_kind IS DISTINCT FROM 'activity'
       AND NEW.payment_route IS NOT NULL THEN
      RAISE EXCEPTION 'Pembayaran Jasa Profesional belum tersedia.';
    END IF;

    RETURN NEW;
  END IF;

  SELECT b.booking_kind
    INTO v_booking_kind
  FROM public.bookings AS b
  WHERE b.id = NEW.booking_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking tidak ditemukan.';
  END IF;

  IF v_booking_kind IS DISTINCT FROM 'activity' THEN
    RAISE EXCEPTION 'Jalur pembayaran Jasa Profesional belum tersedia.';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_activity_only_booking_payment_path()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_activity_only_booking_payment_route ON public.bookings;
CREATE TRIGGER trg_guard_activity_only_booking_payment_route
BEFORE INSERT OR UPDATE OF booking_kind, payment_route
ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.guard_activity_only_booking_payment_path();

DROP TRIGGER IF EXISTS trg_guard_activity_only_payment_rows ON public.payments;
CREATE TRIGGER trg_guard_activity_only_payment_rows
BEFORE INSERT OR UPDATE
ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.guard_activity_only_booking_payment_path();

DROP TRIGGER IF EXISTS trg_guard_activity_only_qris_submissions ON public.qris_payment_submissions;
CREATE TRIGGER trg_guard_activity_only_qris_submissions
BEFORE INSERT OR UPDATE
ON public.qris_payment_submissions
FOR EACH ROW
EXECUTE FUNCTION public.guard_activity_only_booking_payment_path();

DROP TRIGGER IF EXISTS trg_guard_activity_only_bank_transfer_submissions ON public.bank_transfer_submissions;
CREATE TRIGGER trg_guard_activity_only_bank_transfer_submissions
BEFORE INSERT OR UPDATE
ON public.bank_transfer_submissions
FOR EACH ROW
EXECUTE FUNCTION public.guard_activity_only_booking_payment_path();

COMMIT;
