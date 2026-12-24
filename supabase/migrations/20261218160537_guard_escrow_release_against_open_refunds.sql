CREATE OR REPLACE FUNCTION public.process_escrow_release()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_count integer := 0;
  v_rec record;
BEGIN
  IF session_user NOT IN ('postgres', 'supabase_admin')
     AND COALESCE(auth.jwt() ->> 'role', '') <> 'service_role'
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: pelepasan escrow hanya untuk backend tepercaya.';
  END IF;

  FOR v_rec IN
    SELECT b.id AS booking_id
    FROM public.bookings b
    WHERE b.status = 'completed'::public.booking_status_type
      AND COALESCE(b.escrow_release_scheduled_at, b.completion_confirmed_at) <= NOW()
      AND NOT EXISTS (
        SELECT 1
        FROM public.reports_complaints rc
        WHERE rc.booking_id = b.id
          AND rc.status IN (
            'open'::public.report_status_type,
            'investigating'::public.report_status_type
          )
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.refunds r
        WHERE r.booking_id = b.id
          AND r.status IN (
            'requested'::public.refund_status_type,
            'approved'::public.refund_status_type
          )
      )
      AND EXISTS (
        SELECT 1 FROM public.payments p
        WHERE p.booking_id = b.id
          AND p.payment_status = 'settled_held'::public.payment_status_type
      )
      AND EXISTS (
        SELECT 1 FROM public.talent_earnings te
        WHERE te.booking_id = b.id
          AND te.status = 'held_in_escrow'::public.talent_earning_status_type
      )
      AND EXISTS (
        SELECT 1 FROM public.commission_records cr
        WHERE cr.booking_id = b.id
      )
    FOR UPDATE OF b SKIP LOCKED
  LOOP
    UPDATE public.talent_earnings
    SET status = 'available_for_payout'::public.talent_earning_status_type,
        available_at = COALESCE(available_at, NOW())
    WHERE booking_id = v_rec.booking_id
      AND status = 'held_in_escrow'::public.talent_earning_status_type;

    UPDATE public.referral_rewards
    SET status = 'credited'::public.referral_reward_status_type,
        credited_at = COALESCE(credited_at, NOW())
    WHERE booking_id = v_rec.booking_id
      AND status = 'pending_completion'::public.referral_reward_status_type;

    UPDATE public.payments
    SET escrow_released_at = COALESCE(escrow_released_at, NOW()),
        payment_status = 'released_to_talent'::public.payment_status_type,
        updated_at = NOW()
    WHERE booking_id = v_rec.booking_id
      AND payment_status = 'settled_held'::public.payment_status_type;

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$function$;
