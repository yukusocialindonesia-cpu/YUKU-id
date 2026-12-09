-- Remove non-unique B-tree indexes exactly duplicated by unique constraints.
-- The unique indexes remain in place and continue to enforce uniqueness.
DROP INDEX IF EXISTS public.idx_payments_booking_id;
DROP INDEX IF EXISTS public.idx_payments_provider_charge_id;
DROP INDEX IF EXISTS public.idx_payments_idempotency;
DROP INDEX IF EXISTS public.idx_commission_records_booking;
DROP INDEX IF EXISTS public.idx_referral_relationships_referee;
