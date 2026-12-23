-- Finance adjudication for disputed Professional project orders.
-- Partial refunds are recorded and kept held until the separate cash refund and
-- provider/platform ledger reconciliation are completed. Never auto-release them.
BEGIN;

CREATE TABLE IF NOT EXISTS public.professional_project_order_dispute_resolutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_order_id uuid NOT NULL UNIQUE
    REFERENCES public.professional_project_orders(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL REFERENCES public.professional_project_order_payments(id) ON DELETE RESTRICT,
  earning_id uuid NOT NULL REFERENCES public.professional_provider_earnings(id) ON DELETE RESTRICT,
  gross_amount bigint NOT NULL CHECK (gross_amount > 0),
  customer_refund_amount bigint NOT NULL CHECK (customer_refund_amount >= 0 AND customer_refund_amount <= gross_amount),
  customer_refund_percent numeric(7,4) NOT NULL CHECK (customer_refund_percent >= 0 AND customer_refund_percent <= 100),
  provider_share_reversal bigint NOT NULL CHECK (provider_share_reversal >= 0),
  platform_fee_reversal bigint NOT NULL CHECK (platform_fee_reversal >= 0),
  resolution_note text NOT NULL CHECK (length(trim(resolution_note)) BETWEEN 5 AND 2000),
  refund_transfer_reference text,
  decision_status text NOT NULL CHECK (decision_status IN (
    'no_refund_release_pending','partial_refund_reconciliation_pending',
    'full_refund_transfer_pending','full_refund_recorded'
  )),
  decided_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  decided_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (customer_refund_amount = provider_share_reversal + platform_fee_reversal)
);

ALTER TABLE public.professional_project_order_dispute_resolutions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_project_order_dispute_resolutions FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.professional_project_order_dispute_resolutions TO service_role;

ALTER TABLE public.professional_project_order_finance_events
  DROP CONSTRAINT IF EXISTS professional_project_order_finance_events_event_type_check;
ALTER TABLE public.professional_project_order_finance_events
  ADD CONSTRAINT professional_project_order_finance_events_event_type_check
  CHECK (event_type IN (
    'payment_proof_submitted','payment_approved','payment_rejected','dispute_opened',
    'refund_review_opened','refund_approved','refund_rejected',
    'dispute_resolution_recorded','partial_refund_reconciliation_pending',
    'full_refund_recorded','dispute_no_refund_release_pending'
  ));

CREATE OR REPLACE FUNCTION public.admin_record_professional_project_order_dispute_resolution(
  p_project_order_id uuid,
  p_customer_refund_amount bigint,
  p_resolution_note text,
  p_refund_transfer_reference text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  v_order public.professional_project_orders%ROWTYPE;
  v_payment public.professional_project_order_payments%ROWTYPE;
  v_earning public.professional_provider_earnings%ROWTYPE;
  v_resolution_id uuid;
  v_provider_reversal bigint;
  v_platform_reversal bigint;
  v_status text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat menyelesaikan sengketa proyek.' USING ERRCODE='42501';
  END IF;
  IF p_customer_refund_amount IS NULL OR p_customer_refund_amount < 0
     OR length(trim(coalesce(p_resolution_note,''))) NOT BETWEEN 5 AND 2000
     OR length(trim(coalesce(p_refund_transfer_reference,''))) > 160 THEN
    RAISE EXCEPTION 'Nominal refund atau catatan keputusan tidak valid.' USING ERRCODE='22023';
  END IF;

  SELECT * INTO v_order FROM public.professional_project_orders
  WHERE id=p_project_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status<>'disputed_hold' THEN
    RAISE EXCEPTION 'Pesanan tidak berada dalam status sengketa/ditahan.' USING ERRCODE='55000';
  END IF;
  SELECT * INTO v_payment FROM public.professional_project_order_payments
  WHERE project_order_id=v_order.id FOR UPDATE;
  SELECT * INTO v_earning FROM public.professional_provider_earnings
  WHERE project_order_id=v_order.id FOR UPDATE;
  IF v_payment.id IS NULL OR v_earning.id IS NULL
     OR v_payment.status<>'disputed_hold' OR v_earning.status<>'disputed'
     OR v_earning.status_before_dispute<>'held_in_escrow' THEN
    RAISE EXCEPTION 'Pembayaran dan saldo proyek harus tetap berada dalam dispute hold.' USING ERRCODE='55000';
  END IF;
  IF p_customer_refund_amount > v_payment.amount
     OR p_customer_refund_amount > v_order.agreed_amount
     OR v_payment.amount<>v_order.agreed_amount
     OR v_earning.gross_earning<>v_order.agreed_amount
     OR v_earning.allocated_payout_amount<>0 OR v_earning.paid_out_amount<>0 THEN
    RAISE EXCEPTION 'Nominal tidak cocok dengan snapshot atau saldo sudah dialokasikan/dibayarkan.' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.professional_project_order_dispute_resolutions
             WHERE project_order_id=v_order.id) THEN
    RAISE EXCEPTION 'Keputusan sengketa untuk pesanan ini sudah tercatat.' USING ERRCODE='23505';
  END IF;

  -- The 20/80 reversal split is internal only. Customer sees only the refund amount.
  v_provider_reversal:=round(p_customer_refund_amount*0.80)::bigint;
  v_platform_reversal:=p_customer_refund_amount-v_provider_reversal;
  IF p_customer_refund_amount=0 THEN
    v_status:='no_refund_release_pending';
  ELSIF p_customer_refund_amount=v_payment.amount THEN
    v_status:='full_refund_transfer_pending';
  ELSE
    v_status:='partial_refund_reconciliation_pending';
  END IF;

  INSERT INTO public.professional_project_order_dispute_resolutions(
    project_order_id,payment_id,earning_id,gross_amount,customer_refund_amount,
    customer_refund_percent,provider_share_reversal,platform_fee_reversal,
    resolution_note,refund_transfer_reference,decision_status,decided_by
  ) VALUES (
    v_order.id,v_payment.id,v_earning.id,v_payment.amount,p_customer_refund_amount,
    round((p_customer_refund_amount::numeric/v_payment.amount::numeric)*100,4),
    v_provider_reversal,v_platform_reversal,trim(p_resolution_note),
    nullif(trim(coalesce(p_refund_transfer_reference,'')),''),v_status,auth.uid()
  ) RETURNING id INTO v_resolution_id;

  IF p_customer_refund_amount=0 THEN
    -- No refund: Finance explicitly authorizes release after dispute review.
    UPDATE public.professional_provider_earnings
    SET status='available_for_payout',status_before_dispute=NULL,available_at=now()
    WHERE id=v_earning.id AND status='disputed';
    UPDATE public.professional_project_order_payments
    SET status='released_to_provider',updated_at=now(),reviewed_by=auth.uid(),reviewed_at=now()
    WHERE id=v_payment.id AND status='disputed_hold';
    UPDATE public.professional_project_orders
    SET status='completed',updated_at=now()
    WHERE id=v_order.id;
  ELSIF p_customer_refund_amount=v_payment.amount THEN
    -- Full refund: mark the escrow earning as refunded; external transfer remains
    -- a manual Finance operation and is explicitly marked pending until reference.
    UPDATE public.professional_provider_earnings
    SET status='refunded',status_before_dispute=NULL
    WHERE id=v_earning.id AND status='disputed';
    UPDATE public.professional_project_order_payments
    SET status='refund_review',updated_at=now(),reviewed_by=auth.uid(),reviewed_at=now()
    WHERE id=v_payment.id AND status='disputed_hold';
    UPDATE public.professional_project_orders
    SET status='refunded',updated_at=now()
    WHERE id=v_order.id;
  END IF;
  -- Partial refunds deliberately remain in disputed_hold. The decision is auditable,
  -- but no funds become withdrawable until cash refund and ledger reconciliation exist.

  INSERT INTO public.professional_project_order_finance_events(
    project_order_id,payment_id,actor_user_id,event_type,note,event_data
  ) VALUES (
    v_order.id,v_payment.id,auth.uid(),
    CASE WHEN p_customer_refund_amount=0 THEN 'dispute_no_refund_release_pending'
         WHEN p_customer_refund_amount=v_payment.amount THEN 'full_refund_recorded'
         ELSE 'partial_refund_reconciliation_pending' END,
    trim(p_resolution_note),
    jsonb_build_object(
      'resolution_id',v_resolution_id,
      'gross_amount',v_payment.amount,
      'customer_refund_amount',p_customer_refund_amount,
      'customer_refund_percent',round((p_customer_refund_amount::numeric/v_payment.amount::numeric)*100,4),
      'provider_share_reversal',v_provider_reversal,
      'platform_fee_reversal',v_platform_reversal,
      'decision_status',v_status,
      'refund_transfer_reference',nullif(trim(coalesce(p_refund_transfer_reference,'')),'')
    )
  );
  RETURN jsonb_build_object(
    'success',true,'resolution_id',v_resolution_id,
    'decision_status',v_status,
    'customer_refund_amount',p_customer_refund_amount,
    'customer_refund_percent',round((p_customer_refund_amount::numeric/v_payment.amount::numeric)*100,4),
    'funds_remain_held',p_customer_refund_amount>0 AND p_customer_refund_amount<v_payment.amount,
    'manual_refund_transfer_required',p_customer_refund_amount>0
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_record_professional_project_order_dispute_resolution(uuid,bigint,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_record_professional_project_order_dispute_resolution(uuid,bigint,text,text) TO authenticated;

COMMENT ON FUNCTION public.admin_record_professional_project_order_dispute_resolution(uuid,bigint,text,text) IS
  'Finance-only manual dispute adjudication. Refund amount is 0-100% of the frozen project amount. Partial refunds remain held pending external refund execution and ledger reconciliation; no automatic payout occurs.';

COMMIT;
