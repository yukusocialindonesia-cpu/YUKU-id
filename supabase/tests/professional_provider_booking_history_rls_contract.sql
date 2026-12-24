-- Contract for least-privilege Professional provider booking history SELECT access.
DO $test$
DECLARE
  v_using text;
  v_cmd text;
  v_roles name[];
  v_permissive text;
  v_guard boolean;
BEGIN
  SELECT qual, cmd, permissive, roles
    INTO v_using, v_cmd, v_permissive, v_roles
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'bookings'
    AND policyname = 'bookings_select_parties_or_admin';

  IF v_using IS NULL THEN
    RAISE EXCEPTION 'Bookings participant SELECT policy is missing.';
  END IF;

  IF v_cmd <> 'SELECT' OR v_permissive <> 'PERMISSIVE' THEN
    RAISE EXCEPTION 'Bookings participant policy must remain a permissive SELECT policy.';
  END IF;

  IF NOT ('authenticated'::name = ANY(v_roles)) OR 'public'::name = ANY(v_roles) THEN
    RAISE EXCEPTION 'Bookings participant SELECT policy must target authenticated users only.';
  END IF;

  IF position('customer_id' IN v_using) = 0
     OR position('talent_id' IN v_using) = 0
     OR position('professional_provider_user_id_snapshot' IN v_using) = 0
     OR position('booking_kind' IN v_using) = 0
     OR position('professional_service' IN v_using) = 0
     OR position('is_super_admin' IN v_using) = 0 THEN
    RAISE EXCEPTION 'Bookings SELECT policy must preserve Customer, legacy Talent, Admin, and scoped Professional provider access.';
  END IF;

  IF v_using NOT LIKE '%professional_provider_user_id_snapshot%'
     OR v_using NOT LIKE '%booking_kind%' THEN
    RAISE EXCEPTION 'Professional provider access must be tied to the booking discriminator and immutable provider snapshot.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM pg_policy
    WHERE polrelid = 'public.bookings'::regclass
      AND polname = 'account_status_active_guard'
      AND NOT polpermissive
      AND polcmd IN ('*', 'r')
  ) INTO v_guard;

  IF NOT v_guard THEN
    RAISE EXCEPTION 'The restrictive active-account guard must remain enabled on bookings.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.bookings'::regclass
      AND tgname = 'trg_guard_professional_booking_creation_disabled'
      AND tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Professional booking creation must remain fail-closed.';
  END IF;
END;
$test$;
