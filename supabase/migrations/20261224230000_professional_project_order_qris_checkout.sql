-- Isolated manual-QRIS checkout for accepted Professional project orders.
-- This deliberately does not write to public.bookings or public.payments:
-- those tables invoke Activity-only accounting triggers.
BEGIN;

CREATE TABLE IF NOT EXISTS public.professional_project_order_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_order_id uuid NOT NULL UNIQUE
    REFERENCES public.professional_project_orders(id) ON DELETE RESTRICT,
  customer_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  provider_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  amount bigint NOT NULL CHECK (amount > 0),
  payment_method text NOT NULL DEFAULT 'manual_qris'
    CHECK (payment_method = 'manual_qris'),
  status text NOT NULL DEFAULT 'awaiting_proof'
    CHECK (status IN ('awaiting_proof','pending_review','settled_held','rejected','refund_review','refunded','disputed_hold')),
  proof_storage_path text,
  transfer_reference text,
  customer_message text,
  submitted_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  admin_note text,
  settled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_project_order_payment_parties_check
    CHECK (customer_user_id <> provider_user_id),
  CONSTRAINT professional_project_order_payment_proof_check
    CHECK (
      (status = 'awaiting_proof' AND proof_storage_path IS NULL)
      OR (status <> 'awaiting_proof' AND proof_storage_path IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS professional_project_order_payments_customer_idx
  ON public.professional_project_order_payments(customer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS professional_project_order_payments_status_idx
  ON public.professional_project_order_payments(status, created_at);

-- Extend the existing Professional payout ledger with a second, mutually exclusive
-- source type. Existing booking-backed earnings and payout functions keep using the
-- same rows; project orders now become eligible for the same payout engine.
ALTER TABLE public.professional_provider_earnings
  ALTER COLUMN booking_id DROP NOT NULL;

ALTER TABLE public.professional_provider_earnings
  ADD COLUMN IF NOT EXISTS project_order_id uuid
    REFERENCES public.professional_project_orders(id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS professional_provider_earnings_project_order_unique
  ON public.professional_provider_earnings(project_order_id)
  WHERE project_order_id IS NOT NULL;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_provider_earnings'::regclass
      AND conname = 'professional_provider_earnings_exactly_one_source_check'
  ) THEN
    ALTER TABLE public.professional_provider_earnings
      ADD CONSTRAINT professional_provider_earnings_exactly_one_source_check
      CHECK ((booking_id IS NOT NULL AND project_order_id IS NULL)
          OR (booking_id IS NULL AND project_order_id IS NOT NULL));
  END IF;
END;
$constraint$;

CREATE OR REPLACE FUNCTION public.guard_professional_provider_earning_source()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_booking record;
  v_order record;
BEGIN
  IF TG_OP = 'UPDATE'
     AND (NEW.booking_id IS DISTINCT FROM OLD.booking_id
       OR NEW.project_order_id IS DISTINCT FROM OLD.project_order_id
       OR NEW.provider_user_id IS DISTINCT FROM OLD.provider_user_id) THEN
    RAISE EXCEPTION 'Sumber transaksi dan penyedia pada ledger Profesional tidak dapat diubah.'
      USING ERRCODE = '55000';
  END IF;

  IF NEW.project_order_id IS NOT NULL THEN
    IF NEW.booking_id IS NOT NULL THEN
      RAISE EXCEPTION 'Ledger hanya boleh memiliki satu sumber transaksi.'
        USING ERRCODE = '23514';
    END IF;
    SELECT provider_id, agreed_amount
      INTO v_order
    FROM public.professional_project_orders
    WHERE id = NEW.project_order_id
    FOR KEY SHARE;

    IF NOT FOUND OR v_order.provider_id IS DISTINCT FROM NEW.provider_user_id THEN
      RAISE EXCEPTION 'Ledger proyek harus terhubung ke pesanan dan penyedia Profesional yang benar.'
        USING ERRCODE = '23514';
    END IF;
    IF NEW.gross_earning <> v_order.agreed_amount
       OR NEW.platform_fee_amount <> round(NEW.gross_earning * 0.20)::bigint
       OR NEW.net_earning <> NEW.gross_earning - round(NEW.gross_earning * 0.20)::bigint THEN
      RAISE EXCEPTION 'Ledger proyek harus sama dengan snapshot harga dan pembagian internal 20/80.'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    SELECT booking_kind, professional_provider_user_id_snapshot,
           gross_amount, platform_fee_amount, talent_gross_share
      INTO v_booking
    FROM public.bookings
    WHERE id = NEW.booking_id
    FOR KEY SHARE;

    IF NOT FOUND
       OR v_booking.booking_kind <> 'professional_service'
       OR v_booking.professional_provider_user_id_snapshot IS DISTINCT FROM NEW.provider_user_id THEN
      RAISE EXCEPTION 'Ledger booking hanya boleh terhubung ke booking Profesional dan penyedia yang tercatat pada snapshot booking.'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.gross_earning <> v_booking.gross_amount
       OR NEW.platform_fee_amount <> v_booking.platform_fee_amount
       OR NEW.net_earning <> v_booking.talent_gross_share
       OR NEW.platform_fee_amount <> round(NEW.gross_earning * 0.20)::bigint
       OR NEW.net_earning <> NEW.gross_earning - round(NEW.gross_earning * 0.20)::bigint THEN
      RAISE EXCEPTION 'Ledger Profesional harus sama dengan snapshot booking dan pembagian internal 20/80.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_professional_provider_earning_source
  ON public.professional_provider_earnings;
CREATE TRIGGER trg_guard_professional_provider_earning_source
BEFORE INSERT OR UPDATE OF booking_id, project_order_id, provider_user_id,
  gross_earning, platform_fee_amount, net_earning
ON public.professional_provider_earnings
FOR EACH ROW
EXECUTE FUNCTION public.guard_professional_provider_earning_source();

CREATE TABLE IF NOT EXISTS public.professional_project_order_finance_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_order_id uuid NOT NULL REFERENCES public.professional_project_orders(id) ON DELETE RESTRICT,
  payment_id uuid REFERENCES public.professional_project_order_payments(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN ('payment_proof_submitted','payment_approved','payment_rejected','dispute_opened','refund_review_opened','refund_approved','refund_rejected')),
  note text,
  event_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Private evidence bucket: each customer can upload/read only within their own folder;
-- Finance can inspect evidence for manual settlement review.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'professional-project-payment-proofs',
  'professional-project-payment-proofs',
  false,
  10485760,
  ARRAY['image/jpeg','image/png','image/webp','application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','application/pdf'];

DROP POLICY IF EXISTS professional_project_payment_proofs_customer_insert ON storage.objects;
CREATE POLICY professional_project_payment_proofs_customer_insert
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'professional-project-payment-proofs'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS professional_project_payment_proofs_customer_read ON storage.objects;
CREATE POLICY professional_project_payment_proofs_customer_read
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'professional-project-payment-proofs'
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR public.has_admin_permission('finance')
  )
);

ALTER TABLE public.professional_project_order_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional_project_order_finance_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_project_order_payments,
  public.professional_project_order_finance_events
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.professional_project_order_payments,
  public.professional_project_order_finance_events TO service_role;

CREATE OR REPLACE FUNCTION public.create_professional_project_order_payment(
  p_project_order_id uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_order public.professional_project_orders%ROWTYPE;
  v_payment public.professional_project_order_payments%ROWTYPE;
  v_qris_active boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_order
  FROM public.professional_project_orders
  WHERE id = p_project_order_id
  FOR UPDATE;
  IF NOT FOUND OR v_order.customer_id <> auth.uid() THEN
    RAISE EXCEPTION 'Pesanan proyek tidak ditemukan.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid() AND u.account_status::text = 'active'
  ) THEN
    RAISE EXCEPTION 'Akun Customer tidak aktif.' USING ERRCODE = '42501';
  END IF;
  IF v_order.status NOT IN ('awaiting_payment_activation','payment_pending') THEN
    RAISE EXCEPTION 'Pesanan ini tidak dapat memulai pembayaran.' USING ERRCODE = '55000';
  END IF;

  SELECT is_active INTO v_qris_active
  FROM public.qris_payment_settings WHERE id IS TRUE;
  IF COALESCE(v_qris_active,FALSE) IS NOT TRUE THEN
    RAISE EXCEPTION 'Pembayaran QRIS sedang tidak tersedia.' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.professional_project_order_payments
    (project_order_id,customer_user_id,provider_user_id,amount)
  VALUES (v_order.id,v_order.customer_id,v_order.provider_id,v_order.agreed_amount)
  ON CONFLICT (project_order_id) DO NOTHING;

  SELECT * INTO STRICT v_payment
  FROM public.professional_project_order_payments
  WHERE project_order_id = v_order.id
  FOR UPDATE;

  IF v_payment.status NOT IN ('awaiting_proof','rejected') THEN
    RAISE EXCEPTION 'Pembayaran pesanan ini sudah diajukan atau diselesaikan.' USING ERRCODE = '55000';
  END IF;

  UPDATE public.professional_project_orders
  SET status = 'payment_pending', updated_at = now()
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'success',true,'payment_id',v_payment.id,
    'project_order_id',v_order.id,'amount',v_order.agreed_amount,
    'payment_method','manual_qris','status',v_payment.status
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_professional_project_order_payment_proof(
  p_payment_id uuid,
  p_proof_storage_path text,
  p_transfer_reference text DEFAULT NULL,
  p_customer_message text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_payment public.professional_project_order_payments%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;
  IF p_proof_storage_path IS NULL
     OR length(p_proof_storage_path) > 1024
     OR p_proof_storage_path !~ ('^' || auth.uid()::text || '/[A-Za-z0-9][A-Za-z0-9._/-]{0,900}$')
     OR p_proof_storage_path ~ '(^|/)\.\.(/|$)'
     OR p_proof_storage_path ~ '//'
     OR NOT EXISTS (
       SELECT 1 FROM storage.objects o
       WHERE o.bucket_id = 'professional-project-payment-proofs'
         AND o.name = p_proof_storage_path
     )
     OR length(trim(coalesce(p_transfer_reference,''))) > 160
     OR length(trim(coalesce(p_customer_message,''))) > 1000 THEN
    RAISE EXCEPTION 'Bukti atau rincian pembayaran tidak valid.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_payment
  FROM public.professional_project_order_payments
  WHERE id = p_payment_id
  FOR UPDATE;
  IF NOT FOUND OR v_payment.customer_user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Pembayaran tidak ditemukan.' USING ERRCODE = '42501';
  END IF;
  IF v_payment.status NOT IN ('awaiting_proof','rejected') THEN
    RAISE EXCEPTION 'Bukti pembayaran tidak dapat diubah pada status ini.' USING ERRCODE = '55000';
  END IF;

  UPDATE public.professional_project_order_payments
  SET proof_storage_path = p_proof_storage_path,
      transfer_reference = nullif(trim(coalesce(p_transfer_reference,'')),''),
      customer_message = nullif(trim(coalesce(p_customer_message,'')),''),
      status = 'pending_review', submitted_at = now(),
      reviewed_by = NULL, reviewed_at = NULL, admin_note = NULL,
      updated_at = now()
  WHERE id = p_payment_id;

  INSERT INTO public.professional_project_order_finance_events
    (project_order_id,payment_id,actor_user_id,event_type,note)
  VALUES (v_payment.project_order_id,p_payment_id,auth.uid(),
    'payment_proof_submitted','Customer mengirim bukti pembayaran QRIS.');

  RETURN TRUE;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_professional_project_order_payment(
  p_payment_id uuid,
  p_decision text,
  p_admin_note text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_payment public.professional_project_order_payments%ROWTYPE;
  v_order public.professional_project_orders%ROWTYPE;
  v_fee bigint;
  v_provider_net bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat memeriksa pembayaran proyek Profesional.' USING ERRCODE = '42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approve','reject')
     OR length(trim(coalesce(p_admin_note,''))) < 5
     OR length(trim(p_admin_note)) > 2000 THEN
    RAISE EXCEPTION 'Keputusan atau catatan Admin tidak valid.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_payment
  FROM public.professional_project_order_payments
  WHERE id = p_payment_id
  FOR UPDATE;
  IF NOT FOUND OR v_payment.status <> 'pending_review' THEN
    RAISE EXCEPTION 'Pembayaran tidak ditemukan atau tidak sedang menunggu pemeriksaan.' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO v_order
  FROM public.professional_project_orders
  WHERE id = v_payment.project_order_id
  FOR UPDATE;
  IF NOT FOUND OR v_order.customer_id <> v_payment.customer_user_id
     OR v_order.provider_id <> v_payment.provider_user_id
     OR v_order.agreed_amount <> v_payment.amount
     OR v_order.status <> 'payment_pending' THEN
    RAISE EXCEPTION 'Snapshot pesanan dan pembayaran tidak cocok.' USING ERRCODE = '23514';
  END IF;

  IF p_decision = 'reject' THEN
    UPDATE public.professional_project_order_payments
    SET status = 'rejected', reviewed_by = auth.uid(),
        reviewed_at = now(), admin_note = trim(p_admin_note), updated_at = now()
    WHERE id = p_payment_id;
    UPDATE public.professional_project_orders
    SET status = 'awaiting_payment_activation', updated_at = now()
    WHERE id = v_order.id;
    INSERT INTO public.professional_project_order_finance_events
      (project_order_id,payment_id,actor_user_id,event_type,note)
    VALUES (v_order.id,p_payment_id,auth.uid(),'payment_rejected',trim(p_admin_note));
    RETURN TRUE;
  END IF;

  -- Fixed platform share is internal accounting only; never returned to customer UI.
  v_fee := round(v_payment.amount::numeric * 0.20)::bigint;
  v_provider_net := v_payment.amount - v_fee;

  UPDATE public.professional_project_order_payments
  SET status = 'settled_held', reviewed_by = auth.uid(),
      reviewed_at = now(), settled_at = now(),
      admin_note = trim(p_admin_note), updated_at = now()
  WHERE id = p_payment_id;

  INSERT INTO public.professional_provider_earnings
    (project_order_id,provider_user_id,gross_earning,platform_fee_amount,net_earning,status)
  VALUES (v_order.id,v_order.provider_id,v_payment.amount,v_fee,v_provider_net,'held_in_escrow')
  ON CONFLICT (project_order_id) WHERE project_order_id IS NOT NULL DO NOTHING;

  UPDATE public.professional_project_orders
  SET status = 'in_progress', updated_at = now()
  WHERE id = v_order.id;

  INSERT INTO public.professional_project_order_finance_events
    (project_order_id,payment_id,actor_user_id,event_type,note,event_data)
  VALUES (v_order.id,p_payment_id,auth.uid(),'payment_approved',trim(p_admin_note),
    jsonb_build_object('gross_amount',v_payment.amount,'provider_net_amount',v_provider_net,'funds_status','held_in_escrow'));

  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_professional_project_order_payment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_professional_project_order_payment(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.submit_professional_project_order_payment_proof(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_professional_project_order_payment_proof(uuid,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_review_professional_project_order_payment(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_professional_project_order_payment(uuid,text,text) TO authenticated;

COMMENT ON TABLE public.professional_project_order_payments IS
  'Dedicated QRIS payment proof and Finance review for Professional project orders; never writes shared Activity payments.';
COMMENT ON FUNCTION public.admin_review_professional_project_order_payment(uuid,text,text) IS
  'Finance-only manual QRIS review. Approval creates an isolated 80/20 held ledger entry and starts project work; does not release or pay out funds.';

COMMIT;
)
     OR p_proof_storage_path ~ '(^|/)\.\.(/|$)'
     OR p_proof_storage_path ~ '//'
     OR NOT EXISTS (
       SELECT 1 FROM storage.objects o
       WHERE o.bucket_id = 'professional-project-payment-proofs'
         AND o.name = p_proof_storage_path
     )
     OR length(trim(coalesce(p_transfer_reference,''))) > 160
     OR length(trim(coalesce(p_customer_message,''))) > 1000 THEN
    RAISE EXCEPTION 'Bukti atau rincian pembayaran tidak valid.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_payment
  FROM public.professional_project_order_payments
  WHERE id = p_payment_id
  FOR UPDATE;
  IF NOT FOUND OR v_payment.customer_user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Pembayaran tidak ditemukan.' USING ERRCODE = '42501';
  END IF;
  IF v_payment.status NOT IN ('awaiting_proof','rejected') THEN
    RAISE EXCEPTION 'Bukti pembayaran tidak dapat diubah pada status ini.' USING ERRCODE = '55000';
  END IF;

  UPDATE public.professional_project_order_payments
  SET proof_storage_path = p_proof_storage_path,
      transfer_reference = nullif(trim(coalesce(p_transfer_reference,'')),''),
      customer_message = nullif(trim(coalesce(p_customer_message,'')),''),
      status = 'pending_review', submitted_at = now(),
      reviewed_by = NULL, reviewed_at = NULL, admin_note = NULL,
      updated_at = now()
  WHERE id = p_payment_id;

  INSERT INTO public.professional_project_order_finance_events
    (project_order_id,payment_id,actor_user_id,event_type,note)
  VALUES (v_payment.project_order_id,p_payment_id,auth.uid(),
    'payment_proof_submitted','Customer mengirim bukti pembayaran QRIS.');

  RETURN TRUE;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_professional_project_order_payment(
  p_payment_id uuid,
  p_decision text,
  p_admin_note text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_payment public.professional_project_order_payments%ROWTYPE;
  v_order public.professional_project_orders%ROWTYPE;
  v_fee bigint;
  v_provider_net bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat memeriksa pembayaran proyek Profesional.' USING ERRCODE = '42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approve','reject')
     OR length(trim(coalesce(p_admin_note,''))) < 5
     OR length(trim(p_admin_note)) > 2000 THEN
    RAISE EXCEPTION 'Keputusan atau catatan Admin tidak valid.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_payment
  FROM public.professional_project_order_payments
  WHERE id = p_payment_id
  FOR UPDATE;
  IF NOT FOUND OR v_payment.status <> 'pending_review' THEN
    RAISE EXCEPTION 'Pembayaran tidak ditemukan atau tidak sedang menunggu pemeriksaan.' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO v_order
  FROM public.professional_project_orders
  WHERE id = v_payment.project_order_id
  FOR UPDATE;
  IF NOT FOUND OR v_order.customer_id <> v_payment.customer_user_id
     OR v_order.provider_id <> v_payment.provider_user_id
     OR v_order.agreed_amount <> v_payment.amount
     OR v_order.status <> 'payment_pending' THEN
    RAISE EXCEPTION 'Snapshot pesanan dan pembayaran tidak cocok.' USING ERRCODE = '23514';
  END IF;

  IF p_decision = 'reject' THEN
    UPDATE public.professional_project_order_payments
    SET status = 'rejected', reviewed_by = auth.uid(),
        reviewed_at = now(), admin_note = trim(p_admin_note), updated_at = now()
    WHERE id = p_payment_id;
    UPDATE public.professional_project_orders
    SET status = 'awaiting_payment_activation', updated_at = now()
    WHERE id = v_order.id;
    INSERT INTO public.professional_project_order_finance_events
      (project_order_id,payment_id,actor_user_id,event_type,note)
    VALUES (v_order.id,p_payment_id,auth.uid(),'payment_rejected',trim(p_admin_note));
    RETURN TRUE;
  END IF;

  -- Fixed platform share is internal accounting only; never returned to customer UI.
  v_fee := round(v_payment.amount::numeric * 0.20)::bigint;
  v_provider_net := v_payment.amount - v_fee;

  UPDATE public.professional_project_order_payments
  SET status = 'settled_held', reviewed_by = auth.uid(),
      reviewed_at = now(), settled_at = now(),
      admin_note = trim(p_admin_note), updated_at = now()
  WHERE id = p_payment_id;

  INSERT INTO public.professional_provider_earnings
    (project_order_id,provider_user_id,gross_earning,platform_fee_amount,net_earning,status)
  VALUES (v_order.id,v_order.provider_id,v_payment.amount,v_fee,v_provider_net,'held_in_escrow')
  ON CONFLICT (project_order_id) WHERE project_order_id IS NOT NULL DO NOTHING;

  UPDATE public.professional_project_orders
  SET status = 'in_progress', updated_at = now()
  WHERE id = v_order.id;

  INSERT INTO public.professional_project_order_finance_events
    (project_order_id,payment_id,actor_user_id,event_type,note,event_data)
  VALUES (v_order.id,p_payment_id,auth.uid(),'payment_approved',trim(p_admin_note),
    jsonb_build_object('gross_amount',v_payment.amount,'provider_net_amount',v_provider_net,'funds_status','held_in_escrow'));

  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_professional_project_order_payment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_professional_project_order_payment(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.submit_professional_project_order_payment_proof(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_professional_project_order_payment_proof(uuid,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_review_professional_project_order_payment(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_professional_project_order_payment(uuid,text,text) TO authenticated;

COMMENT ON TABLE public.professional_project_order_payments IS
  'Dedicated QRIS payment proof and Finance review for Professional project orders; never writes shared Activity payments.';
COMMENT ON FUNCTION public.admin_review_professional_project_order_payment(uuid,text,text) IS
  'Finance-only manual QRIS review. Approval creates an isolated 80/20 held ledger entry and starts project work; does not release or pay out funds.';

COMMIT;
