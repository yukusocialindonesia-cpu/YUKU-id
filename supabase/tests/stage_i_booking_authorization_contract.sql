-- Stage I: booking authorization contract checks for a clean, unseeded database.
-- These catalog assertions validate the customer/talent ownership boundaries
-- without requiring seeded auth.users or touching production data.
DO $$
DECLARE
  v_select_qual text;
  v_update_qual text;
  v_update_check text;
  v_messages_qual text;
  v_history_qual text;
  v_booking_definition text;
  v_service_booking_definition text;
  v_booking_oid oid;
  v_service_booking_oid oid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'bookings' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'FAIL: RLS is not enabled on public.bookings';
  END IF;

  SELECT qual INTO v_select_qual
  FROM pg_policies
  WHERE schemaname='public' AND tablename='bookings'
    AND policyname='bookings_select_parties_or_admin';

  IF v_select_qual IS NULL
     OR position('customer_id' in v_select_qual)=0
     OR position('talent_id' in v_select_qual)=0
     OR position('auth.uid()' in v_select_qual)=0 THEN
    RAISE EXCEPTION 'FAIL: booking SELECT policy does not bind access to customer/talent identity: %', v_select_qual;
  END IF;

  SELECT qual, with_check INTO v_update_qual, v_update_check
  FROM pg_policies
  WHERE schemaname='public' AND tablename='bookings'
    AND policyname='bookings_update_parties_or_admin';

  IF v_update_qual IS NULL OR v_update_check IS NULL
     OR position('customer_id' in v_update_qual)=0
     OR position('talent_id' in v_update_qual)=0
     OR position('customer_id' in v_update_check)=0
     OR position('talent_id' in v_update_check)=0 THEN
    RAISE EXCEPTION 'FAIL: booking UPDATE policy does not enforce ownership in USING and WITH CHECK';
  END IF;

  SELECT qual INTO v_messages_qual
  FROM pg_policies
  WHERE schemaname='public' AND tablename='booking_messages'
    AND policyname='booking_messages_select_participants';

  IF v_messages_qual IS NULL
     OR position('customer_id' in v_messages_qual)=0
     OR position('talent_id' in v_messages_qual)=0 THEN
    RAISE EXCEPTION 'FAIL: booking message reads are not limited to booking participants';
  END IF;

  SELECT qual INTO v_history_qual
  FROM pg_policies
  WHERE schemaname='public' AND tablename='booking_status_history'
    AND policyname='status_history_select_parties_or_admin';

  IF v_history_qual IS NULL
     OR position('customer_id' in v_history_qual)=0
     OR position('talent_id' in v_history_qual)=0 THEN
    RAISE EXCEPTION 'FAIL: booking status history reads are not limited to booking participants';
  END IF;


  -- Booking creation must authorize by Customer profile ownership, not primary role.
  v_booking_definition := pg_get_functiondef(
    'public.create_booking(uuid,text,public.booking_mode_type,timestamp with time zone,numeric,text,text)'::regprocedure
  );

  IF position('public.customer_profiles' IN v_booking_definition) = 0 THEN
    RAISE EXCEPTION 'FAIL: booking actor must be authorized through customer_profiles';
  END IF;
  IF position('v_customer.role' IN v_booking_definition) > 0 THEN
    RAISE EXCEPTION 'FAIL: legacy primary users.role must not gate Customer booking';
  END IF;
  IF position('v_customer.account_status' IN v_booking_definition) = 0
     OR position('v_customer.is_verified_18' IN v_booking_definition) = 0
     OR position('user_identities' IN v_booking_definition) = 0
     OR position('ktp_verification_status' IN v_booking_definition) = 0
     OR position('is_talent_publicly_visible' IN v_booking_definition) = 0
     OR position('Self booking is not allowed' IN v_booking_definition) = 0
     OR position('payment_checkout' IN v_booking_definition) = 0 THEN
    RAISE EXCEPTION 'FAIL: a required booking eligibility or payment guard was lost';
  END IF;
  IF position('SECURITY DEFINER' IN v_booking_definition) = 0
     OR position('SET search_path TO' IN v_booking_definition) = 0 THEN
    RAISE EXCEPTION 'FAIL: booking RPC security execution settings changed unexpectedly';
  END IF;

  v_service_booking_definition := pg_get_functiondef(
    'public.create_booking_for_service(uuid,public.booking_mode_type,timestamp with time zone,numeric,text,text)'::regprocedure
  );
  IF position('public.create_booking(' IN v_service_booking_definition) = 0 THEN
    RAISE EXCEPTION 'FAIL: service booking RPC must delegate to the guarded create_booking RPC';
  END IF;

  v_booking_oid := to_regprocedure(
    'public.create_booking(uuid,text,public.booking_mode_type,timestamp with time zone,numeric,text,text)'
  );
  v_service_booking_oid := to_regprocedure(
    'public.create_booking_for_service(uuid,public.booking_mode_type,timestamp with time zone,numeric,text,text)'
  );
  IF v_booking_oid IS NULL OR v_service_booking_oid IS NULL
     OR has_function_privilege('anon', v_booking_oid, 'EXECUTE')
     OR has_function_privilege('anon', v_service_booking_oid, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', v_booking_oid, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', v_service_booking_oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: booking RPC execute grants must be authenticated-only';
  END IF;

  RAISE NOTICE 'PASS: booking customer/talent and multi-profile authorization contract';
END;
$$;
