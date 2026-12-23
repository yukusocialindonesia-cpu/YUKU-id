-- Reconcile partial project refunds against Professional provider payout balances.
BEGIN;

CREATE TABLE IF NOT EXISTS public.professional_provider_earning_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  earning_id uuid NOT NULL REFERENCES public.professional_provider_earnings(id) ON DELETE RESTRICT,
  provider_user_id uuid NOT NULL REFERENCES public.professional_provider_profiles(user_id) ON DELETE RESTRICT,
  dispute_resolution_id uuid NOT NULL UNIQUE
    REFERENCES public.professional_project_order_dispute_resolutions(id) ON DELETE RESTRICT,
  amount bigint NOT NULL CHECK (amount > 0),
  adjustment_type text NOT NULL CHECK (adjustment_type='customer_partial_refund'),
  status text NOT NULL DEFAULT 'applied' CHECK (status IN ('applied','reversed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_provider_earning_adjustment_provider_match
    CHECK (provider_user_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS professional_provider_earning_adjustments_earning_idx
  ON public.professional_provider_earning_adjustments(earning_id,status);
ALTER TABLE public.professional_provider_earning_adjustments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_provider_earning_adjustments FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.professional_provider_earning_adjustments TO service_role;

CREATE OR REPLACE FUNCTION public.guard_professional_provider_earning_adjustment()
RETURNS trigger
LANGUAGE plpgsql
SET search_path=''
AS $function$
DECLARE
  v_earning public.professional_provider_earnings%ROWTYPE;
  v_resolution public.professional_project_order_dispute_resolutions%ROWTYPE;
BEGIN
  IF TG_OP='UPDATE' AND (
    NEW.earning_id IS DISTINCT FROM OLD.earning_id
    OR NEW.provider_user_id IS DISTINCT FROM OLD.provider_user_id
    OR NEW.dispute_resolution_id IS DISTINCT FROM OLD.dispute_resolution_id
    OR NEW.amount IS DISTINCT FROM OLD.amount
    OR NEW.adjustment_type IS DISTINCT FROM OLD.adjustment_type
  ) THEN
    RAISE EXCEPTION 'Identitas dan nominal penyesuaian saldo tidak dapat diubah.' USING ERRCODE='55000';
  END IF;
  SELECT * INTO v_earning FROM public.professional_provider_earnings
  WHERE id=NEW.earning_id FOR KEY SHARE;
  SELECT * INTO v_resolution FROM public.professional_project_order_dispute_resolutions
  WHERE id=NEW.dispute_resolution_id FOR KEY SHARE;
  IF NOT FOUND OR v_earning.id IS NULL
     OR v_earning.project_order_id IS DISTINCT FROM v_resolution.project_order_id
     OR v_earning.provider_user_id IS DISTINCT FROM NEW.provider_user_id
     OR NEW.amount<>v_resolution.provider_share_reversal
     OR NEW.amount>v_earning.net_earning THEN
    RAISE EXCEPTION 'Penyesuaian harus cocok dengan saldo penyedia dan keputusan sengketa proyek.' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_professional_provider_earning_adjustment
  ON public.professional_provider_earning_adjustments;
CREATE TRIGGER trg_guard_professional_provider_earning_adjustment
BEFORE INSERT OR UPDATE ON public.professional_provider_earning_adjustments
FOR EACH ROW EXECUTE FUNCTION public.guard_professional_provider_earning_adjustment();

ALTER TABLE public.professional_project_order_dispute_resolutions
  DROP CONSTRAINT IF EXISTS professional_project_order_dispute_resolutions_decision_status_check;
ALTER TABLE public.professional_project_order_dispute_resolutions
  ADD CONSTRAINT professional_project_order_dispute_resolutions_decision_status_check
  CHECK (decision_status IN (
    'no_refund_release_pending','partial_refund_reconciliation_pending',
    'full_refund_transfer_pending','full_refund_recorded','partial_refund_recorded'
  ));

ALTER TABLE public.professional_project_order_finance_events
  DROP CONSTRAINT IF EXISTS professional_project_order_finance_events_event_type_check;
ALTER TABLE public.professional_project_order_finance_events
  ADD CONSTRAINT professional_project_order_finance_events_event_type_check
  CHECK (event_type IN (
    'payment_proof_submitted','payment_approved','payment_rejected','dispute_opened',
    'refund_review_opened','refund_approved','refund_rejected',
    'dispute_resolution_recorded','partial_refund_reconciliation_pending',
    'full_refund_recorded','dispute_no_refund_release_pending',
    'refund_transfer_confirmed','partial_refund_transfer_confirmed','partial_refund_reconciled'
  ));

CREATE OR REPLACE FUNCTION public.request_professional_provider_payout(
  p_amount bigint,
  p_bank_name text,
  p_bank_account_number text,
  p_bank_account_holder_name text,
  p_idempotency_key uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_existing public.professional_provider_payout_requests%ROWTYPE;
  v_payout_id uuid;
  v_payout_number text;
  v_remaining bigint;
  v_earning record;
  v_available bigint;
  v_take bigint;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;
  IF p_amount IS NULL OR p_amount < 100000 THEN
    RAISE EXCEPTION 'Minimal pencairan saldo adalah Rp100.000.' USING ERRCODE = '22023';
  END IF;
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Kunci idempotensi wajib tersedia.' USING ERRCODE = '22023';
  END IF;

  -- Serialize retries carrying the same key before checking the existing request.
  -- This makes concurrent duplicate submissions return the original payout ID.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  IF char_length(trim(coalesce(p_bank_name,''))) NOT BETWEEN 2 AND 100
     OR char_length(trim(coalesce(p_bank_account_number,''))) NOT BETWEEN 5 AND 40
     OR char_length(trim(coalesce(p_bank_account_holder_name,''))) NOT BETWEEN 2 AND 150 THEN
    RAISE EXCEPTION 'Data rekening bank tidak valid.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id = p.user_id
    JOIN public.user_identities ui ON ui.id = u.id
    WHERE p.user_id = v_actor
      AND p.review_status = 'approved'
      AND p.is_profile_complete IS TRUE
      AND u.account_status::text = 'active'
      AND u.is_verified_18 IS TRUE
      AND ui.ktp_verification_status::text = 'verified'
  ) THEN
    RAISE EXCEPTION 'Hanya penyedia Profesional aktif yang sudah disetujui dan terverifikasi dapat mengajukan pencairan.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing
  FROM public.professional_provider_payout_requests
  WHERE idempotency_key = p_idempotency_key
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.provider_user_id <> v_actor
       OR v_existing.amount <> p_amount
       OR v_existing.bank_name <> trim(p_bank_name)
       OR v_existing.bank_account_number <> trim(p_bank_account_number)
       OR v_existing.bank_account_holder_name <> trim(p_bank_account_holder_name) THEN
      RAISE EXCEPTION 'Kunci idempotensi sudah digunakan untuk permintaan pencairan yang berbeda.' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  -- Lock all eligible rows before calculating and reserving the balance.
  PERFORM 1
  FROM public.professional_provider_earnings e
  WHERE e.provider_user_id = v_actor
    AND e.status IN ('available_for_payout','partially_paid_out')
    AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount + coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id=e.id AND adj.status='applied'),0)
  ORDER BY e.available_at ASC NULLS LAST, e.created_at ASC
  FOR UPDATE;

  SELECT coalesce(sum(e.net_earning - e.allocated_payout_amount - e.paid_out_amount - coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id=e.id AND adj.status='applied'),0)),0)::bigint
    INTO v_available
  FROM public.professional_provider_earnings e
  WHERE e.provider_user_id = v_actor
    AND e.status IN ('available_for_payout','partially_paid_out')
    AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount + coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id=e.id AND adj.status='applied'),0);

  IF p_amount > v_available THEN
    RAISE EXCEPTION 'Saldo Profesional tidak mencukupi. Tersedia: Rp%.', v_available USING ERRCODE = '22023';
  END IF;

  v_payout_number := 'YK' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,18));
  INSERT INTO public.professional_provider_payout_requests(
    payout_number, provider_user_id, amount, bank_name, bank_account_number,
    bank_account_holder_name, idempotency_key
  ) VALUES (
    v_payout_number, v_actor, p_amount, trim(p_bank_name), trim(p_bank_account_number),
    trim(p_bank_account_holder_name), p_idempotency_key
  )
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id INTO v_payout_id;

  IF v_payout_id IS NULL THEN
    SELECT * INTO v_existing
    FROM public.professional_provider_payout_requests
    WHERE idempotency_key = p_idempotency_key
    FOR UPDATE;
    IF NOT FOUND
       OR v_existing.provider_user_id <> v_actor
       OR v_existing.amount <> p_amount
       OR v_existing.bank_name <> trim(p_bank_name)
       OR v_existing.bank_account_number <> trim(p_bank_account_number)
       OR v_existing.bank_account_holder_name <> trim(p_bank_account_holder_name) THEN
      RAISE EXCEPTION 'Konflik kunci idempotensi pada permintaan pencairan Profesional.' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  v_remaining := p_amount;
  FOR v_earning IN
    SELECT e.id, e.net_earning, e.allocated_payout_amount, e.paid_out_amount,
           coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id=e.id AND adj.status='applied'),0) AS adjusted_amount
    FROM public.professional_provider_earnings e
    WHERE e.provider_user_id = v_actor
      AND e.status IN ('available_for_payout','partially_paid_out')
      AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount + coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id=e.id AND adj.status='applied'),0)
    ORDER BY e.available_at ASC NULLS LAST, e.created_at ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_take := least(v_remaining, v_earning.net_earning - v_earning.allocated_payout_amount - v_earning.paid_out_amount - v_earning.adjusted_amount);
    INSERT INTO public.professional_provider_payout_allocations(payout_request_id, earning_id, allocated_amount)
    VALUES (v_payout_id, v_earning.id, v_take);
    UPDATE public.professional_provider_earnings
       SET allocated_payout_amount = allocated_payout_amount + v_take
     WHERE id = v_earning.id;
    v_remaining := v_remaining - v_take;
  END LOOP;

  IF v_remaining <> 0 THEN
    RAISE EXCEPTION 'Saldo berubah saat pencairan diproses; transaksi dibatalkan.' USING ERRCODE = '40001';
  END IF;
  RETURN v_payout_id;
END;
$function$;


REVOKE ALL ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_professional_provider_finance_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_available bigint := 0;
  v_held bigint := 0;
  v_disputed bigint := 0;
  v_paid bigint := 0;
  v_pending_payout bigint := 0;
  v_payouts jsonb := '[]'::jsonb;
  v_completions jsonb := '[]'::jsonb;
  v_deliverables jsonb := '[]'::jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id = p.user_id
    WHERE p.user_id = v_actor
      AND u.account_status::text = 'active'
  ) THEN
    RAISE EXCEPTION 'Akun penyedia Profesional aktif tidak ditemukan.' USING ERRCODE = '42501';
  END IF;

  SELECT
    coalesce(sum(CASE WHEN e.status IN ('available_for_payout','partially_paid_out')
      THEN e.net_earning - e.allocated_payout_amount - e.paid_out_amount - coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id=e.id AND adj.status='applied'),0) ELSE 0 END),0)::bigint,
    coalesce(sum(CASE WHEN e.status = 'held_in_escrow'
      THEN e.net_earning - e.allocated_payout_amount - e.paid_out_amount ELSE 0 END),0)::bigint,
    coalesce(sum(CASE WHEN e.status = 'disputed'
      THEN e.net_earning - e.allocated_payout_amount - e.paid_out_amount ELSE 0 END),0)::bigint,
    coalesce(sum(e.paid_out_amount),0)::bigint
  INTO v_available, v_held, v_disputed, v_paid
  FROM public.professional_provider_earnings e
  WHERE e.provider_user_id = v_actor;

  SELECT coalesce(sum(r.amount),0)::bigint
  INTO v_pending_payout
  FROM public.professional_provider_payout_requests r
  WHERE r.provider_user_id = v_actor
    AND r.payout_status IN ('requested','processing');

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', x.id,
    'payout_number', x.payout_number,
    'amount', x.amount,
    'status', x.payout_status,
    'rejection_reason', x.rejection_reason,
    'created_at', x.created_at,
    'paid_at', x.paid_at
  ) ORDER BY x.created_at DESC),'[]'::jsonb)
  INTO v_payouts
  FROM (
    SELECT id,payout_number,amount,payout_status,rejection_reason,created_at,paid_at
    FROM public.professional_provider_payout_requests
    WHERE provider_user_id = v_actor
    ORDER BY created_at DESC
    LIMIT 20
  ) x;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', x.id,
    'booking_id', x.booking_id,
    'status', x.status,
    'submitted_at', x.submitted_at,
    'customer_response_deadline', x.customer_response_deadline,
    'customer_confirmed_at', x.customer_confirmed_at
  ) ORDER BY x.submitted_at DESC),'[]'::jsonb)
  INTO v_completions
  FROM (
    SELECT id,booking_id,status,submitted_at,customer_response_deadline,customer_confirmed_at
    FROM public.professional_completion_requests
    WHERE provider_user_id = v_actor
    ORDER BY submitted_at DESC
    LIMIT 20
  ) x;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', x.id,
    'booking_id', x.booking_id,
    'version', x.version,
    'status', x.status,
    'submitted_at', x.submitted_at,
    'customer_decision_at', x.customer_decision_at,
    'customer_feedback', x.customer_feedback,
    'updated_at', x.updated_at
  ) ORDER BY x.updated_at DESC),'[]'::jsonb)
  INTO v_deliverables
  FROM (
    SELECT id,booking_id,version,status,submitted_at,customer_decision_at,customer_feedback,updated_at
    FROM public.professional_project_deliverables
    WHERE provider_user_id = v_actor
    ORDER BY updated_at DESC
    LIMIT 20
  ) x;

  RETURN jsonb_build_object(
    'available_balance', v_available,
    'held_balance', v_held,
    'disputed_balance', v_disputed,
    'paid_out_total', v_paid,
    'pending_payout_total', v_pending_payout,
    'payout_requests', v_payouts,
    'completion_requests', v_completions,
    'project_deliverables', v_deliverables
  );
END;
$function$;


REVOKE ALL ON FUNCTION public.get_my_professional_provider_finance_summary() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_professional_provider_finance_summary() TO authenticated;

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
        THEN 'full_refund_recorded' ELSE 'partial_refund_recorded' END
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
    -- Record the provider-side reversal separately from the immutable original earning.
    -- The payout allocator and provider balance summary subtract this applied adjustment.
    IF v_resolution.provider_share_reversal>0 THEN
      INSERT INTO public.professional_provider_earning_adjustments(
        earning_id,provider_user_id,dispute_resolution_id,amount,adjustment_type,status
      ) VALUES (
        v_earning.id,v_earning.provider_user_id,v_resolution.id,
        v_resolution.provider_share_reversal,'customer_partial_refund','applied'
      );
    END IF;
    UPDATE public.professional_provider_earnings
    SET status='available_for_payout',status_before_dispute=NULL,available_at=now()
    WHERE id=v_earning.id AND status='disputed';
    UPDATE public.professional_project_order_payments
    SET status='partially_refunded',updated_at=now(),reviewed_by=auth.uid(),reviewed_at=now(),
        admin_note='Refund parsial telah ditransfer; referensi: '||trim(p_transfer_reference)
    WHERE id=v_payment.id AND status='disputed_hold';
    UPDATE public.professional_project_orders
    SET status='partially_refunded',updated_at=now()
    WHERE id=v_order.id;
    v_event:='partial_refund_reconciled';
  END IF;

  INSERT INTO public.professional_project_order_finance_events(
    project_order_id,payment_id,actor_user_id,event_type,note,event_data
  ) VALUES (
    v_order.id,v_payment.id,auth.uid(),v_event,
    'Finance mengonfirmasi transfer refund manual.',
    jsonb_build_object('resolution_id',v_resolution.id,
      'refund_amount',v_resolution.customer_refund_amount,
      'transfer_reference',trim(p_transfer_reference),
      'funds_remain_held',false)
  );

  RETURN jsonb_build_object(
    'success',true,'decision_status',
      CASE WHEN v_resolution.customer_refund_amount=v_resolution.gross_amount
        THEN 'full_refund_recorded' ELSE 'partial_refund_recorded' END,
    'funds_remain_held',v_resolution.customer_refund_amount<v_resolution.gross_amount
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_list_professional_project_order_disputes() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_list_professional_project_order_disputes() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_confirm_professional_project_order_refund_transfer(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_confirm_professional_project_order_refund_transfer(uuid,text) TO authenticated;


CREATE OR REPLACE FUNCTION public.admin_process_professional_provider_payout(
  p_payout_id uuid,
  p_new_status text,
  p_rejection_reason text DEFAULT NULL,
  p_provider_reference text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_payout public.professional_provider_payout_requests%ROWTYPE;
  v_allocation record;
  v_reserved_total bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat memproses pencairan Profesional.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_payout FROM public.professional_provider_payout_requests
  WHERE id = p_payout_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permintaan pencairan Profesional tidak ditemukan.' USING ERRCODE = 'P0002';
  END IF;

  IF p_new_status = 'processing' THEN
    IF v_payout.payout_status <> 'requested' THEN
      RAISE EXCEPTION 'Hanya pencairan berstatus requested yang dapat diproses.' USING ERRCODE = '55000';
    END IF;
    UPDATE public.professional_provider_payout_requests
       SET payout_status = 'processing', processed_by_admin_id = auth.uid(), processed_at = now()
     WHERE id = p_payout_id;

  ELSIF p_new_status IN ('rejected','paid') THEN
    IF p_new_status = 'rejected' AND v_payout.payout_status NOT IN ('requested','processing') THEN
      RAISE EXCEPTION 'Status pencairan ini tidak dapat ditolak.' USING ERRCODE = '55000';
    END IF;
    IF p_new_status = 'paid' AND v_payout.payout_status <> 'processing' THEN
      RAISE EXCEPTION 'Pencairan harus berstatus processing sebelum dinyatakan dibayar.' USING ERRCODE = '55000';
    END IF;
    IF p_new_status = 'rejected' AND char_length(trim(coalesce(p_rejection_reason,''))) < 5 THEN
      RAISE EXCEPTION 'Alasan penolakan wajib diisi.' USING ERRCODE = '22023';
    END IF;
    IF p_new_status = 'paid' AND char_length(trim(coalesce(p_provider_reference,''))) < 3 THEN
      RAISE EXCEPTION 'Referensi transfer wajib diisi.' USING ERRCODE = '22023';
    END IF;

    SELECT coalesce(sum(a.allocated_amount), 0)::bigint INTO v_reserved_total
    FROM public.professional_provider_payout_allocations a
    WHERE a.payout_request_id = p_payout_id AND a.status = 'reserved';
    IF v_reserved_total <> v_payout.amount THEN
      RAISE EXCEPTION 'Total alokasi saldo (%) tidak sama dengan nominal pencairan (%); transaksi dibatalkan.',
        v_reserved_total, v_payout.amount USING ERRCODE = '23514';
    END IF;

    IF p_new_status = 'rejected' THEN
      FOR v_allocation IN
        SELECT a.id, a.earning_id, a.allocated_amount
        FROM public.professional_provider_payout_allocations a
        WHERE a.payout_request_id = p_payout_id AND a.status = 'reserved'
        FOR UPDATE
      LOOP
        UPDATE public.professional_provider_earnings
           SET allocated_payout_amount = allocated_payout_amount - v_allocation.allocated_amount
         WHERE id = v_allocation.earning_id
           AND allocated_payout_amount >= v_allocation.allocated_amount;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'Alokasi saldo tidak konsisten; penolakan dibatalkan.' USING ERRCODE = '23514';
        END IF;
        UPDATE public.professional_provider_payout_allocations SET status = 'released' WHERE id = v_allocation.id;
      END LOOP;
      UPDATE public.professional_provider_payout_requests
         SET payout_status = 'rejected', rejection_reason = trim(p_rejection_reason),
             processed_by_admin_id = auth.uid(), processed_at = now()
       WHERE id = p_payout_id;
    ELSE
      FOR v_allocation IN
        SELECT a.id, a.earning_id, a.allocated_amount
        FROM public.professional_provider_payout_allocations a
        WHERE a.payout_request_id = p_payout_id AND a.status = 'reserved'
        FOR UPDATE
      LOOP
        UPDATE public.professional_provider_earnings
           SET allocated_payout_amount = allocated_payout_amount - v_allocation.allocated_amount,
               paid_out_amount = paid_out_amount + v_allocation.allocated_amount,
               status = CASE
                 WHEN net_earning - coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id=v_allocation.earning_id AND adj.status='applied'),0) = paid_out_amount + v_allocation.allocated_amount THEN 'paid_out'
                 ELSE 'partially_paid_out'
               END
         WHERE id = v_allocation.earning_id
           AND allocated_payout_amount >= v_allocation.allocated_amount;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'Alokasi saldo tidak konsisten; penyelesaian pencairan dibatalkan.' USING ERRCODE = '23514';
        END IF;
        UPDATE public.professional_provider_payout_allocations SET status = 'paid' WHERE id = v_allocation.id;
      END LOOP;
      IF NOT EXISTS (
        SELECT 1 FROM public.professional_provider_payout_allocations
        WHERE payout_request_id = p_payout_id AND status = 'paid'
      ) THEN
        RAISE EXCEPTION 'Tidak ada alokasi saldo untuk pencairan ini.' USING ERRCODE = '23514';
      END IF;
      UPDATE public.professional_provider_payout_requests
         SET payout_status = 'paid', payout_provider_ref = trim(p_provider_reference),
             paid_at = now(), processed_by_admin_id = auth.uid(), processed_at = now(),
             rejection_reason = NULL
       WHERE id = p_payout_id;
    END IF;
  ELSE
    RAISE EXCEPTION 'Transisi status pencairan Profesional tidak diizinkan.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.admin_audit_logs(admin_user_id, action_type, target_table, target_id, old_data, new_data)
  VALUES (
    auth.uid(), 'admin_process_professional_provider_payout',
    'professional_provider_payout_requests', p_payout_id::text,
    to_jsonb(v_payout),
    (SELECT to_jsonb(pr) FROM public.professional_provider_payout_requests pr WHERE pr.id = p_payout_id)
  );
  RETURN TRUE;
END;
$function$;
REVOKE ALL ON FUNCTION public.admin_process_professional_provider_payout(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_process_professional_provider_payout(uuid,text,text,text) TO authenticated;

COMMIT;
