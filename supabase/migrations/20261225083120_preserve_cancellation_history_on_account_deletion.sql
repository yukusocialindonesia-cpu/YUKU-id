-- Keep cancellation/refund history and dependent financial records intact.
DO $migration$
BEGIN
  IF to_regprocedure('public.purge_customer_talent_account(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Account cleanup function is missing; cannot validate deletion safety.';
  END IF;
END;
$migration$;