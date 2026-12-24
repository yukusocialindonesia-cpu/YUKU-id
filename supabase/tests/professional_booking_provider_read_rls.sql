-- Contract test for Professional provider read access on the shared booking aggregate.
-- The provider may read only rows whose immutable provider snapshot matches auth.uid().
DO $$
DECLARE
  v_booking_qual text;
  v_payment_qual text;
BEGIN
  SELECT qual INTO v_booking_qual
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'bookings'
    AND policyname = 'bookings_select_parties_or_admin';

  IF v_booking_qual IS NULL
     OR position('professional_provider_user_id_snapshot' IN v_booking_qual) = 0
     OR position('professional_service' IN v_booking_qual) = 0
     OR position('customer_id' IN v_booking_qual) = 0
     OR position('talent_id' IN v_booking_qual) = 0 THEN
    RAISE EXCEPTION
      'FAIL: booking SELECT policy must preserve Activity parties and add the Professional provider snapshot: %',
      v_booking_qual;
  END IF;

  SELECT qual INTO v_payment_qual
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'payments'
    AND policyname = 'payments_select_parties_or_admin';

  IF v_payment_qual IS NULL
     OR position('professional_provider_user_id_snapshot' IN v_payment_qual) = 0
     OR position('professional_service' IN v_payment_qual) = 0
     OR position('customer_id' IN v_payment_qual) = 0
     OR position('talent_id' IN v_payment_qual) = 0
     OR position('has_admin_permission' IN v_payment_qual) = 0 THEN
    RAISE EXCEPTION
      'FAIL: payment SELECT policy must preserve existing parties/Finance Admin and add the Professional provider snapshot: %',
      v_payment_qual;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('bookings', 'payments')
      AND permissive = 'PERMISSIVE'
      AND cmd IN ('INSERT', 'UPDATE', 'ALL')
  ) THEN
    RAISE EXCEPTION
      'FAIL: this read-access migration must not introduce direct booking/payment mutation policies';
  END IF;

  RAISE NOTICE 'PASS: Professional provider booking/payment read RLS contract';
END;
$$;
