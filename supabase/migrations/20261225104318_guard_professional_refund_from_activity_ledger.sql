CREATE OR REPLACE FUNCTION public.handle_booking_refund_financials()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_earning public.talent_earnings%ROWTYPE;
  v_retained_amount BIGINT := 0;
  v_has_pending_case BOOLEAN := FALSE;
BEGIN
  -- Professional financial reversals have their own ledger and are not
  -- processed by the Activity Talent earnings/referral reversal workflow.
  -- Keep these state transitions fail-closed until a dedicated refund/dispute
  -- settlement function is deployed.
  IF NEW.booking_kind = 'professional_service'
     AND NEW.status IS DISTINCT FROM OLD.status
     AND NEW.status IN (
       'disputed_hold'::public.booking_status_type,
       'cancelled_by_customer'::public.booking_status_type,
       'refunded'::public.booking_status_type,
       'cancelled_by_talent'::public.booking_status_type,
       'expired'::public.booking_status_type
     ) THEN
    RAISE EXCEPTION
      'Perubahan status refund/sengketa Jasa Profesional menunggu workflow refund dan ledger Profesional.'
      USING ERRCODE = '55000';
  END IF;

  IF NEW.booking_kind = 'professional_service' THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'disputed_hold'::public.booking_status_type THEN
    UPDATE public.talent_earnings
    SET status_before_dispute = COALESCE(status_before_dispute, status),
        status = 'disputed_hold'::public.talent_earning_status_type
    WHERE booking_id = NEW.id
      AND status <> 'disputed_hold'::public.talent_earning_status_type;

    UPDATE public.referral_rewards
    SET status_before_dispute = COALESCE(status_before_dispute, status),
        status = 'pending_completion'::public.referral_reward_status_type
    WHERE booking_id = NEW.id
      AND status_before_dispute IS NULL;

  ELSIF NEW.status = 'cancelled_by_customer'::public.booking_status_type THEN
    SELECT COALESCE(retained_pending_admin_amount, 0), TRUE
      INTO v_retained_amount, v_has_pending_case
    FROM public.customer_cancellation_cases
    WHERE booking_id = NEW.id
      AND status = 'pending_admin_review'
    FOR UPDATE;

    IF COALESCE(v_has_pending_case, FALSE) AND v_retained_amount > 0 THEN
      SELECT * INTO v_earning
      FROM public.talent_earnings
      WHERE booking_id = NEW.id
      FOR UPDATE;

      IF FOUND THEN
        IF v_earning.allocated_payout_amount > 0 OR v_earning.paid_out_amount > 0 THEN
          RAISE EXCEPTION 'Pembatalan ditahan: pendapatan Talent sudah dialokasikan atau dibayarkan. Perlu pemeriksaan Finance.';
        END IF;

        UPDATE public.talent_earnings
        SET status_before_dispute = COALESCE(status_before_dispute, status),
            status = 'disputed_hold'::public.talent_earning_status_type
        WHERE id = v_earning.id;
      END IF;

      UPDATE public.referral_rewards
      SET status_before_dispute = COALESCE(status_before_dispute, status),
          status = 'pending_completion'::public.referral_reward_status_type
      WHERE booking_id = NEW.id
        AND status_before_dispute IS NULL;
      RETURN NEW;
    END IF;

    IF EXISTS (SELECT 1 FROM public.financial_adjustments_reversals WHERE booking_id = NEW.id) THEN
      RETURN NEW;
    END IF;

    SELECT * INTO v_earning
    FROM public.talent_earnings
    WHERE booking_id = NEW.id
    FOR UPDATE;

    IF FOUND AND v_earning.status <> 'refund_adjusted'::public.talent_earning_status_type THEN
      IF v_earning.allocated_payout_amount > 0 OR v_earning.paid_out_amount > 0 THEN
        RAISE EXCEPTION 'Pembatalan tidak dapat membalik pendapatan yang sudah dialokasikan atau dibayarkan. Perlu pemeriksaan Finance.';
      END IF;

      UPDATE public.talent_earnings
      SET status = 'refund_adjusted'::public.talent_earning_status_type,
          status_before_dispute = NULL
      WHERE id = v_earning.id;

      INSERT INTO public.financial_adjustments_reversals (
        booking_id, talent_id, original_talent_earning_id, reversal_amount, reason
      ) VALUES (
        NEW.id, NEW.talent_id, v_earning.id, v_earning.net_earning,
        CONCAT('Reversal akibat status booking berubah menjadi: ', NEW.status)
      );

      UPDATE public.referral_rewards
      SET status = 'cancelled_disputed'::public.referral_reward_status_type,
          status_before_dispute = NULL
      WHERE booking_id = NEW.id;
    END IF;

  ELSIF NEW.status IN (
    'refunded'::public.booking_status_type,
    'cancelled_by_talent'::public.booking_status_type,
    'expired'::public.booking_status_type
  ) THEN
    IF EXISTS (SELECT 1 FROM public.financial_adjustments_reversals WHERE booking_id = NEW.id) THEN
      RETURN NEW;
    END IF;

    SELECT * INTO v_earning
    FROM public.talent_earnings
    WHERE booking_id = NEW.id
    FOR UPDATE;

    IF FOUND AND v_earning.status <> 'refund_adjusted'::public.talent_earning_status_type THEN
      IF v_earning.allocated_payout_amount > 0 OR v_earning.paid_out_amount > 0 THEN
        RAISE EXCEPTION 'Pembatalan tidak dapat membalik pendapatan yang sudah dialokasikan atau dibayarkan. Perlu pemeriksaan Finance.';
      END IF;

      UPDATE public.talent_earnings
      SET status = 'refund_adjusted'::public.talent_earning_status_type,
          status_before_dispute = NULL
      WHERE id = v_earning.id;

      INSERT INTO public.financial_adjustments_reversals (
        booking_id, talent_id, original_talent_earning_id, reversal_amount, reason
      ) VALUES (
        NEW.id, NEW.talent_id, v_earning.id, v_earning.net_earning,
        CONCAT('Reversal akibat status booking berubah menjadi: ', NEW.status)
      );

      UPDATE public.referral_rewards
      SET status = 'cancelled_disputed'::public.referral_reward_status_type,
          status_before_dispute = NULL
      WHERE booking_id = NEW.id;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;