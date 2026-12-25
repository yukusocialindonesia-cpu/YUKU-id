-- Keep Professional payout validation consistent with the allocator:
-- applied customer partial-refund adjustments reduce withdrawable balance.
CREATE OR REPLACE FUNCTION public.validate_payout_request_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_available_balance bigint := 0;
BEGIN
  NEW.payout_status := 'requested'::public.payout_status_type;
  NEW.processed_by_admin_id := NULL;
  NEW.payout_provider_ref := NULL;
  NEW.provider_confirmed_at := NULL;

  IF NEW.amount IS NULL OR NEW.amount < 100000 THEN
    RAISE EXCEPTION 'Batas minimal pencairan saldo adalah Rp100.000.' USING ERRCODE='22023';
  END IF;

  IF NEW.beneficiary_kind = 'professional' THEN
    IF NEW.talent_id IS NOT NULL OR NEW.professional_provider_user_id IS NULL THEN
      RAISE EXCEPTION 'Identitas penerima payout Profesional tidak valid.' USING ERRCODE='23514';
    END IF;
    PERFORM 1 FROM public.professional_provider_profiles
      WHERE user_id = NEW.professional_provider_user_id FOR UPDATE;
    PERFORM 1 FROM public.professional_provider_earnings e
      WHERE e.provider_user_id = NEW.professional_provider_user_id
        AND e.status IN ('available_for_payout','partially_paid_out')
        AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount
          + coalesce((
              SELECT sum(adj.amount)
              FROM public.professional_provider_earning_adjustments adj
              WHERE adj.earning_id = e.id AND adj.status = 'applied'
            ), 0)
      FOR UPDATE;
    SELECT coalesce(sum(
      e.net_earning - e.allocated_payout_amount - e.paid_out_amount
      - coalesce((
          SELECT sum(adj.amount)
          FROM public.professional_provider_earning_adjustments adj
          WHERE adj.earning_id = e.id AND adj.status = 'applied'
        ), 0)
    ),0)::bigint
      INTO v_available_balance
    FROM public.professional_provider_earnings e
    WHERE e.provider_user_id = NEW.professional_provider_user_id
      AND e.status IN ('available_for_payout','partially_paid_out')
      AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount
        + coalesce((
            SELECT sum(adj.amount)
            FROM public.professional_provider_earning_adjustments adj
            WHERE adj.earning_id = e.id AND adj.status = 'applied'
          ), 0);
  ELSIF NEW.beneficiary_kind = 'talent' THEN
    IF NEW.talent_id IS NULL OR NEW.professional_provider_user_id IS NOT NULL THEN
      RAISE EXCEPTION 'Identitas penerima payout Talent tidak valid.' USING ERRCODE='23514';
    END IF;
    PERFORM 1 FROM public.talent_profiles WHERE id = NEW.talent_id FOR UPDATE;
    PERFORM 1 FROM public.talent_earnings
      WHERE talent_id = NEW.talent_id
        AND status IN ('available_for_payout'::public.talent_earning_status_type,'partially_paid_out'::public.talent_earning_status_type)
        AND net_earning - allocated_payout_amount - paid_out_amount > 0
      FOR UPDATE;
    PERFORM 1 FROM public.talent_affiliate_earnings
      WHERE talent_id = NEW.talent_id
        AND status IN ('available_for_payout'::public.talent_earning_status_type,'partially_paid_out'::public.talent_earning_status_type)
        AND reward_amount - allocated_payout_amount - paid_out_amount > 0
      FOR UPDATE;
    SELECT coalesce(sum(remaining_amount),0)::bigint INTO v_available_balance
    FROM (
      SELECT net_earning - allocated_payout_amount - paid_out_amount AS remaining_amount
      FROM public.talent_earnings
      WHERE talent_id=NEW.talent_id
        AND status IN ('available_for_payout'::public.talent_earning_status_type,'partially_paid_out'::public.talent_earning_status_type)
        AND net_earning - allocated_payout_amount - paid_out_amount > 0
      UNION ALL
      SELECT reward_amount - allocated_payout_amount - paid_out_amount
      FROM public.talent_affiliate_earnings
      WHERE talent_id=NEW.talent_id
        AND status IN ('available_for_payout'::public.talent_earning_status_type,'partially_paid_out'::public.talent_earning_status_type)
        AND reward_amount - allocated_payout_amount - paid_out_amount > 0
    ) s;
  ELSE
    RAISE EXCEPTION 'Jenis penerima payout tidak dikenal.' USING ERRCODE='22023';
  END IF;

  IF NEW.amount > v_available_balance THEN
    RAISE EXCEPTION 'Saldo tidak mencukupi untuk pencairan. Saldo tersedia: Rp%. Pencairan diminta: Rp%',
      v_available_balance, NEW.amount USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END;
$function$;
