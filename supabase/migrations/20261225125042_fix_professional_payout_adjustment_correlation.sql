-- Reconcile the Production migration version created by Supabase MCP.
-- The same forward-only payout allocator fix is retained in the canonical
-- 20261225140000 migration for clean local replay after the project-order
-- migration sequence. Reapplying CREATE OR REPLACE here is intentionally safe.
BEGIN;

CREATE OR REPLACE FUNCTION public.allocate_payout_earnings_after_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_remaining bigint := NEW.amount;
  v_earning record;
  v_take bigint;
  v_free bigint;
BEGIN
  IF NEW.beneficiary_kind = 'professional' THEN
    FOR v_earning IN
      SELECT id, net_earning, allocated_payout_amount, paid_out_amount
      FROM public.professional_provider_earnings AS earning
      WHERE provider_user_id = NEW.professional_provider_user_id
        AND status IN ('available_for_payout','partially_paid_out')
        AND net_earning > allocated_payout_amount + paid_out_amount + coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id = earning.id AND adj.status = 'applied'), 0)
      ORDER BY available_at ASC NULLS LAST, created_at ASC, id
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining <= 0;
      v_free := v_earning.net_earning - v_earning.allocated_payout_amount - v_earning.paid_out_amount - coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id = v_earning.id AND adj.status = 'applied'), 0);
      v_take := least(v_remaining,v_free);
      IF v_take <= 0 THEN CONTINUE; END IF;
      INSERT INTO public.payout_earnings_allocations(
        payout_request_id,talent_earning_id,affiliate_earning_id,professional_earning_id,allocated_amount,status
      ) VALUES (NEW.id,NULL,NULL,v_earning.id,v_take,'reserved'::public.payout_allocation_status_type);
      UPDATE public.professional_provider_earnings
        SET allocated_payout_amount=allocated_payout_amount+v_take
        WHERE id=v_earning.id;
      v_remaining := v_remaining-v_take;
    END LOOP;
  ELSE
    FOR v_earning IN
      SELECT id, net_earning, allocated_payout_amount, paid_out_amount
      FROM public.talent_earnings
      WHERE talent_id=NEW.talent_id
        AND status IN ('available_for_payout'::public.talent_earning_status_type,'partially_paid_out'::public.talent_earning_status_type)
        AND net_earning-allocated_payout_amount-paid_out_amount>0
      ORDER BY available_at ASC NULLS LAST,created_at ASC,id
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining<=0;
      v_free:=v_earning.net_earning-v_earning.allocated_payout_amount-v_earning.paid_out_amount;
      v_take:=least(v_remaining,v_free);
      INSERT INTO public.payout_earnings_allocations(
        payout_request_id,talent_earning_id,affiliate_earning_id,professional_earning_id,allocated_amount,status
      ) VALUES(NEW.id,v_earning.id,NULL,NULL,v_take,'reserved'::public.payout_allocation_status_type);
      UPDATE public.talent_earnings SET allocated_payout_amount=allocated_payout_amount+v_take WHERE id=v_earning.id;
      v_remaining:=v_remaining-v_take;
    END LOOP;

    FOR v_earning IN
      SELECT id,reward_amount,allocated_payout_amount,paid_out_amount
      FROM public.talent_affiliate_earnings
      WHERE talent_id=NEW.talent_id
        AND status IN ('available_for_payout'::public.talent_earning_status_type,'partially_paid_out'::public.talent_earning_status_type)
        AND reward_amount-allocated_payout_amount-paid_out_amount>0
      ORDER BY available_at ASC NULLS LAST,created_at ASC,id
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining<=0;
      v_free:=v_earning.reward_amount-v_earning.allocated_payout_amount-v_earning.paid_out_amount;
      v_take:=least(v_remaining,v_free);
      INSERT INTO public.payout_earnings_allocations(
        payout_request_id,talent_earning_id,affiliate_earning_id,professional_earning_id,allocated_amount,status
      ) VALUES(NEW.id,NULL,v_earning.id,NULL,v_take,'reserved'::public.payout_allocation_status_type);
      UPDATE public.talent_affiliate_earnings SET allocated_payout_amount=allocated_payout_amount+v_take WHERE id=v_earning.id;
      v_remaining:=v_remaining-v_take;
    END LOOP;
  END IF;

  IF v_remaining>0 THEN
    RAISE EXCEPTION 'Gagal mengalokasikan saldo payout secara penuh. Sisa: Rp%',v_remaining USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

COMMIT;
