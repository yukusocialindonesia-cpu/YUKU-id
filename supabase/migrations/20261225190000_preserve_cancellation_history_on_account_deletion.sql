-- SAFETY CORRECTION
-- The earlier draft of this migration removed the cancellation-history guard.
-- That was unsafe because bookings and financial records depend on retained
-- Customer/Talent profile rows. Keep the guard in place until a tombstone-based
-- account removal is implemented. This migration intentionally performs no
-- database mutation.
DO $migration$
BEGIN
  IF to_regprocedure('public.purge_customer_talent_account(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Account cleanup function is missing; cannot validate deletion safety.';
  END IF;
END;
$migration$;
