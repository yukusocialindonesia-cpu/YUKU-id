-- Freeze available Talent and referral earnings while an incident report is
-- open/investigating. Block Finance payout progression for affected allocations.
CREATE OR REPLACE FUNCTION public.hold_booking_when_reported()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.booking_id IS NOT NULL AND NEW.status IN (
    'open'::public.report_status_type,
    'investigating'::public.report_status_type
  ) THEN
    UPDATE public.bookings
    SET status_before_dispute = COALESCE(status_before_dispute, status),
        status = 'disputed_hold'::public.booking_status_type,
        updated_at = NOW()
    WHERE id = NEW.booking_id
      AND status IN (
        'paid_held_in_escrow'::public.booking_status_type,
        'confirmed_by_talent'::public.booking_status_type,
        'in_progress'::public.booking_status_type,
        'completed'::public.booking_status_type
      );

    UPDATE public.talent_earnings
    SET status_before_dispute = COALESCE(status_before_dispute, status),
        status = 'disputed_hold'::public.talent_earning_status_type
    WHERE booking_id = NEW.booking_id
      AND status IN (
        'available_for_payout'::public.talent_earning_status_type,
        'partially_paid_out'::public.talent_earning_status_type
      );

    UPDATE public.referral_rewards
    SET status_before_dispute = COALESCE(status_before_dispute, status),
        status = 'pending_completion'::public.referral_reward_status_type
    WHERE booking_id = NEW.booking_id
      AND status = 'credited'::public.referral_reward_status_type;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_payout_request_against_active_booking_disputes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking_id uuid;
BEGIN
  IF NEW.beneficiary_kind IS DISTINCT FROM 'talent'
     OR NEW.payout_status NOT IN (
       'processing'::public.payout_status_type,
       'completed_provider_confirmed'::public.payout_status_type
     )
     OR NEW.payout_status IS NOT DISTINCT FROM OLD.payout_status THEN
    RETURN NEW;
  END IF;

  FOR v_booking_id IN
    SELECT DISTINCT source.booking_id
    FROM (
      SELECT te.booking_id
      FROM public.payout_earnings_allocations a
      JOIN public.talent_earnings te ON te.id = a.talent_earning_id
      WHERE a.payout_request_id = NEW.id
        AND a.status = 'reserved'::public.payout_allocation_status_type
      UNION
      SELECT rr.booking_id
      FROM public.payout_earnings_allocations a
      JOIN public.talent_affiliate_earnings ae ON ae.id = a.affiliate_earning_id
      JOIN public.referral_rewards rr ON rr.id = ae.referral_reward_id
      WHERE a.payout_request_id = NEW.id
        AND a.status = 'reserved'::public.payout_allocation_status_type
    ) AS source
    WHERE source.booking_id IS NOT NULL
    ORDER BY source.booking_id
  LOOP
    PERFORM 1 FROM public.bookings b WHERE b.id = v_booking_id FOR UPDATE;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM public.payout_earnings_allocations a
    LEFT JOIN public.talent_earnings te ON te.id = a.talent_earning_id
    LEFT JOIN public.talent_affiliate_earnings ae ON ae.id = a.affiliate_earning_id
    LEFT JOIN public.referral_rewards rr ON rr.id = ae.referral_reward_id
    WHERE a.payout_request_id = NEW.id
      AND a.status = 'reserved'::public.payout_allocation_status_type
      AND (
        EXISTS (
          SELECT 1 FROM public.reports_complaints rc
          WHERE rc.booking_id = te.booking_id
            AND rc.status IN ('open'::public.report_status_type, 'investigating'::public.report_status_type)
        )
        OR EXISTS (
          SELECT 1 FROM public.reports_complaints rc
          WHERE rc.booking_id = rr.booking_id
            AND rc.status IN ('open'::public.report_status_type, 'investigating'::public.report_status_type)
        )
      )
  ) THEN
    RAISE EXCEPTION 'Payout ditahan: terdapat laporan insiden aktif pada booking sumber saldo. Tunggu keputusan Tim Keamanan YUKU.'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_payout_request_against_active_booking_disputes() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_payout_request_active_disputes ON public.payout_requests;
CREATE TRIGGER trg_guard_payout_request_active_disputes
BEFORE UPDATE OF payout_status ON public.payout_requests
FOR EACH ROW
EXECUTE FUNCTION public.guard_payout_request_against_active_booking_disputes();
