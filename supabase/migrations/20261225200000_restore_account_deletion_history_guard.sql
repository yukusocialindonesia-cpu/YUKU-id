-- Restore the deletion guard until account tombstoning can preserve every
-- booking/payment/refund FK chain. Removing this guard alone is unsafe:
-- customer_profiles is referenced by bookings, which retain payment and refund
-- history. Do not allow the generic FK-closure purge to erase those records.

DO $restore$
DECLARE
  v_definition text;
  v_marker text := $marker$  IF EXISTS (
    SELECT 1 FROM public.referral_rewards rr
    WHERE rr.referrer_id = ANY(v_current_ids)
      AND rr.status = 'pending_completion'::public.referral_reward_status_type
  ) OR EXISTS ($marker$;
  v_guard text := $guard$  -- Keep cancellation and refund history intact until a retention-safe account tombstone is implemented.
  IF EXISTS (
    SELECT 1
    FROM public.customer_cancellation_cases cc
    LEFT JOIN public.bookings b ON b.id = cc.booking_id
    WHERE cc.customer_id = ANY(v_current_ids)
       OR b.talent_id = ANY(v_current_ids)
  ) THEN
    RAISE EXCEPTION 'Pembersihan ditahan: riwayat pembatalan terhubung ke akun ini dan harus tetap utuh.';
  END IF;

$guard$;
BEGIN
  SELECT pg_get_functiondef('public.purge_customer_talent_account(uuid,uuid)'::regprocedure)
  INTO v_definition;

  IF position('riwayat pembatalan terhubung ke akun ini' in v_definition) > 0 THEN
    RETURN;
  END IF;

  IF position(v_marker in v_definition) = 0 THEN
    RAISE EXCEPTION 'Safe insertion point not found; no change applied.';
  END IF;

  v_definition := replace(v_definition, v_marker, v_guard || v_marker);
  EXECUTE v_definition;
END;
$restore$;
