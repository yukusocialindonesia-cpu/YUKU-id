-- Contract checks for the isolated Professional project-order transaction lifecycle.
DO $contract$
DECLARE v_def text;
BEGIN
  IF to_regclass('public.professional_project_orders') IS NULL
     OR to_regclass('public.professional_project_order_payments') IS NULL
     OR to_regclass('public.professional_project_order_deliverables') IS NULL
     OR to_regclass('public.professional_project_order_dispute_resolutions') IS NULL
     OR to_regclass('public.professional_provider_earning_adjustments') IS NULL THEN
    RAISE EXCEPTION 'Professional project-order lifecycle tables are incomplete';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='professional_provider_earnings' AND column_name='project_order_id')
     OR EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='professional_provider_earnings' AND column_name='booking_id' AND is_nullable='NO') THEN
    RAISE EXCEPTION 'Professional earnings ledger does not support project-order sources';
  END IF;
  IF to_regprocedure('public.accept_professional_quote_offer(uuid)') IS NULL
     OR to_regprocedure('public.create_professional_project_order_payment(uuid)') IS NULL
     OR to_regprocedure('public.submit_professional_project_order_payment_proof(uuid,text,text,text)') IS NULL
     OR to_regprocedure('public.admin_review_professional_project_order_payment(uuid,text,text)') IS NULL
     OR to_regprocedure('public.submit_professional_project_order_deliverable(uuid,text,text[])') IS NULL
     OR to_regprocedure('public.customer_decide_professional_project_order_deliverable(uuid,text,text)') IS NULL
     OR to_regprocedure('public.admin_review_professional_project_order_completion(uuid,text,text)') IS NULL
     OR to_regprocedure('public.admin_record_professional_project_order_dispute_resolution(uuid,bigint,text,text)') IS NULL
     OR to_regprocedure('public.admin_confirm_professional_project_order_refund_transfer(uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'Required Professional project-order RPC is missing';
  END IF;
  v_def := pg_get_functiondef('public.allocate_payout_earnings_after_insert()'::regprocedure);
  IF position('professional_provider_earning_adjustments' in v_def)=0 THEN
    RAISE EXCEPTION 'Shared payout allocator does not subtract refund adjustments';
  END IF;
  v_def := pg_get_functiondef('public.request_professional_payout(bigint,uuid)'::regprocedure);
  IF position('professional_provider_earning_adjustments' in v_def)=0 OR position('ownership_proof_path' in v_def)=0 OR position('full_legal_name' in v_def)=0 THEN
    RAISE EXCEPTION 'Shared payout request lost adjustment or verified-account safeguards';
  END IF;
  v_def := pg_get_functiondef('public.get_my_professional_provider_finance_summary()'::regprocedure);
  IF position('professional_provider_earning_adjustments' in v_def)=0 THEN
    RAISE EXCEPTION 'Professional finance summary does not subtract refund adjustments';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.bookings'::regclass AND tgname='trg_guard_professional_booking_creation_disabled' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'Professional fixed/day/hour booking guard must remain active until that separate lifecycle is complete';
  END IF;
END;
$contract$;
