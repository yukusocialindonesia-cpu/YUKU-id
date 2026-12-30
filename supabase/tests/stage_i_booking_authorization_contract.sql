-- Stage I: booking authorization contract checks for a clean, unseeded database.
-- Booking mutations must use actor-validated RPCs; no client UPDATE policy may
-- allow customers or talents to change financial/booking state directly.
DO $$
DECLARE
  v_select_qual text;
  v_messages_qual text;
  v_history_qual text;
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

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='bookings'
      AND permissive = 'PERMISSIVE' AND cmd IN ('UPDATE', 'ALL')
  ) THEN
    RAISE EXCEPTION 'FAIL: direct booking UPDATE policy exists; mutations must use guarded RPCs. Policies: %', (SELECT string_agg(policyname || ':' || cmd, ', ') FROM pg_policies WHERE schemaname='public' AND tablename='bookings' AND cmd IN ('UPDATE', 'ALL'));
  END IF;

  IF to_regprocedure('public.talent_confirm_booking(uuid)') IS NULL
     OR to_regprocedure('public.talent_start_booking(uuid)') IS NULL THEN
    RAISE EXCEPTION 'FAIL: guarded Talent booking RPCs are missing';
  END IF;

  IF has_function_privilege('anon', 'public.talent_confirm_booking(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.talent_start_booking(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.talent_confirm_booking(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.talent_start_booking(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: guarded booking RPC execute grants are not scoped to authenticated users';
  END IF;

  IF to_regprocedure('public.request_customer_cancellation(uuid,text)') IS NULL
     OR to_regprocedure('public.request_talent_cancellation(uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'FAIL: guarded Customer/Talent cancellation RPCs are missing';
  END IF;

  IF has_function_privilege('anon', 'public.request_customer_cancellation(uuid,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.request_talent_cancellation(uuid,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.request_customer_cancellation(uuid,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.request_talent_cancellation(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: cancellation RPC execute grants are not scoped to authenticated users';
  END IF;

  -- Regression guard: a Talent must not cancel through the ordinary flow once
  -- the reserved session has started; post-start cases go through incident review.
  IF to_regprocedure('public.request_talent_cancellation(uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'FAIL: Talent cancellation RPC is missing';
  END IF;
  IF position(
    'v_booking.start_time <= now()'
    IN lower(pg_get_functiondef('public.request_talent_cancellation(uuid,text)'::regprocedure))
  ) = 0 THEN
    RAISE EXCEPTION 'FAIL: Talent cancellation RPC must reject cancellation at/after session start';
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

  RAISE NOTICE 'PASS: booking customer/talent authorization contract';
END;
$$;
