-- Preserve completed Customer cancellation cases and their booking history
-- when a Customer/Talent account is permanently removed.
-- The historical case and booking rows intentionally retain their original
-- actor UUIDs as audit references; this migration removes only the blanket
-- preflight rejection. Active bookings, unsettled payments/refunds, disputes,
-- payouts, referral liabilities, and audit-log protections remain unchanged.

DO $migration$
DECLARE
  v_definition text;
  v_updated text;
  v_guard text := $guard$  -- Preserve the complete cancellation/refund decision trail for both Customer and Talent.
  -- Any linked case requires manual retention review before account cleanup.
  IF EXISTS (
    SELECT 1
    FROM public.customer_cancellation_cases cc
    LEFT JOIN public.bookings b ON b.id = cc.booking_id
    WHERE cc.customer_id = ANY(v_current_ids)
       OR b.talent_id = ANY(v_current_ids)
  ) THEN
    RAISE EXCEPTION 'Pembersihan dibatalkan: masih ada riwayat kasus pembatalan yang harus dipertahankan dan ditinjau manual.';
  END IF;

$guard$;
BEGIN
  SELECT pg_get_functiondef('public.purge_customer_talent_account(uuid,uuid)'::regprocedure)
  INTO v_definition;

  v_updated := replace(v_definition, v_guard, '');

  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'Expected cancellation-history guard was not found; migration stopped without changing the function.';
  END IF;

  EXECUTE v_updated;
END;
$migration$;
