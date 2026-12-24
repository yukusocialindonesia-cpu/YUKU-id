-- Existing Activity status transitions must not operate on Professional bookings.
-- Professional completion/acceptance remains isolated until its dedicated lifecycle
-- is connected to shared escrow, cancellation and refund consumers.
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

    IF NEW.booking_kind IS DISTINCT FROM 'activity' THEN
      IF NEW.payment_route IS NOT NULL THEN
        RAISE EXCEPTION 'Pembayaran Jasa Profesional belum tersedia.';
      END IF;

      IF TG_OP = 'UPDATE'
         AND NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'Perubahan status Jasa Profesional belum tersedia melalui alur booking Aktivitas.';
      END IF;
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

DROP TRIGGER IF EXISTS trg_guard_activity_only_booking_payment_route ON public.bookings;
CREATE TRIGGER trg_guard_activity_only_booking_payment_route
BEFORE INSERT OR UPDATE OF booking_kind, payment_route, status
ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.guard_activity_only_booking_payment_path();

COMMIT;
