-- Professional reviews remain disabled until the dedicated completion/acceptance
-- lifecycle and provider review model are released. Preserve Activity review rules.
BEGIN;

CREATE OR REPLACE FUNCTION public.validate_review_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking record;
BEGIN
  SELECT b.id, b.booking_kind, b.customer_id, b.talent_id, b.status
    INTO v_booking
  FROM public.bookings AS b
  WHERE b.id = NEW.booking_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking tidak ditemukan untuk ulasan ini.';
  END IF;

  IF v_booking.booking_kind IS DISTINCT FROM 'activity' THEN
    RAISE EXCEPTION 'Ulasan Jasa Profesional belum tersedia.';
  END IF;

  IF v_booking.customer_id <> NEW.customer_id
     OR v_booking.talent_id <> NEW.talent_id THEN
    RAISE EXCEPTION 'Data customer atau talent tidak cocok dengan reservasi booking.';
  END IF;

  IF v_booking.status <> 'completed' THEN
    RAISE EXCEPTION 'Ulasan hanya dapat diberikan setelah sesi booking berstatus selesai (completed).';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.validate_review_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_validate_review_insert ON public.reviews;
CREATE TRIGGER trg_validate_review_insert
BEFORE INSERT ON public.reviews
FOR EACH ROW
EXECUTE FUNCTION public.validate_review_insert();

COMMIT;
