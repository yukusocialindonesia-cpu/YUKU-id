-- Serialize payout completion against booking/referral dispute holds.
-- Lock order: payout request (UPDATE caller) -> booking rows -> earning rows.
-- Dispute creation/resolution locks the booking before touching its ledgers, so
-- the same booking-first order prevents a payout from racing past a committed hold.
CREATE OR REPLACE FUNCTION public.guard_payout_completion_during_dispute()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_booking RECORD;
  v_earning RECORD;
BEGIN
  IF NEW.payout_status <> 'completed_provider_confirmed'::public.payout_status_type
     OR OLD.payout_status IS NOT DISTINCT FROM NEW.payout_status THEN
    RETURN NEW;
  END IF;

  -- Lock every booking represented by this payout before inspecting its ledgers.
  -- This serializes with validate_booking_report_and_hold / hold_booking_when_reported
  -- and admin_resolve_report, all of which update the booking before its earnings.
  FOR v_booking IN
    SELECT b.id, b.status
    FROM public.bookings b
    WHERE b.id IN (
      SELECT te.booking_id
      FROM public.payout_earnings_allocations pea
      JOIN public.talent_earnings te ON te.id = pea.talent_earning_id
      WHERE pea.payout_request_id = NEW.id
        AND pea.status = 'reserved'::public.payout_allocation_status_type
      UNION
      SELECT rr.booking_id
      FROM public.payout_earnings_allocations pea
      JOIN public.talent_affiliate_earnings tae ON tae.id = pea.affiliate_earning_id
      JOIN public.referral_rewards rr ON rr.id = tae.referral_reward_id
      WHERE pea.payout_request_id = NEW.id
        AND pea.status = 'reserved'::public.payout_allocation_status_type
        AND rr.booking_id IS NOT NULL
    )
    ORDER BY b.id
    FOR UPDATE OF b
  LOOP
    IF v_booking.status = 'disputed_hold'::public.booking_status_type THEN
      RAISE EXCEPTION 'Pencairan ditahan karena terdapat booking yang sedang dalam sengketa.';
    END IF;
  END LOOP;

  -- Lock and re-read booking earnings in a deterministic order. A concurrent
  -- dispute update must finish first; its committed disputed_hold is then visible.
  FOR v_earning IN
    SELECT te.id, te.status
    FROM public.payout_earnings_allocations pea
    JOIN public.talent_earnings te ON te.id = pea.talent_earning_id
    WHERE pea.payout_request_id = NEW.id
      AND pea.status = 'reserved'::public.payout_allocation_status_type
    ORDER BY te.id
    FOR UPDATE OF te
  LOOP
    IF v_earning.status = 'disputed_hold'::public.talent_earning_status_type THEN
      RAISE EXCEPTION 'Pencairan ditahan karena terdapat penghasilan yang sedang dalam sengketa.';
    END IF;
  END LOOP;

  -- Affiliate rewards may also be tied to a booking dispute. Lock their ledger
  -- rows too, covering holds propagated through referral_rewards.
  FOR v_earning IN
    SELECT tae.id, tae.status
    FROM public.payout_earnings_allocations pea
    JOIN public.talent_affiliate_earnings tae ON tae.id = pea.affiliate_earning_id
    WHERE pea.payout_request_id = NEW.id
      AND pea.status = 'reserved'::public.payout_allocation_status_type
    ORDER BY tae.id
    FOR UPDATE OF tae
  LOOP
    IF v_earning.status = 'disputed_hold'::public.talent_earning_status_type THEN
      RAISE EXCEPTION 'Pencairan ditahan karena terdapat bonus Affiliate yang sedang dalam sengketa.';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_payout_completion_during_dispute() FROM PUBLIC, anon, authenticated;
