-- Timestamped replay copy of legacy migration 28_manual_qris_payment_workflow.sql.
-- The legacy filename is ignored by timestamp-only clean database replay.
-- Idempotent guards allow safe application where the legacy objects already exist.

CREATE TABLE IF NOT EXISTS public.qris_payment_settings (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id = TRUE),
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  image_path TEXT,
  merchant_name TEXT,
  merchant_identifier TEXT,
  instructions TEXT NOT NULL DEFAULT 'Scan QRIS, bayar sesuai nominal, lalu unggah bukti pembayaran.',
  updated_by UUID REFERENCES public.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (NOT is_active OR image_path IS NOT NULL)
);
INSERT INTO public.qris_payment_settings (id, is_active)
VALUES (TRUE, FALSE) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.qris_payment_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id),
  customer_id UUID NOT NULL REFERENCES public.users(id),
  proof_storage_path TEXT NOT NULL,
  claimed_amount BIGINT NOT NULL CHECK (claimed_amount > 0),
  transfer_reference TEXT,
  status TEXT NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review', 'approved', 'rejected')),
  admin_user_id UUID REFERENCES public.users(id),
  admin_notes TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((status = 'pending_review' AND admin_user_id IS NULL AND reviewed_at IS NULL)
      OR (status <> 'pending_review' AND admin_user_id IS NOT NULL AND reviewed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_qris_submissions_status_created
  ON public.qris_payment_submissions(status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_qris_one_pending_submission_per_booking
  ON public.qris_payment_submissions(booking_id) WHERE status = 'pending_review';

CREATE TABLE IF NOT EXISTS public.qris_payment_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NOT NULL REFERENCES public.users(id),
  action TEXT NOT NULL CHECK (action IN ('settings_changed', 'payment_approved', 'payment_rejected')),
  booking_id UUID REFERENCES public.bookings(id),
  submission_id UUID REFERENCES public.qris_payment_submissions(id),
  old_values JSONB,
  new_values JSONB,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_qris_audit_created ON public.qris_payment_audit_logs(created_at DESC);

ALTER TABLE public.qris_payment_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qris_payment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qris_payment_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.qris_payment_settings, public.qris_payment_submissions, public.qris_payment_audit_logs FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='qris_payment_settings' AND policyname='qris_settings_read_active_or_admin') THEN
    CREATE POLICY qris_settings_read_active_or_admin ON public.qris_payment_settings
      FOR SELECT TO authenticated USING (is_active OR public.is_admin());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='qris_payment_settings' AND policyname='qris_settings_admin_update') THEN
    CREATE POLICY qris_settings_admin_update ON public.qris_payment_settings
      FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='qris_payment_settings' AND policyname='qris_settings_admin_insert') THEN
    CREATE POLICY qris_settings_admin_insert ON public.qris_payment_settings
      FOR INSERT TO authenticated WITH CHECK (public.is_admin());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='qris_payment_submissions' AND policyname='qris_submissions_read_owner_or_admin') THEN
    CREATE POLICY qris_submissions_read_owner_or_admin ON public.qris_payment_submissions
      FOR SELECT TO authenticated USING (customer_id = auth.uid() OR public.is_admin());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='qris_payment_audit_logs' AND policyname='qris_audit_read_admin') THEN
    CREATE POLICY qris_audit_read_admin ON public.qris_payment_audit_logs
      FOR SELECT TO authenticated USING (public.is_admin());
  END IF;
END $$;

GRANT SELECT ON public.qris_payment_settings, public.qris_payment_submissions, public.qris_payment_audit_logs TO authenticated;
GRANT UPDATE, INSERT ON public.qris_payment_settings TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('qris-payment-proofs', 'qris-payment-proofs', FALSE, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = FALSE, file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='qris_proof_upload_own_booking') THEN
    CREATE POLICY qris_proof_upload_own_booking ON storage.objects
      FOR INSERT TO authenticated WITH CHECK (
        bucket_id = 'qris-payment-proofs'
        AND EXISTS (SELECT 1 FROM public.bookings b
          WHERE b.id::text = (storage.foldername(name))[1]
            AND b.customer_id = auth.uid()
            AND b.status = 'pending_payment'::public.booking_status_type)
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='qris_proof_read_owner_or_admin') THEN
    CREATE POLICY qris_proof_read_owner_or_admin ON storage.objects
      FOR SELECT TO authenticated USING (
        bucket_id = 'qris-payment-proofs'
        AND (public.is_admin() OR EXISTS (
          SELECT 1 FROM public.qris_payment_submissions s
          WHERE s.proof_storage_path = name AND s.customer_id = auth.uid()
        ))
      );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.submit_qris_payment_proof(
  p_booking_id UUID, p_proof_storage_path TEXT, p_claimed_amount BIGINT,
  p_transfer_reference TEXT DEFAULT NULL
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_settings public.qris_payment_settings%ROWTYPE;
  v_submission_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  IF p_claimed_amount IS NULL OR p_claimed_amount <= 0 THEN RAISE EXCEPTION 'Nominal pembayaran tidak valid.'; END IF;
  IF p_proof_storage_path IS NULL OR p_proof_storage_path !~ ('^' || p_booking_id::text || '/[A-Za-z0-9._-]+$') THEN
    RAISE EXCEPTION 'Lokasi bukti pembayaran tidak valid.';
  END IF;
  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR v_booking.customer_id <> auth.uid() THEN RAISE EXCEPTION 'Booking tidak ditemukan.'; END IF;
  IF v_booking.status <> 'pending_payment' THEN RAISE EXCEPTION 'Booking tidak lagi menunggu pembayaran.'; END IF;
  IF v_booking.payment_expires_at <= NOW() THEN RAISE EXCEPTION 'Batas waktu pembayaran telah kedaluwarsa.'; END IF;
  IF p_claimed_amount <> v_booking.gross_amount THEN RAISE EXCEPTION 'Nominal harus sama persis dengan total booking.'; END IF;
  PERFORM public.claim_booking_payment_route(p_booking_id, 'manual_qris');
  SELECT * INTO v_settings FROM public.qris_payment_settings WHERE id = TRUE;
  IF NOT FOUND OR NOT v_settings.is_active THEN RAISE EXCEPTION 'Pembayaran QRIS sedang tidak aktif.'; END IF;
  IF EXISTS (SELECT 1 FROM public.qris_payment_submissions WHERE booking_id = p_booking_id AND status = 'pending_review') THEN
    RAISE EXCEPTION 'Bukti pembayaran untuk booking ini masih menunggu pemeriksaan Admin.';
  END IF;
  INSERT INTO public.qris_payment_submissions(booking_id, customer_id, proof_storage_path, claimed_amount, transfer_reference)
  VALUES (p_booking_id, auth.uid(), p_proof_storage_path, p_claimed_amount, NULLIF(trim(COALESCE(p_transfer_reference,'')),''))
  RETURNING id INTO v_submission_id;
  UPDATE public.bookings SET payment_expires_at = GREATEST(payment_expires_at, NOW() + INTERVAL '24 hours'), updated_at = NOW()
  WHERE id = p_booking_id;
  RETURN v_submission_id;
END; $$;
REVOKE ALL ON FUNCTION public.submit_qris_payment_proof(UUID, TEXT, BIGINT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_qris_payment_proof(UUID, TEXT, BIGINT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_qris_settings(
  p_is_active BOOLEAN, p_image_path TEXT, p_merchant_name TEXT DEFAULT NULL,
  p_merchant_identifier TEXT DEFAULT NULL, p_instructions TEXT DEFAULT NULL
) RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_old JSONB; v_new JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Akses ditolak: Admin saja.'; END IF;
  IF p_is_active AND NULLIF(trim(COALESCE(p_image_path,'')), '') IS NULL THEN RAISE EXCEPTION 'Gambar QRIS wajib tersedia sebelum diaktifkan.'; END IF;
  SELECT to_jsonb(s) INTO v_old FROM public.qris_payment_settings s WHERE id = TRUE;
  INSERT INTO public.qris_payment_settings(id,is_active,image_path,merchant_name,merchant_identifier,instructions,updated_by,updated_at)
  VALUES(TRUE,COALESCE(p_is_active,FALSE),NULLIF(trim(COALESCE(p_image_path,'')),''),NULLIF(trim(COALESCE(p_merchant_name,'')),''),NULLIF(trim(COALESCE(p_merchant_identifier,'')),''),COALESCE(NULLIF(trim(COALESCE(p_instructions,'')),''),'Scan QRIS, bayar sesuai nominal, lalu unggah bukti pembayaran.'),auth.uid(),NOW())
  ON CONFLICT(id) DO UPDATE SET is_active=EXCLUDED.is_active,image_path=EXCLUDED.image_path,merchant_name=EXCLUDED.merchant_name,merchant_identifier=EXCLUDED.merchant_identifier,instructions=EXCLUDED.instructions,updated_by=EXCLUDED.updated_by,updated_at=NOW();
  SELECT to_jsonb(s) INTO v_new FROM public.qris_payment_settings s WHERE id = TRUE;
  INSERT INTO public.qris_payment_audit_logs(actor_user_id,action,old_values,new_values)
  VALUES(auth.uid(),'settings_changed',v_old,v_new);
  RETURN TRUE;
END; $$;
REVOKE ALL ON FUNCTION public.admin_update_qris_settings(BOOLEAN,TEXT,TEXT,TEXT,TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_qris_settings(BOOLEAN,TEXT,TEXT,TEXT,TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_review_qris_payment(
  p_submission_id UUID, p_approve BOOLEAN, p_admin_notes TEXT,
  p_transfer_reference TEXT DEFAULT NULL
) RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_submission public.qris_payment_submissions%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_payment public.payments%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Akses ditolak: Admin saja.'; END IF;
  IF NULLIF(trim(COALESCE(p_admin_notes,'')), '') IS NULL THEN RAISE EXCEPTION 'Catatan pemeriksaan wajib diisi.'; END IF;
  SELECT * INTO v_submission FROM public.qris_payment_submissions WHERE id=p_submission_id FOR UPDATE;
  IF NOT FOUND OR v_submission.status <> 'pending_review' THEN RAISE EXCEPTION 'Pengajuan tidak ditemukan atau sudah diproses.'; END IF;
  SELECT * INTO v_booking FROM public.bookings WHERE id=v_submission.booking_id FOR UPDATE;
  IF NOT FOUND OR v_booking.status <> 'pending_payment' THEN RAISE EXCEPTION 'Booking tidak lagi menunggu pembayaran.'; END IF;
  IF v_booking.payment_expires_at <= NOW() THEN RAISE EXCEPTION 'Booking telah kedaluwarsa; pembayaran tidak boleh disahkan otomatis.'; END IF;
  IF v_booking.payment_route IS DISTINCT FROM 'manual_qris' THEN RAISE EXCEPTION 'Booking ini tidak terkunci pada jalur QRIS.'; END IF;
  IF p_approve THEN
    IF p_transfer_reference IS NULL OR trim(p_transfer_reference) = '' THEN RAISE EXCEPTION 'Referensi transaksi bank/merchant wajib dicatat.'; END IF;
    SELECT * INTO v_payment FROM public.payments WHERE booking_id=v_booking.id FOR UPDATE;
    IF NOT FOUND THEN
      INSERT INTO public.payments(booking_id,provider,provider_charge_id,payment_method,amount,payment_status,paid_at)
      VALUES(v_booking.id,'manual_qris',left(trim(p_transfer_reference),100),'qris',v_booking.gross_amount,'pending',NULL)
      RETURNING * INTO v_payment;
    END IF;
    IF v_payment.payment_status NOT IN ('pending','failed') THEN RAISE EXCEPTION 'Status pembayaran tidak dapat disahkan.'; END IF;
    UPDATE public.payments SET provider='manual_qris',provider_charge_id=left(trim(p_transfer_reference),100),payment_method='qris',amount=v_booking.gross_amount,payment_status='settled_held',paid_at=NOW(),updated_at=NOW() WHERE id=v_payment.id;
    UPDATE public.bookings SET status='paid_held_in_escrow',updated_at=NOW() WHERE id=v_booking.id;
    UPDATE public.qris_payment_submissions SET status='approved',admin_user_id=auth.uid(),admin_notes=trim(p_admin_notes),reviewed_at=NOW() WHERE id=p_submission_id;
    INSERT INTO public.qris_payment_audit_logs(actor_user_id,action,booking_id,submission_id,new_values,reason)
    VALUES(auth.uid(),'payment_approved',v_booking.id,p_submission_id,jsonb_build_object('amount',v_booking.gross_amount,'transfer_reference',trim(p_transfer_reference)),trim(p_admin_notes));
  ELSE
    UPDATE public.qris_payment_submissions SET status='rejected',admin_user_id=auth.uid(),admin_notes=trim(p_admin_notes),reviewed_at=NOW() WHERE id=p_submission_id;
    INSERT INTO public.qris_payment_audit_logs(actor_user_id,action,booking_id,submission_id,reason)
    VALUES(auth.uid(),'payment_rejected',v_booking.id,p_submission_id,trim(p_admin_notes));
  END IF;
  RETURN TRUE;
END; $$;
REVOKE ALL ON FUNCTION public.admin_review_qris_payment(UUID,BOOLEAN,TEXT,TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_qris_payment(UUID,BOOLEAN,TEXT,TEXT) TO authenticated;

DROP TRIGGER IF EXISTS trg_auto_generate_booking_financial_ledgers ON public.payments;
CREATE TRIGGER trg_auto_generate_booking_financial_ledgers
AFTER INSERT OR UPDATE ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.auto_generate_booking_financial_ledgers();

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('qris-payment-display', 'qris-payment-display', TRUE, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = TRUE, file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='qris_display_public_read') THEN
    CREATE POLICY qris_display_public_read ON storage.objects FOR SELECT TO public USING (bucket_id = 'qris-payment-display');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='qris_display_admin_upload') THEN
    CREATE POLICY qris_display_admin_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'qris-payment-display' AND public.is_admin());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='qris_display_admin_update') THEN
    CREATE POLICY qris_display_admin_update ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'qris-payment-display' AND public.is_admin()) WITH CHECK (bucket_id = 'qris-payment-display' AND public.is_admin());
  END IF;
END $$;


-- Replay the legacy customer-cancellation tables. Their original migrations use
-- numeric filenames and are skipped by timestamp-only clean database replay.
CREATE TABLE IF NOT EXISTS public.customer_cancellation_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL UNIQUE REFERENCES public.bookings(id),
  payment_id UUID REFERENCES public.payments(id),
  customer_id UUID NOT NULL REFERENCES public.customer_profiles(id),
  gross_amount BIGINT NOT NULL CHECK (gross_amount >= 0),
  automatic_refund_amount BIGINT NOT NULL DEFAULT 0 CHECK (automatic_refund_amount >= 0),
  retained_pending_admin_amount BIGINT NOT NULL DEFAULT 0 CHECK (retained_pending_admin_amount >= 0),
  hours_before_session NUMERIC(10,2),
  policy_code TEXT NOT NULL CHECK (policy_code IN ('unpaid_cancel','more_than_24h','6_to_24h','under_6h')),
  status TEXT NOT NULL DEFAULT 'pending_admin_review'
    CHECK (status IN ('no_admin_review_required','pending_admin_review','resolved')),
  admin_decision TEXT,
  admin_notes TEXT,
  resolved_by_admin_id UUID REFERENCES public.users(id),
  resolved_at TIMESTAMPTZ,
  admin_hold_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (automatic_refund_amount + retained_pending_admin_amount = gross_amount)
);
ALTER TABLE public.customer_cancellation_cases ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS customer_cancellation_case_customer_or_admin_select
  ON public.customer_cancellation_cases;
DROP POLICY IF EXISTS "customer_cancellation_case_customer_or_admin_select"
  ON public.customer_cancellation_cases;
CREATE POLICY "customer_cancellation_case_customer_or_admin_select"
  ON public.customer_cancellation_cases FOR SELECT
  USING (customer_id = auth.uid() OR public.is_admin());
CREATE INDEX IF NOT EXISTS idx_customer_cancellation_cases_admin_hold
  ON public.customer_cancellation_cases(admin_hold_until)
  WHERE status = 'pending_admin_review';

CREATE TABLE IF NOT EXISTS public.customer_cancellation_case_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES public.customer_cancellation_cases(id),
  admin_user_id UUID NOT NULL REFERENCES public.users(id),
  decision TEXT NOT NULL CHECK (decision IN ('refund_customer','compensate_talent','extend_hold')),
  amount BIGINT NOT NULL CHECK (amount >= 0),
  provider_refund_id TEXT,
  hold_until TIMESTAMPTZ,
  admin_notes TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (decision = 'extend_hold' AND hold_until IS NOT NULL AND provider_refund_id IS NULL)
    OR (decision = 'refund_customer' AND hold_until IS NULL AND provider_refund_id IS NOT NULL)
    OR (decision = 'compensate_talent' AND hold_until IS NULL AND provider_refund_id IS NULL)
  )
);
ALTER TABLE public.customer_cancellation_case_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_cancellation_case_decisions FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS admin_read_cancellation_case_decisions
  ON public.customer_cancellation_case_decisions;
CREATE POLICY admin_read_cancellation_case_decisions
  ON public.customer_cancellation_case_decisions FOR SELECT TO authenticated
  USING (public.is_admin());
GRANT SELECT ON public.customer_cancellation_case_decisions TO authenticated;

-- Migration 42 defines this notification function before the QRIS table exists
-- in a timestamp-only clean replay. Attach the trigger after table creation.
DROP TRIGGER IF EXISTS trg_notify_admin_qris_submitted
  ON public.qris_payment_submissions;
CREATE TRIGGER trg_notify_admin_qris_submitted
  AFTER INSERT ON public.qris_payment_submissions
  FOR EACH ROW EXECUTE FUNCTION public.notify_admin_qris_submitted();

-- Apply the Finance-scoped Admin policy predicates after this migration has
-- created the QRIS tables and their baseline policies. Migration 49 runs earlier
-- in timestamp order, so it must not reference these relations.
ALTER POLICY qris_audit_read_admin ON public.qris_payment_audit_logs
  USING (public.has_admin_permission('finance'));
ALTER POLICY qris_settings_admin_insert ON public.qris_payment_settings
  WITH CHECK (public.has_admin_permission('finance'));
ALTER POLICY qris_settings_admin_update ON public.qris_payment_settings
  USING (public.has_admin_permission('finance'))
  WITH CHECK (public.has_admin_permission('finance'));
ALTER POLICY qris_settings_read_active_or_admin ON public.qris_payment_settings
  USING (is_active OR public.has_admin_permission('finance'));
ALTER POLICY qris_submissions_read_owner_or_admin ON public.qris_payment_submissions
  USING (customer_id = auth.uid() OR public.has_admin_permission('finance'));


-- Scope the QRIS Admin RPCs only after this migration creates them.
-- Migration 51 runs earlier in timestamp order and must not reference
-- functions that do not exist yet.
DO $migration$
DECLARE
  v_name TEXT;
  v_oid OID;
  v_def TEXT;
BEGIN
  FOREACH v_name IN ARRAY ARRAY[
    'admin_review_qris_payment',
    'admin_update_qris_settings'
  ]
  LOOP
    SELECT p.oid INTO v_oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = v_name
      AND p.prokind = 'f';

    IF v_oid IS NULL THEN
      RAISE EXCEPTION 'RPC % tidak ditemukan setelah fondasi QRIS dibuat', v_name;
    END IF;

    v_def := pg_get_functiondef(v_oid);
    IF position('NOT public.is_admin()' IN v_def) > 0 THEN
      EXECUTE replace(
        v_def,
        'NOT public.is_admin()',
        'NOT public.has_admin_permission(''finance'')'
      );
    ELSIF position('NOT public.has_admin_permission(''finance'')' IN v_def) = 0 THEN
      RAISE EXCEPTION 'Guard Finance tidak ditemukan pada RPC %', v_name;
    END IF;
  END LOOP;
END
$migration$;


-- Storage policy refinements must follow creation of the QRIS tables and
-- baseline Storage policies; migration 53 sorts before this foundation.
ALTER POLICY qris_proof_read_owner_or_admin ON storage.objects
  USING (bucket_id = 'qris-payment-proofs' AND (
    public.has_admin_permission('finance') OR EXISTS (
      SELECT 1 FROM public.qris_payment_submissions s
      WHERE s.proof_storage_path = objects.name AND s.customer_id = auth.uid()
    )
  ));
ALTER POLICY qris_display_admin_upload ON storage.objects
  WITH CHECK (bucket_id = 'qris-payment-display'
    AND public.has_admin_permission('finance'));
ALTER POLICY qris_display_admin_update ON storage.objects
  USING (bucket_id = 'qris-payment-display'
    AND public.has_admin_permission('finance'))
  WITH CHECK (bucket_id = 'qris-payment-display'
    AND public.has_admin_permission('finance'));

-- Apply the additional Finance-only QRIS wrappers and replacement policies
-- after the QRIS schema, RPCs, and baseline policies are all present.
-- Tighten existing QRIS administration to the same Finance permission as bank transfer.
DROP POLICY IF EXISTS qris_settings_admin_update ON public.qris_payment_settings;
DROP POLICY IF EXISTS qris_settings_admin_insert ON public.qris_payment_settings;
DROP POLICY IF EXISTS qris_submissions_read_owner_or_admin ON public.qris_payment_submissions;
DROP POLICY IF EXISTS qris_audit_read_admin ON public.qris_payment_audit_logs;
CREATE POLICY qris_submissions_read_owner_or_finance ON public.qris_payment_submissions
  FOR SELECT TO authenticated USING (customer_id = auth.uid() OR public.has_admin_permission('finance'));
CREATE POLICY qris_audit_read_finance ON public.qris_payment_audit_logs
  FOR SELECT TO authenticated USING (public.has_admin_permission('finance'));
REVOKE INSERT, UPDATE ON public.qris_payment_settings FROM authenticated;

DROP POLICY IF EXISTS qris_display_admin_upload ON storage.objects;
DROP POLICY IF EXISTS qris_display_admin_update ON storage.objects;
CREATE POLICY qris_display_finance_upload ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'qris-payment-display' AND public.has_admin_permission('finance'));
CREATE POLICY qris_display_finance_update ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'qris-payment-display' AND public.has_admin_permission('finance'))
  WITH CHECK (bucket_id = 'qris-payment-display' AND public.has_admin_permission('finance'));

-- The legacy QRIS RPC bodies are retained behind Finance-checked wrappers.
-- Remove inherited PUBLIC execution as well; Finance-only wrapper is the supported entry point.
REVOKE ALL ON FUNCTION public.admin_update_qris_settings(BOOLEAN,TEXT,TEXT,TEXT,TEXT) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.admin_update_qris_settings_finance(
  p_is_active BOOLEAN, p_image_path TEXT, p_merchant_name TEXT DEFAULT NULL,
  p_merchant_identifier TEXT DEFAULT NULL, p_instructions TEXT DEFAULT NULL
) RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: izin Finance diperlukan.';
  END IF;
  RETURN public.admin_update_qris_settings(p_is_active,p_image_path,p_merchant_name,p_merchant_identifier,p_instructions);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_update_qris_settings_finance(BOOLEAN,TEXT,TEXT,TEXT,TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_qris_settings_finance(BOOLEAN,TEXT,TEXT,TEXT,TEXT) TO authenticated;

-- Remove inherited PUBLIC execution as well; Finance-only wrapper is the supported entry point.
REVOKE ALL ON FUNCTION public.admin_review_qris_payment(UUID,BOOLEAN,TEXT,TEXT) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.admin_review_qris_payment_finance(
  p_submission_id UUID, p_approve BOOLEAN, p_admin_notes TEXT,
  p_transfer_reference TEXT DEFAULT NULL
) RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: izin Finance diperlukan.';
  END IF;
  RETURN public.admin_review_qris_payment(p_submission_id,p_approve,p_admin_notes,p_transfer_reference);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_review_qris_payment_finance(UUID,BOOLEAN,TEXT,TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_qris_payment_finance(UUID,BOOLEAN,TEXT,TEXT) TO authenticated;

DROP POLICY IF EXISTS qris_settings_read_active_or_admin ON public.qris_payment_settings;
CREATE POLICY qris_settings_read_active_or_finance ON public.qris_payment_settings
  FOR SELECT TO authenticated USING (is_active OR public.has_admin_permission('finance'));
DROP POLICY IF EXISTS qris_proof_read_owner_or_admin ON storage.objects;
CREATE POLICY qris_proof_read_owner_or_finance ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'qris-payment-proofs'
    AND (
      public.has_admin_permission('finance')
      OR EXISTS (SELECT 1 FROM public.qris_payment_submissions s
        WHERE s.proof_storage_path = name AND s.customer_id = auth.uid())
    )
  );
