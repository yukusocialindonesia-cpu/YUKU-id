-- Finance dispute queue and confirmation of an actual manual refund transfer.
BEGIN;

ALTER TABLE public.professional_project_order_payments
  DROP CONSTRAINT IF EXISTS professional_project_order_payments_status_check;
ALTER TABLE public.professional_project_order_payments
  ADD CONSTRAINT professional_project_order_payments_status_check
  CHECK (status IN (
    'awaiting_proof','pending_review','settled_held','rejected','refund_review',
    'refunded','disputed_hold','released_to_provider','partially_refunded'
  ));

ALTER TABLE public.professional_project_orders
  DROP CONSTRAINT IF EXISTS professional_project_orders_status_check;
ALTER TABLE public.professional_project_orders
  ADD CONSTRAINT professional_project_orders_status_check
  CHECK (status IN (
    'awaiting_payment_activation','payment_pending','in_progress','customer_review',
    'admin_review_required','completion_review','disputed_hold','completed',
    'cancelled','refunded','partially_refunded'
  ));

ALTER TABLE public.professional_project_order_dispute_resolutions
  ADD COLUMN IF NOT EXISTS refund_transfer_recorded_at timestamptz;

ALTER TABLE public.professional_project_order_finance_events
  DROP CONSTRAINT IF EXISTS professional_project_order_finance_events_event_type_check;
ALTER TABLE public.professional_project_order_finance_events
  ADD CONSTRAINT professional_project_order_finance_events_event_type_check
  CHECK (event_type IN (
    'payment_proof_submitted','payment_approved','payment_rejected','dispute_opened',
    'refund_review_opened','refund_approved','refund_rejected',
    'dispute_resolution_recorded','partial_refund_reconciliation_pending',
    'full_refund_recorded','dispute_no_refund_release_pending',
    'refund_transfer_confirmed','partial_refund_transfer_confirmed'
  ));

CREATE OR REPLACE FUNCTION public.admin_list_professional_project_order_disputes()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance.' USING ERRCODE='42501';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'resolution_id',r.id,'project_order_id',r.project_order_id,
    'payment_id',r.payment_id,'earning_id',r.earning_id,
    'customer_brief',o.customer_brief,'agreed_amount',r.gross_amount,
    'customer_refund_amount',r.customer_refund_amount,
    'customer_refund_percent',r.customer_refund_percent,
    'provider_share_reversal',r.provider_share_reversal,
    'platform_fee_reversal',r.platform_fee_reversal,
    'resolution_note',r.resolution_note,'decision_status',r.decision_status,
    'refund_transfer_reference',r.refund_transfer_reference,
    'refund_transfer_recorded_at',r.refund_transfer_recorded_at,
    'decided_at',r.decided_at
  ) ORDER BY r.decided_at),'[]'::jsonb)
  INTO v_result
  FROM public.professional_project_order_dispute_resolutions r
  JOIN public.professional_project_orders o ON o.id=r.project_order_id
  WHERE r.decision_status IN ('partial_refund_reconciliation_pending','full_refund_transfer_pending')
     OR (r.decision_status='full_refund_recorded' AND r.refund_transfer_recorded_at IS NULL);
  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_confirm_professional_project_order_refund_transfer(
  p_resolution_id uuid,
  p_transfer_reference text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  v_resolution public.professional_project_order_dispute_resolutions%ROWTYPE;
  v_order public.professional_project_orders%ROWTYPE;
  v_payment public.professional_project_order_payments%ROWTYPE;
  v_earning public.professional_provider_earnings%ROWTYPE;
  v_event text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance.' USING ERRCODE='42501';
  END IF;
  IF length(trim(coalesce(p_transfer_reference,'')))<3
     OR length(trim(p_transfer_reference))>160 THEN
    RAISE EXCEPTION 'Referensi transfer refund wajib diisi (3-160 karakter).' USING ERRCODE='22023';
  END IF;

  SELECT * INTO v_resolution
  FROM public.professional_project_order_dispute_resolutions
  WHERE id=p_resolution_id FOR UPDATE;
  IF NOT FOUND OR v_resolution.refund_transfer_recorded_at IS NOT NULL THEN
    RAISE EXCEPTION 'Keputusan refund tidak ditemukan atau transfer sudah pernah dicatat.' USING ERRCODE='55000';
  END IF;
  IF v_resolution.customer_refund_amount<=0 THEN
    RAISE EXCEPTION 'Keputusan tanpa refund tidak memerlukan transfer refund.' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_order FROM public.professional_project_orders
  WHERE id=v_resolution.project_order_id FOR UPDATE;
  SELECT * INTO v_payment FROM public.professional_project_order_payments
  WHERE id=v_resolution.payment_id FOR UPDATE;
  SELECT * INTO v_earning FROM public.professional_provider_earnings
  WHERE id=v_resolution.earning_id FOR UPDATE;
  IF v_payment.status<>'disputed_hold' OR v_earning.status<>'disputed'
     OR v_order.status<>'disputed_hold'
     OR v_earning.allocated_payout_amount<>0 OR v_earning.paid_out_amount<>0 THEN
    RAISE EXCEPTION 'Dana harus tetap ditahan dan belum dialokasikan atau dibayarkan.' USING ERRCODE='55000';
  END IF;

  UPDATE public.professional_project_order_dispute_resolutions
  SET refund_transfer_reference=trim(p_transfer_reference),
      refund_transfer_recorded_at=now(),updated_at=now(),
      decision_status=CASE WHEN customer_refund_amount=gross_amount
        THEN 'full_refund_recorded' ELSE 'partial_refund_reconciliation_pending' END
  WHERE id=v_resolution.id;

  IF v_resolution.customer_refund_amount=v_resolution.gross_amount THEN
    UPDATE public.professional_provider_earnings
    SET status='refunded',status_before_dispute=NULL
    WHERE id=v_earning.id AND status='disputed';
    UPDATE public.professional_project_order_payments
    SET status='refunded',updated_at=now(),reviewed_by=auth.uid(),reviewed_at=now(),
        admin_note='Refund penuh telah ditransfer; referensi: '||trim(p_transfer_reference)
    WHERE id=v_payment.id AND status='disputed_hold';
    UPDATE public.professional_project_orders
    SET status='refunded',updated_at=now()
    WHERE id=v_order.id;
    v_event:='refund_transfer_confirmed';
  ELSE
    -- Partial cash refund is confirmed, but the remaining provider/platform ledger
    -- adjustment is intentionally NOT released until a separate audited reconciliation.
    v_event:='partial_refund_transfer_confirmed';
  END IF;

  INSERT INTO public.professional_project_order_finance_events(
    project_order_id,payment_id,actor_user_id,event_type,note,event_data
  ) VALUES (
    v_order.id,v_payment.id,auth.uid(),v_event,
    'Finance mengonfirmasi transfer refund manual.',
    jsonb_build_object('resolution_id',v_resolution.id,
      'refund_amount',v_resolution.customer_refund_amount,
      'transfer_reference',trim(p_transfer_reference),
      'funds_remain_held',v_resolution.customer_refund_amount<v_resolution.gross_amount)
  );

  RETURN jsonb_build_object(
    'success',true,'decision_status',
      CASE WHEN v_resolution.customer_refund_amount=v_resolution.gross_amount
        THEN 'full_refund_recorded' ELSE 'partial_refund_reconciliation_pending' END,
    'funds_remain_held',v_resolution.customer_refund_amount<v_resolution.gross_amount
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_list_professional_project_order_disputes() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_list_professional_project_order_disputes() TO authenticated;
REVOKE ALL ON FUNCTION public.admin_confirm_professional_project_order_refund_transfer(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_confirm_professional_project_order_refund_transfer(uuid,text) TO authenticated;

COMMIT;
