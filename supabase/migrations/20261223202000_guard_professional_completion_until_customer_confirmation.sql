-- Fail closed: professional bookings cannot enter the legacy completed state
-- until a provider-identity-aware completion request + customer confirmation
-- lifecycle is implemented. The legacy escrow worker releases completed rows.
-- Existing activity completion behavior is deliberately untouched.

CREATE OR REPLACE FUNCTION public.guard_professional_booking_completion_disabled()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.booking_kind = 'professional_service'
     AND NEW.status = 'completed'::public.booking_status_type THEN
    RAISE EXCEPTION
      'Penyelesaian jasa profesional belum tersedia: konfirmasi customer dan alur escrow khusus belum diaktifkan.'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_professional_booking_completion_disabled()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_professional_booking_completion_disabled
  ON public.bookings;

CREATE TRIGGER trg_guard_professional_booking_completion_disabled
BEFORE INSERT OR UPDATE OF booking_kind, status
ON public.bookings
FOR EACH ROW
WHEN (
  NEW.booking_kind = 'professional_service'
  AND NEW.status = 'completed'::public.booking_status_type
)
EXECUTE FUNCTION public.guard_professional_booking_completion_disabled();

COMMENT ON FUNCTION public.guard_professional_booking_completion_disabled() IS
  'Fail-closed release protection: professional bookings cannot enter completed until an authenticated provider completion request and explicit customer confirmation lifecycle is implemented. Activity bookings are unaffected.';
