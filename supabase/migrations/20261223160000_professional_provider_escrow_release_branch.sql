-- Professional Services escrow release branch.
-- The legacy worker currently releases Talent earnings for every completed booking.
-- Branch strictly by booking_kind so Professional Provider funds never enter Talent ledger.
-- Checkout remains blocked by the separate release-gate migration.

CREATE OR REPLACE FUNCTION public.process_escrow_release()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_count integer := 0;
  v_rec record;
  v_booking public.bookings%ROWTYPE;
  v_earning public.professional_provider_earnings%ROWTYPE;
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
    FOR UPDATE OF b SKIP LOCKED
  LOOP
    SELECT * INTO v_booking
    FROM public.bookings
    WHERE id = v_rec.booking_id
    FOR UPDATE;

    IF v_booking.booking_kind = 'professional_service' THEN
      -- Never release provider funds unless the matching payment is still held
      -- and the canonical commission row exists for this exact booking.
      IF NOT EXISTS (
        SELECT 1 FROM public.payments p
        WHERE p.booking_id = v_booking.id
          AND p.payment_status = 'settled_held'::public.payment_status_type
      ) OR NOT EXISTS (
        SELECT 1 FROM public.commission_records cr
        WHERE cr.booking_id = v_booking.id
      ) THEN
        CONTINUE;
      END IF;

      IF v_booking.professional_provider_id_snapshot IS NULL THEN
        RAISE EXCEPTION 'Snapshot penyedia Jasa Profesional tidak tersedia; escrow tidak dapat dilepas.';
      END IF;

      SELECT * INTO v_earning
      FROM public.professional_provider_earnings
      WHERE booking_id = v_booking.id
        AND provider_id = v_booking.professional_provider_id_snapshot
      FOR UPDATE;

      IF NOT FOUND
         OR v_earning.gross_amount <> v_booking.gross_amount
         OR v_earning.platform_fee_amount <> v_booking.platform_fee_amount
         OR v_earning.provider_share_amount <> v_booking.talent_gross_share THEN
        RAISE EXCEPTION 'Ledger escrow penyedia tidak cocok dengan snapshot booking; pelepasan dihentikan.';
      END IF;

      IF v_earning.status IN ('held', 'disputed_hold') THEN
        IF v_earning.status = 'disputed_hold'
           OR v_earning.disputed_available_amount > 0 THEN
          RAISE EXCEPTION 'Saldo penyedia masih memiliki status penahanan sengketa.';
        END IF;

        UPDATE public.professional_provider_earnings
        SET available_amount = available_amount + held_amount,
            held_amount = 0,
            status = CASE
              WHEN allocated_amount > 0 THEN 'partially_allocated'
              ELSE 'available'
            END,
            updated_at = NOW()
        WHERE id = v_earning.id;
      ELSIF v_earning.status NOT IN ('available', 'allocated', 'partially_allocated', 'partially_paid', 'paid') THEN
        RAISE EXCEPTION 'Status ledger penyedia tidak dapat dilepas: %', v_earning.status;
      END IF;

      -- Keep the existing payment enum for compatibility. The recipient ledger
      -- is authoritative and is Professional Provider, never Talent.
      UPDATE public.payments
      SET escrow_released_at = COALESCE(escrow_released_at, NOW()),
          payment_status = 'released_to_talent'::public.payment_status_type,
          updated_at = NOW()
      WHERE booking_id = v_booking.id
        AND payment_status = 'settled_held'::public.payment_status_type;

    ELSE
      -- Existing activity/Talent behavior remains unchanged.
      UPDATE public.talent_earnings
      SET status = 'available_for_payout'::public.talent_earning_status_type,
          available_at = COALESCE(available_at, NOW())
      WHERE booking_id = v_booking.id
        AND status = 'held_in_escrow'::public.talent_earning_status_type;

      UPDATE public.referral_rewards
      SET status = 'credited'::public.referral_reward_status_type,
          credited_at = COALESCE(credited_at, NOW())
      WHERE booking_id = v_booking.id
        AND status = 'pending_completion'::public.referral_reward_status_type;

      UPDATE public.payments
      SET escrow_released_at = COALESCE(escrow_released_at, NOW()),
          payment_status = 'released_to_talent'::public.payment_status_type,
          updated_at = NOW()
      WHERE booking_id = v_booking.id
        AND payment_status = 'settled_held'::public.payment_status_type;
    END IF;

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.process_escrow_release() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_escrow_release() TO service_role;

COMMENT ON FUNCTION public.process_escrow_release() IS
'Trusted scheduled escrow release. Activity bookings retain Talent/referral settlement; Professional Services release only the immutable provider-specific earnings ledger after completion and no active dispute. Does not enable checkout.';
