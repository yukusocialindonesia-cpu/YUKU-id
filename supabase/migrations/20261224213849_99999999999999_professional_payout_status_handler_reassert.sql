-- Reassert the shared payout status handler after legacy migration 70, which otherwise overwrites it.
-- This preserves Talent/Affiliate settlement and adds Professional earning release/settlement.
BEGIN;

CREATE OR REPLACE FUNCTION public.handle_payout_status_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  a record;
BEGIN
  IF NOT public.has_admin_permission('finance')
     AND session_user NOT IN ('postgres','supabase_admin')
     AND coalesce(auth.jwt()->>'role','') <> 'service_role' THEN
    IF NEW.payout_status IS DISTINCT FROM OLD.payout_status
       OR NEW.payout_provider_ref IS DISTINCT FROM OLD.payout_provider_ref
       OR NEW.processed_by_admin_id IS DISTINCT FROM OLD.processed_by_admin_id THEN
      RAISE EXCEPTION 'Akses Ditolak: Status payout hanya dapat diproses Finance.';
    END IF;
  END IF;

  IF NEW.payout_status IS NOT DISTINCT FROM OLD.payout_status THEN RETURN NEW; END IF;

  IF NEW.payout_status IN ('rejected'::public.payout_status_type,'failed'::public.payout_status_type) THEN
    FOR a IN SELECT * FROM public.payout_earnings_allocations
      WHERE payout_request_id=NEW.id AND status='reserved'::public.payout_allocation_status_type
      ORDER BY id FOR UPDATE
    LOOP
      IF a.professional_earning_id IS NOT NULL THEN
        UPDATE public.professional_provider_earnings
          SET allocated_payout_amount=allocated_payout_amount-a.allocated_amount
          WHERE id=a.professional_earning_id AND allocated_payout_amount>=a.allocated_amount;
        IF NOT FOUND THEN RAISE EXCEPTION 'Alokasi saldo Profesional tidak konsisten.' USING ERRCODE='23514'; END IF;
      ELSIF a.talent_earning_id IS NOT NULL THEN
        UPDATE public.talent_earnings SET allocated_payout_amount=greatest(0,allocated_payout_amount-a.allocated_amount) WHERE id=a.talent_earning_id;
      ELSE
        UPDATE public.talent_affiliate_earnings SET allocated_payout_amount=greatest(0,allocated_payout_amount-a.allocated_amount) WHERE id=a.affiliate_earning_id;
      END IF;
      UPDATE public.payout_earnings_allocations SET status='released_unreserved'::public.payout_allocation_status_type WHERE id=a.id;
    END LOOP;
  ELSIF NEW.payout_status='completed_provider_confirmed'::public.payout_status_type THEN
    FOR a IN SELECT * FROM public.payout_earnings_allocations
      WHERE payout_request_id=NEW.id AND status='reserved'::public.payout_allocation_status_type
      ORDER BY id FOR UPDATE
    LOOP
      IF a.professional_earning_id IS NOT NULL THEN
        UPDATE public.professional_provider_earnings
          SET allocated_payout_amount=allocated_payout_amount-a.allocated_amount,
              paid_out_amount=paid_out_amount+a.allocated_amount,
              status=CASE WHEN paid_out_amount+a.allocated_amount>=net_earning THEN 'paid_out' ELSE 'partially_paid_out' END
          WHERE id=a.professional_earning_id AND allocated_payout_amount>=a.allocated_amount;
        IF NOT FOUND THEN RAISE EXCEPTION 'Alokasi saldo Profesional tidak konsisten.' USING ERRCODE='23514'; END IF;
      ELSIF a.talent_earning_id IS NOT NULL THEN
        UPDATE public.talent_earnings
          SET allocated_payout_amount=greatest(0,allocated_payout_amount-a.allocated_amount),
              paid_out_amount=paid_out_amount+a.allocated_amount,
              status=CASE WHEN paid_out_amount+a.allocated_amount>=net_earning
                THEN 'fully_paid_out'::public.talent_earning_status_type ELSE 'partially_paid_out'::public.talent_earning_status_type END
          WHERE id=a.talent_earning_id;
      ELSE
        UPDATE public.talent_affiliate_earnings
          SET allocated_payout_amount=greatest(0,allocated_payout_amount-a.allocated_amount),
              paid_out_amount=paid_out_amount+a.allocated_amount,
              status=CASE WHEN paid_out_amount+a.allocated_amount>=reward_amount
                THEN 'fully_paid_out'::public.talent_earning_status_type ELSE 'partially_paid_out'::public.talent_earning_status_type END
          WHERE id=a.affiliate_earning_id;
      END IF;
      UPDATE public.payout_earnings_allocations SET status='settled'::public.payout_allocation_status_type WHERE id=a.id;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$function$;

COMMIT;

-- Version is intentionally greater than all legacy numbered migrations so this handler is applied last.
