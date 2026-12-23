-- Verified payment -> canonical commission + Professional Provider escrow ledger.
-- Feature branch only. Does not open checkout or enable any payment route.
-- The existing payments trigger remains the single settlement entry point.

CREATE UNIQUE INDEX IF NOT EXISTS professional_provider_earnings_one_per_booking
  ON public.professional_provider_earnings(booking_id);

CREATE OR REPLACE FUNCTION public.auto_generate_booking_financial_ledgers()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_referral_rel public.referral_relationships%ROWTYPE;
  v_has_referral boolean := false;
  v_referral_reward_amount bigint := 0;
  v_referral_percent numeric(5,2) := 0;
  v_referral_enabled boolean := false;
  v_provider_id uuid;
  v_provider_earning public.professional_provider_earnings%ROWTYPE;
BEGIN
  IF NEW.payment_status <> 'settled_held'::public.payment_status_type THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.payment_status = 'settled_held'::public.payment_status_type THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = NEW.booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking untuk pembayaran tidak ditemukan.';
  END IF;

  IF v_booking.booking_kind = 'professional_service' THEN
    v_provider_id := v_booking.professional_provider_id_snapshot;

    IF v_provider_id IS NULL
       OR v_booking.professional_talent_service_id IS NULL
       OR v_booking.gross_amount IS NULL
       OR v_booking.platform_fee_amount IS NULL
       OR v_booking.talent_gross_share IS NULL
       OR v_booking.gross_amount <= 0
       OR v_booking.platform_fee_amount <> round(v_booking.gross_amount * 0.20)::bigint
       OR v_booking.talent_gross_share <> v_booking.gross_amount - v_booking.platform_fee_amount
       OR NEW.amount <> v_booking.gross_amount THEN
      RAISE EXCEPTION 'Snapshot pembayaran Jasa Profesional tidak lengkap atau tidak cocok.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.professional_talent_services s
      WHERE s.id = v_booking.professional_talent_service_id
        AND s.provider_id = v_provider_id
    ) THEN
      RAISE EXCEPTION 'Penyedia pada snapshot booking tidak cocok dengan pemilik listing Jasa Profesional.';
    END IF;

    -- One canonical commission row for all booking kinds.
    -- Professional Services do not consume the legacy Talent referral relation.
    INSERT INTO public.commission_records (
      booking_id, gross_booking_amount, platform_commission_amount,
      talent_gross_share, referral_payout_reserved, net_platform_revenue
    ) VALUES (
      v_booking.id, v_booking.gross_amount, v_booking.platform_fee_amount,
      v_booking.talent_gross_share, 0, v_booking.platform_fee_amount
    ) ON CONFLICT (booking_id) DO NOTHING;

    -- Provider share starts fully held in escrow; it is not withdrawable here.
    INSERT INTO public.professional_provider_earnings (
      provider_id, booking_id, currency, gross_amount,
      platform_fee_amount, provider_share_amount,
      held_amount, available_amount, allocated_amount, paid_amount,
      status, source_event_key
    ) VALUES (
      v_provider_id, v_booking.id, 'IDR', v_booking.gross_amount,
      v_booking.platform_fee_amount, v_booking.talent_gross_share,
      v_booking.talent_gross_share, 0, 0, 0,
      'held', 'professional_booking_settlement:' || v_booking.id::text
    ) ON CONFLICT (booking_id) DO NOTHING;

    SELECT * INTO v_provider_earning
    FROM public.professional_provider_earnings
    WHERE booking_id = v_booking.id
    FOR UPDATE;

    IF NOT FOUND
       OR v_provider_earning.provider_id <> v_provider_id
       OR v_provider_earning.gross_amount <> v_booking.gross_amount
       OR v_provider_earning.platform_fee_amount <> v_booking.platform_fee_amount
       OR v_provider_earning.provider_share_amount <> v_booking.talent_gross_share THEN
      RAISE EXCEPTION 'Ledger escrow Jasa Profesional yang sudah ada tidak cocok dengan snapshot booking.';
    END IF;

    RETURN NEW;
  END IF;

  -- Legacy activity/Talent behavior remains unchanged below.
  SELECT * INTO v_referral_rel
  FROM public.referral_relationships
  WHERE referee_talent_id = v_booking.talent_id
    AND is_active IS TRUE
  ORDER BY created_at ASC
  LIMIT 1;
  v_has_referral := FOUND;

  SELECT commission_percent, is_enabled
  INTO v_referral_percent, v_referral_enabled
  FROM public.affiliate_settings
  WHERE id IS TRUE;

  v_referral_percent := COALESCE(v_referral_percent, 0);
  v_referral_enabled := COALESCE(v_referral_enabled, FALSE);

  IF v_has_referral AND v_referral_enabled AND v_referral_percent > 0 THEN
    v_referral_reward_amount := ROUND(
      v_booking.platform_fee_amount::numeric * v_referral_percent / 100
    )::bigint;
  END IF;

  INSERT INTO public.commission_records (
    booking_id, gross_booking_amount, platform_commission_amount,
    talent_gross_share, referral_payout_reserved, net_platform_revenue
  ) VALUES (
    v_booking.id, v_booking.gross_amount, v_booking.platform_fee_amount,
    v_booking.talent_gross_share, v_referral_reward_amount,
    v_booking.platform_fee_amount - v_referral_reward_amount
  ) ON CONFLICT (booking_id) DO NOTHING;

  INSERT INTO public.talent_earnings (
    talent_id, booking_id, gross_earning, tax_withheld, transfer_fee,
    net_earning, status, entry_type
  ) VALUES (
    v_booking.talent_id, v_booking.id, v_booking.talent_gross_share, 0, 0,
    v_booking.talent_gross_share,
    'held_in_escrow'::public.talent_earning_status_type,
    'earning'::public.ledger_entry_type
  ) ON CONFLICT (booking_id) DO NOTHING;

  IF v_has_referral AND v_referral_reward_amount > 0 THEN
    INSERT INTO public.referral_rewards (
      referral_relationship_id, booking_id, referrer_id,
      platform_commission_base, reward_amount, status
    ) VALUES (
      v_referral_rel.id, v_booking.id, v_referral_rel.referrer_id,
      v_booking.platform_fee_amount, v_referral_reward_amount,
      'pending_completion'::public.referral_reward_status_type
    ) ON CONFLICT (booking_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.auto_generate_booking_financial_ledgers() IS
'Creates idempotent canonical commission and escrow earnings on verified settled_held payment. Professional Services use the snapshotted provider ledger; legacy activity bookings retain Talent and referral ledger behavior. This function does not release escrow or enable checkout.';
