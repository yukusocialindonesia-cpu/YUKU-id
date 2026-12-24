-- Refund records are a separate financial path from booking status and payment rows.
-- Keep legacy Activity refunds unchanged; reject all Professional refund mutations
-- until a dedicated Professional refund/escrow lifecycle is released.
BEGIN;

CREATE OR REPLACE FUNCTION public.guard_activity_only_refund_path()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking_id uuid;
  v_booking_kind text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_booking_id := OLD.booking_id;
  ELSE
    v_booking_id := NEW.booking_id;
  END IF;

  SELECT b.booking_kind
    INTO v_booking_kind
  FROM public.bookings AS b
  WHERE b.id = v_booking_id;

  IF NOT FOUND THEN
    -- Permit cleanup of an orphaned refund row on DELETE; never create/update
    -- a refund without a resolvable booking.
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Booking refund tidak ditemukan.';
  END IF;

  IF v_booking_kind IS DISTINCT FROM 'activity' THEN
    RAISE EXCEPTION 'Jalur refund Jasa Profesional belum tersedia.';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_activity_only_refund_path()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_activity_only_refund_rows ON public.refunds;
CREATE TRIGGER trg_guard_activity_only_refund_rows
BEFORE INSERT OR UPDATE OR DELETE
ON public.refunds
FOR EACH ROW
EXECUTE FUNCTION public.guard_activity_only_refund_path();

COMMENT ON FUNCTION public.guard_activity_only_refund_path() IS
  'Fail-closed guard for Professional refund rows. Activity refund behavior remains unchanged until Professional refund and escrow lifecycle is released.';

COMMIT;
