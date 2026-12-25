-- Partial refund adjustments integrated with the current shared payout allocator.
-- Retains the Finance-verified payout destination and legal-name checks.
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
      FROM public.professional_provider_earnings
      WHERE provider_user_id = NEW.professional_provider_user_id
        AND status IN ('available_for_payout','partially_paid_out')
        AND net_earning > allocated_payout_amount + paid_out_amount + coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id = id AND adj.status = 'applied'), 0)
      ORDER BY available_at ASC NULLS LAST, created_at ASC, id
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining <= 0;
      v_free := v_earning.net_earning - v_earning.allocated_payout_amount - v_earning.paid_out_amount - coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id = v_earning.id AND adj.status = 'applied'), 0);
      v_take := least(v_remaining,v_free);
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

CREATE OR REPLACE FUNCTION public.request_professional_payout(p_amount bigint, p_idempotency_key uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid:=auth.uid();
  d public.professional_provider_payout_destinations%ROWTYPE;
  v_existing public.payout_requests%ROWTYPE;
  v_id uuid;
  v_available bigint;
  v_legal_name text;
  v_number text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000'; END IF;
  IF p_amount IS NULL OR p_amount<100000 THEN RAISE EXCEPTION 'Minimal pencairan saldo adalah Rp100.000.' USING ERRCODE='22023'; END IF;
  IF p_idempotency_key IS NULL THEN RAISE EXCEPTION 'Kunci idempotensi wajib tersedia.' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,0));

  -- Resolve the currently Finance-verified destination before idempotency lookup,
  -- so retries compare against a populated, current destination snapshot.
  SELECT * INTO d FROM public.professional_provider_payout_destinations
  WHERE provider_user_id=v_actor AND status='verified'
  ORDER BY reviewed_at DESC,id DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rekening pencairan harus diverifikasi Finance.' USING ERRCODE='42501'; END IF;

  SELECT * INTO v_existing FROM public.payout_requests
  WHERE idempotency_key=p_idempotency_key FOR UPDATE;
  IF FOUND THEN
    IF v_existing.beneficiary_kind IS DISTINCT FROM 'professional'
       OR v_existing.professional_provider_user_id IS DISTINCT FROM v_actor
       OR v_existing.amount<>p_amount
       OR v_existing.payout_destination_id IS DISTINCT FROM d.id
       OR v_existing.bank_name IS DISTINCT FROM d.bank_name
       OR v_existing.bank_account_number IS DISTINCT FROM d.bank_account_number
       OR v_existing.bank_account_holder_name IS DISTINCT FROM d.bank_account_holder_name THEN
      RAISE EXCEPTION 'Kunci idempotensi sudah digunakan untuk payout berbeda.' USING ERRCODE='23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  SELECT ui.full_legal_name INTO v_legal_name
  FROM public.user_identities ui
  WHERE ui.id=v_actor AND ui.ktp_verification_status::text='verified';
  IF NULLIF(trim(d.ownership_proof_path),'') IS NULL
    OR NULLIF(trim(d.bank_account_holder_name),'') IS NULL
    OR NULLIF(trim(v_legal_name),'') IS NULL
    OR upper(regexp_replace(trim(d.bank_account_holder_name),'[^[:alnum:]]','','g'))<>
       upper(regexp_replace(trim(v_legal_name),'[^[:alnum:]]','','g')) THEN
    RAISE EXCEPTION 'Nama pemilik rekening harus sama dengan KTP terverifikasi.' USING ERRCODE='42501';
  END IF;

  IF NOT EXISTS(
    SELECT 1 FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id=p.user_id
    WHERE p.user_id=v_actor AND p.review_status='approved'
      AND p.is_profile_complete IS TRUE AND u.account_status::text='active'
      AND u.is_verified_18 IS TRUE
  ) THEN RAISE EXCEPTION 'Penyedia Profesional belum memenuhi syarat pencairan.' USING ERRCODE='42501'; END IF;

  PERFORM 1 FROM public.professional_provider_earnings
  WHERE provider_user_id=v_actor AND status IN ('available_for_payout','partially_paid_out')
    AND net_earning>allocated_payout_amount+paid_out_amount+coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id=professional_provider_earnings.id AND adj.status='applied'),0)
  ORDER BY available_at ASC NULLS LAST,created_at ASC,id FOR UPDATE;
  SELECT coalesce(sum(net_earning-allocated_payout_amount-paid_out_amount-coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id=professional_provider_earnings.id AND adj.status='applied'),0)),0)::bigint
    INTO v_available
  FROM public.professional_provider_earnings
  WHERE provider_user_id=v_actor AND status IN ('available_for_payout','partially_paid_out')
    AND net_earning>allocated_payout_amount+paid_out_amount+coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id=professional_provider_earnings.id AND adj.status='applied'),0);
  IF p_amount>v_available THEN RAISE EXCEPTION 'Saldo Profesional tidak mencukupi. Tersedia Rp%.',v_available USING ERRCODE='22023'; END IF;

  v_number:='YK'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,18));
  INSERT INTO public.payout_requests(
    payout_number,talent_id,professional_provider_user_id,beneficiary_kind,amount,
    bank_name,bank_account_number,bank_account_holder_name,idempotency_key,payout_destination_id
  ) VALUES(
    v_number,NULL,v_actor,'professional',p_amount,d.bank_name,d.bank_account_number,
    d.bank_account_holder_name,p_idempotency_key,d.id
  ) ON CONFLICT(idempotency_key) DO NOTHING RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT * INTO v_existing FROM public.payout_requests WHERE idempotency_key=p_idempotency_key FOR UPDATE;
    IF NOT FOUND OR v_existing.beneficiary_kind IS DISTINCT FROM 'professional'
      OR v_existing.professional_provider_user_id IS DISTINCT FROM v_actor
      OR v_existing.amount<>p_amount
      OR v_existing.payout_destination_id IS DISTINCT FROM d.id
      OR v_existing.bank_name IS DISTINCT FROM d.bank_name
      OR v_existing.bank_account_number IS DISTINCT FROM d.bank_account_number
      OR v_existing.bank_account_holder_name IS DISTINCT FROM d.bank_account_holder_name THEN
      RAISE EXCEPTION 'Konflik kunci idempotensi payout Profesional.' USING ERRCODE='23505';
    END IF;
    RETURN v_existing.id;
  END IF;
  RETURN v_id;
END;
$function$;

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
              status=CASE WHEN paid_out_amount+a.allocated_amount>=net_earning-coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id=professional_provider_earnings.id AND adj.status='applied'),0) THEN 'paid_out' ELSE 'partially_paid_out' END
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

CREATE OR REPLACE FUNCTION public.get_my_professional_provider_finance_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  actor uuid:=auth.uid();
  v_available bigint:=0; v_held bigint:=0; v_disputed bigint:=0; v_paid bigint:=0;
  v_pending bigint:=0; v_payouts jsonb:='[]'::jsonb;
  v_completions jsonb:='[]'::jsonb; v_deliverables jsonb:='[]'::jsonb;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.professional_provider_profiles p JOIN public.users u ON u.id=p.user_id
    WHERE p.user_id=actor AND u.account_status::text='active') THEN
    RAISE EXCEPTION 'Akun penyedia Profesional aktif tidak ditemukan.' USING ERRCODE='42501';
  END IF;
  SELECT
    coalesce(sum(CASE WHEN status IN ('available_for_payout','partially_paid_out')
      THEN net_earning-allocated_payout_amount-paid_out_amount-coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id=professional_provider_earnings.id AND adj.status='applied'),0) ELSE 0 END),0)::bigint,
    coalesce(sum(CASE WHEN status='held_in_escrow' THEN net_earning-allocated_payout_amount-paid_out_amount-coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id=professional_provider_earnings.id AND adj.status='applied'),0) ELSE 0 END),0)::bigint,
    coalesce(sum(CASE WHEN status IN ('disputed','disputed_hold') THEN net_earning-allocated_payout_amount-paid_out_amount-coalesce((SELECT sum(adj.amount) FROM public.professional_provider_earning_adjustments adj WHERE adj.earning_id=professional_provider_earnings.id AND adj.status='applied'),0) ELSE 0 END),0)::bigint,
    coalesce(sum(paid_out_amount),0)::bigint
  INTO v_available,v_held,v_disputed,v_paid
  FROM public.professional_provider_earnings WHERE provider_user_id=actor;

  SELECT coalesce(sum(amount),0)::bigint INTO v_pending
  FROM public.payout_requests WHERE professional_provider_user_id=actor
    AND payout_status IN ('requested'::public.payout_status_type,'processing'::public.payout_status_type);

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',x.id,'payout_number',x.payout_number,'amount',x.amount,
    'status',CASE WHEN x.payout_status='completed_provider_confirmed'::public.payout_status_type THEN 'paid' ELSE x.payout_status::text END,
    'rejection_reason',x.rejection_reason,'created_at',x.created_at,'paid_at',x.provider_confirmed_at
  ) ORDER BY x.created_at DESC),'[]'::jsonb) INTO v_payouts
  FROM (SELECT id,payout_number,amount,payout_status,rejection_reason,created_at,provider_confirmed_at
    FROM public.payout_requests WHERE professional_provider_user_id=actor
    ORDER BY created_at DESC LIMIT 20) x;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.id,'booking_id',x.booking_id,'status',x.status,
    'submitted_at',x.submitted_at,'customer_response_deadline',x.customer_response_deadline,
    'customer_confirmed_at',x.customer_confirmed_at) ORDER BY x.submitted_at DESC),'[]'::jsonb)
  INTO v_completions
  FROM (SELECT id,booking_id,status,submitted_at,customer_response_deadline,customer_confirmed_at
    FROM public.professional_completion_requests WHERE provider_user_id=actor ORDER BY submitted_at DESC LIMIT 20) x;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.id,'booking_id',x.booking_id,'version',x.version,
    'status',x.status,'submitted_at',x.submitted_at,'customer_decision_at',x.customer_decision_at,
    'customer_feedback',x.customer_feedback,'updated_at',x.updated_at) ORDER BY x.updated_at DESC),'[]'::jsonb)
  INTO v_deliverables
  FROM (SELECT id,booking_id,version,status,submitted_at,customer_decision_at,customer_feedback,updated_at
    FROM public.professional_project_deliverables WHERE provider_user_id=actor ORDER BY updated_at DESC LIMIT 20) x;

  RETURN jsonb_build_object('available_balance',v_available,'held_balance',v_held,
    'disputed_balance',v_disputed,'paid_out_total',v_paid,'pending_payout_total',v_pending,
    'payout_requests',v_payouts,'completion_requests',v_completions,'project_deliverables',v_deliverables);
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


COMMIT;
