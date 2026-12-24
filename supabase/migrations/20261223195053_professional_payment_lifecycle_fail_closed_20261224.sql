-- Keep the shared payments table fail-closed for Professional bookings.
-- The existing payment trigger writes Activity-only earnings and commission rows.
-- Do not allow Professional payments until the isolated financial lifecycle is ready.
BEGIN;

CREATE OR REPLACE FUNCTION public.guard_professional_payment_lifecycle_disabled()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_booking_kind text;
BEGIN
  SELECT b.booking_kind
    INTO v_booking_kind
  FROM public.bookings b
  WHERE b.id = NEW.booking_id
  FOR KEY SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking pembayaran tidak ditemukan.'
      USING ERRCODE = '23503';
  END IF;

  IF v_booking_kind = 'professional_service' THEN
    RAISE EXCEPTION
      'Pembayaran Jasa Profesional belum diaktifkan: settlement, escrow, refund, dan sengketa masih dalam tahap integrasi.'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_professional_payment_lifecycle_disabled()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_professional_payment_lifecycle_disabled
  ON public.payments;

CREATE TRIGGER trg_guard_professional_payment_lifecycle_disabled
BEFORE INSERT OR UPDATE ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.guard_professional_payment_lifecycle_disabled();

COMMENT ON FUNCTION public.guard_professional_payment_lifecycle_disabled() IS
  'Fail-closed guard: blocks all payment writes for Professional bookings until dedicated settlement, escrow, refund, and dispute accounting is deployed. Activity payment flow is unaffected.';

COMMIT;
