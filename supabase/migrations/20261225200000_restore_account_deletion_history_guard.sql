-- Validate that Super Admin account removal is a retention-safe tombstone.
-- Historical booking, payment, refund, and cancellation rows must remain intact.
DO $verify$
DECLARE
  v_definition text;
BEGIN
  IF to_regprocedure('public.purge_customer_talent_account(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Account cleanup function is missing; cannot validate deletion safety.';
  END IF;

  SELECT pg_get_functiondef('public.purge_customer_talent_account(uuid,uuid)'::regprocedure)
    INTO v_definition;

  IF position('UPDATE public.users' in v_definition) = 0
     OR position('UPDATE public.customer_profiles' in v_definition) = 0
     OR position('UPDATE public.talent_profiles' in v_definition) = 0
     OR position('history_preserved' in v_definition) = 0 THEN
    RAISE EXCEPTION 'Account cleanup is not using the expected retention-safe tombstone flow.';
  END IF;

  IF position('DELETE FROM public.bookings' in v_definition) > 0
     OR position('DELETE FROM public.payments' in v_definition) > 0
     OR position('DELETE FROM public.customer_cancellation_cases' in v_definition) > 0
     OR position('DELETE FROM public.refunds' in v_definition) > 0 THEN
    RAISE EXCEPTION 'Account cleanup must not delete financial or cancellation history.';
  END IF;
END;
$verify$;
