-- All current account paths (Customer and Talent) collect a separate selfie with KTP.
-- Enforce the same requirement at the database boundary, not only in the UI.
CREATE OR REPLACE FUNCTION public.require_complete_ktp_evidence_before_verification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.ktp_verification_status = 'verified'::public.ktp_status_type
     AND OLD.ktp_verification_status IS DISTINCT FROM NEW.ktp_verification_status THEN
    IF NEW.ktp_number IS NULL
       OR NEW.ktp_number !~ '^[0-9]{16}
-- timestamped files and legacy numbered migrations (including 28, 38 and 39)
-- in the repository's Supabase CLI clean-replay order.
--
-- Keep policy/GRANT hardening here so legacy QRIS, Hero and audit migrations
-- cannot overwrite the final Finance/Super-Admin scopes later in the replay.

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

-- Storage policies: all referenced baseline policies are created by earlier
-- timestamped foundations or by legacy numbered migrations 06, 16, 38 and 39.
ALTER POLICY ktp_documents_owner_or_admin_select ON storage.objects
  USING (
    bucket_id = 'ktp-documents'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.can_admin_access_ktp(((storage.foldername(name))[1])::uuid)
    )
  );

ALTER POLICY branding_admin_insert ON storage.objects
  WITH CHECK (bucket_id = 'branding' AND public.is_super_admin());
ALTER POLICY branding_admin_update ON storage.objects
  USING (bucket_id = 'branding' AND public.is_super_admin())
  WITH CHECK (bucket_id = 'branding' AND public.is_super_admin());
ALTER POLICY branding_admin_delete ON storage.objects
  USING (bucket_id = 'branding' AND public.is_super_admin());

ALTER POLICY hero_bucket_admin_insert ON storage.objects
  WITH CHECK (bucket_id = 'hero' AND public.is_super_admin());
ALTER POLICY hero_bucket_admin_update ON storage.objects
  USING (bucket_id = 'hero' AND public.is_super_admin())
  WITH CHECK (bucket_id = 'hero' AND public.is_super_admin());
ALTER POLICY hero_bucket_admin_delete ON storage.objects
  USING (bucket_id = 'hero' AND public.is_super_admin());
ALTER POLICY hero_bucket_admin_select ON storage.objects
  USING (bucket_id = 'hero' AND public.is_super_admin());

ALTER POLICY promotions_bucket_admin_insert ON storage.objects
  WITH CHECK (bucket_id = 'promotions' AND public.is_super_admin());
ALTER POLICY promotions_bucket_admin_update ON storage.objects
  USING (bucket_id = 'promotions' AND public.is_super_admin())
  WITH CHECK (bucket_id = 'promotions' AND public.is_super_admin());
ALTER POLICY promotions_bucket_admin_delete ON storage.objects
  USING (bucket_id = 'promotions' AND public.is_super_admin());

ALTER POLICY talent_media_bucket_owner_delete ON storage.objects
  USING (
    bucket_id = 'talent-media'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.has_admin_permission('talent')
    )
  );

-- Admin audit log baseline is created by legacy migration 39; restrict it to
-- Super Admin after that legacy migration has recreated its broad Admin policy.
ALTER POLICY admin_audit_logs_select_admin ON public.admin_audit_logs
  USING (public.is_super_admin());

-- Apply final Hero policy scope after legacy migration 38 recreated its policies.
ALTER POLICY hero_slides_select_public ON public.hero_slides
  USING (is_active OR public.is_super_admin());
ALTER POLICY hero_slides_admin_insert ON public.hero_slides
  WITH CHECK (public.is_super_admin());
ALTER POLICY hero_slides_admin_update ON public.hero_slides
  USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
ALTER POLICY hero_slides_admin_delete ON public.hero_slides
  USING (public.is_super_admin());

-- The Admin summary RPC is replaced by legacy migration 56; apply its grants last.
REVOKE ALL ON FUNCTION public.get_admin_user_summaries(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_user_summaries(uuid[]) TO authenticated;

-- Reapply Xendit retirement after legacy migration 30 has restored its old route.
-- Retire Xendit from all new booking payment-route claims.
-- Historical payment_provider enum values and old payment rows remain intact.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.bookings WHERE payment_route = 'xendit') THEN
    RAISE EXCEPTION 'Cannot retire Xendit route while legacy Xendit bookings still exist; reconcile them first.';
  END IF;
END;
$$;

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_payment_route_check;

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_payment_route_check
  CHECK (payment_route IS NULL OR payment_route IN ('manual_qris', 'manual_bank_transfer'));

CREATE OR REPLACE FUNCTION public.claim_booking_payment_route(
  p_booking_id UUID,
  p_route TEXT
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_actor UUID := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_route IS NULL OR p_route NOT IN ('manual_qris', 'manual_bank_transfer') THEN
    RAISE EXCEPTION 'Metode pembayaran tidak tersedia.';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND OR v_booking.customer_id <> v_actor THEN
    RAISE EXCEPTION 'Booking tidak ditemukan.';
  END IF;

  IF v_booking.status <> 'pending_payment'::public.booking_status_type THEN
    RAISE EXCEPTION 'Booking tidak lagi menunggu pembayaran.';
  END IF;

  IF v_booking.payment_expires_at <= NOW() THEN
    RAISE EXCEPTION 'Batas waktu pembayaran telah kedaluwarsa.';
  END IF;

  IF v_booking.payment_route IS NULL THEN
    IF p_route = 'manual_qris' AND NOT EXISTS (
      SELECT 1 FROM public.qris_payment_settings
      WHERE id = TRUE AND is_active
    ) THEN
      RAISE EXCEPTION 'Pembayaran QRIS sedang tidak aktif.';
    END IF;

    IF p_route = 'manual_bank_transfer' AND NOT EXISTS (
      SELECT 1 FROM public.bank_transfer_settings
      WHERE id = TRUE AND is_active
    ) THEN
      RAISE EXCEPTION 'Transfer bank sedang tidak aktif.';
    END IF;

    UPDATE public.bookings
    SET payment_route = p_route, updated_at = NOW()
    WHERE id = p_booking_id;
    RETURN TRUE;
  END IF;

  IF v_booking.payment_route <> p_route THEN
    RAISE EXCEPTION 'Booking ini sudah mengunci metode pembayaran % dan tidak dapat berpindah.',
      v_booking.payment_route;
  END IF;

  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_booking_payment_route(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_booking_payment_route(UUID, TEXT) TO authenticated;


-- Remove Xendit as a server-side settlement provider as well.
-- The default is now manual QRIS; callers must explicitly pass bank transfer.
CREATE OR REPLACE FUNCTION public.settle_booking_payment(
  p_booking_id UUID,
  p_provider public.payment_provider_type DEFAULT 'manual_qris',
  p_provider_charge_id TEXT DEFAULT NULL,
  p_payment_method TEXT DEFAULT 'qris',
  p_webhook_payload JSONB DEFAULT '{}'::jsonb
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_route TEXT := p_provider::TEXT;
BEGIN
  IF session_user NOT IN ('postgres','supabase_admin')
     AND COALESCE(auth.jwt() ->> 'role','') <> 'service_role' THEN
    RAISE EXCEPTION 'Akses Ditolak: settlement hanya boleh dipanggil dari server.';
  END IF;

  IF p_provider IS NULL OR p_provider NOT IN (
    'manual_qris'::public.payment_provider_type,
    'manual_bank_transfer'::public.payment_provider_type
  ) THEN
    RAISE EXCEPTION 'Provider pembayaran tidak lagi didukung.';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking tidak ditemukan.';
  END IF;

  IF v_booking.status <> 'pending_payment'::public.booking_status_type THEN
    IF v_booking.status IN (
      'paid_held_in_escrow'::public.booking_status_type,
      'confirmed_by_talent'::public.booking_status_type,
      'in_progress'::public.booking_status_type,
      'completed'::public.booking_status_type
    ) THEN
      RETURN TRUE;
    END IF;
    RAISE EXCEPTION 'Booking sudah berstatus % dan tidak dapat dibayar.', v_booking.status;
  END IF;

  IF v_booking.payment_expires_at <= NOW() THEN
    UPDATE public.bookings
    SET status = 'expired'::public.booking_status_type,
        cancellation_reason = 'Batas waktu pembayaran telah habis',
        updated_at = NOW()
    WHERE id = p_booking_id;
    RAISE EXCEPTION 'Batas waktu pembayaran telah kedaluwarsa.';
  END IF;

  IF v_booking.payment_route IS NULL THEN
    UPDATE public.bookings
    SET payment_route = v_route, updated_at = NOW()
    WHERE id = p_booking_id;
  ELSIF v_booking.payment_route <> v_route THEN
    RAISE EXCEPTION 'Pembayaran ditolak: booking terkunci pada metode %.', v_booking.payment_route;
  END IF;

  INSERT INTO public.payments(
    booking_id, provider, provider_charge_id, payment_method,
    amount, payment_status, paid_at, webhook_payload_history
  )
  VALUES (
    v_booking.id, p_provider, p_provider_charge_id,
    COALESCE(NULLIF(TRIM(p_payment_method), ''), 'qris'),
    v_booking.gross_amount, 'settled_held'::public.payment_status_type,
    NOW(), ARRAY[COALESCE(p_webhook_payload, '{}'::jsonb)]
  )
  ON CONFLICT (booking_id) DO UPDATE SET
    provider = EXCLUDED.provider,
    provider_charge_id = COALESCE(EXCLUDED.provider_charge_id, public.payments.provider_charge_id),
    payment_method = EXCLUDED.payment_method,
    payment_status = 'settled_held'::public.payment_status_type,
    paid_at = COALESCE(public.payments.paid_at, NOW()),
    webhook_payload_history = array_append(
      public.payments.webhook_payload_history,
      COALESCE(p_webhook_payload, '{}'::jsonb)
    ),
    updated_at = NOW();

  UPDATE public.bookings
  SET status = 'paid_held_in_escrow'::public.booking_status_type,
      updated_at = NOW()
  WHERE id = v_booking.id;

  RETURN TRUE;
END;
$function$;

       OR NULLIF(TRIM(COALESCE(NEW.ktp_storage_path, '')), '') IS NULL
       OR NULLIF(TRIM(COALESCE(NEW.selfie_storage_path, '')), '') IS NULL
       OR NEW.selfie_storage_path = NEW.ktp_storage_path THEN
      RAISE EXCEPTION 'Verifikasi ditolak: NIK 16 digit, foto e-KTP, dan selfie terpisah wajib tersedia untuk semua akun.';
    END IF;

    IF LEFT(NEW.ktp_storage_path, CHAR_LENGTH(NEW.id::text || '/')) <> NEW.id::text || '/'
       OR LEFT(NEW.selfie_storage_path, CHAR_LENGTH(NEW.id::text || '/')) <> NEW.id::text || '/' THEN
      RAISE EXCEPTION 'Verifikasi ditolak: lokasi bukti identitas tidak sesuai dengan pemilik akun.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_ktp_verified_requires_valid_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_must_validate BOOLEAN;
BEGIN
  IF NEW.ktp_verification_status <> 'verified'::public.ktp_status_type THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_must_validate := TRUE;
  ELSE
    v_must_validate :=
      OLD.ktp_verification_status IS DISTINCT FROM 'verified'::public.ktp_status_type
      OR NEW.full_legal_name IS DISTINCT FROM OLD.full_legal_name
      OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
      OR NEW.ktp_number IS DISTINCT FROM OLD.ktp_number
      OR NEW.ktp_storage_path IS DISTINCT FROM OLD.ktp_storage_path
      OR NEW.selfie_storage_path IS DISTINCT FROM OLD.selfie_storage_path;
  END IF;

  IF NOT v_must_validate THEN
    RETURN NEW;
  END IF;

  IF NEW.date_of_birth IS NULL
     OR NEW.date_of_birth > (CURRENT_DATE - INTERVAL '18 years')::date THEN
    RAISE EXCEPTION 'KTP tidak dapat diverifikasi: pemilik harus berusia minimal 18 tahun.';
  END IF;

  IF NULLIF(TRIM(COALESCE(NEW.full_legal_name, '')), '') IS NULL
     OR NEW.ktp_number IS NULL
     OR NEW.ktp_number !~ '^[0-9]{16}
-- timestamped files and legacy numbered migrations (including 28, 38 and 39)
-- in the repository's Supabase CLI clean-replay order.
--
-- Keep policy/GRANT hardening here so legacy QRIS, Hero and audit migrations
-- cannot overwrite the final Finance/Super-Admin scopes later in the replay.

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

-- Storage policies: all referenced baseline policies are created by earlier
-- timestamped foundations or by legacy numbered migrations 06, 16, 38 and 39.
ALTER POLICY ktp_documents_owner_or_admin_select ON storage.objects
  USING (
    bucket_id = 'ktp-documents'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.can_admin_access_ktp(((storage.foldername(name))[1])::uuid)
    )
  );

ALTER POLICY branding_admin_insert ON storage.objects
  WITH CHECK (bucket_id = 'branding' AND public.is_super_admin());
ALTER POLICY branding_admin_update ON storage.objects
  USING (bucket_id = 'branding' AND public.is_super_admin())
  WITH CHECK (bucket_id = 'branding' AND public.is_super_admin());
ALTER POLICY branding_admin_delete ON storage.objects
  USING (bucket_id = 'branding' AND public.is_super_admin());

ALTER POLICY hero_bucket_admin_insert ON storage.objects
  WITH CHECK (bucket_id = 'hero' AND public.is_super_admin());
ALTER POLICY hero_bucket_admin_update ON storage.objects
  USING (bucket_id = 'hero' AND public.is_super_admin())
  WITH CHECK (bucket_id = 'hero' AND public.is_super_admin());
ALTER POLICY hero_bucket_admin_delete ON storage.objects
  USING (bucket_id = 'hero' AND public.is_super_admin());
ALTER POLICY hero_bucket_admin_select ON storage.objects
  USING (bucket_id = 'hero' AND public.is_super_admin());

ALTER POLICY promotions_bucket_admin_insert ON storage.objects
  WITH CHECK (bucket_id = 'promotions' AND public.is_super_admin());
ALTER POLICY promotions_bucket_admin_update ON storage.objects
  USING (bucket_id = 'promotions' AND public.is_super_admin())
  WITH CHECK (bucket_id = 'promotions' AND public.is_super_admin());
ALTER POLICY promotions_bucket_admin_delete ON storage.objects
  USING (bucket_id = 'promotions' AND public.is_super_admin());

ALTER POLICY talent_media_bucket_owner_delete ON storage.objects
  USING (
    bucket_id = 'talent-media'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.has_admin_permission('talent')
    )
  );

-- Admin audit log baseline is created by legacy migration 39; restrict it to
-- Super Admin after that legacy migration has recreated its broad Admin policy.
ALTER POLICY admin_audit_logs_select_admin ON public.admin_audit_logs
  USING (public.is_super_admin());

-- Apply final Hero policy scope after legacy migration 38 recreated its policies.
ALTER POLICY hero_slides_select_public ON public.hero_slides
  USING (is_active OR public.is_super_admin());
ALTER POLICY hero_slides_admin_insert ON public.hero_slides
  WITH CHECK (public.is_super_admin());
ALTER POLICY hero_slides_admin_update ON public.hero_slides
  USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
ALTER POLICY hero_slides_admin_delete ON public.hero_slides
  USING (public.is_super_admin());

-- The Admin summary RPC is replaced by legacy migration 56; apply its grants last.
REVOKE ALL ON FUNCTION public.get_admin_user_summaries(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_user_summaries(uuid[]) TO authenticated;

-- Reapply Xendit retirement after legacy migration 30 has restored its old route.
-- Retire Xendit from all new booking payment-route claims.
-- Historical payment_provider enum values and old payment rows remain intact.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.bookings WHERE payment_route = 'xendit') THEN
    RAISE EXCEPTION 'Cannot retire Xendit route while legacy Xendit bookings still exist; reconcile them first.';
  END IF;
END;
$$;

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_payment_route_check;

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_payment_route_check
  CHECK (payment_route IS NULL OR payment_route IN ('manual_qris', 'manual_bank_transfer'));

CREATE OR REPLACE FUNCTION public.claim_booking_payment_route(
  p_booking_id UUID,
  p_route TEXT
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_actor UUID := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_route IS NULL OR p_route NOT IN ('manual_qris', 'manual_bank_transfer') THEN
    RAISE EXCEPTION 'Metode pembayaran tidak tersedia.';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND OR v_booking.customer_id <> v_actor THEN
    RAISE EXCEPTION 'Booking tidak ditemukan.';
  END IF;

  IF v_booking.status <> 'pending_payment'::public.booking_status_type THEN
    RAISE EXCEPTION 'Booking tidak lagi menunggu pembayaran.';
  END IF;

  IF v_booking.payment_expires_at <= NOW() THEN
    RAISE EXCEPTION 'Batas waktu pembayaran telah kedaluwarsa.';
  END IF;

  IF v_booking.payment_route IS NULL THEN
    IF p_route = 'manual_qris' AND NOT EXISTS (
      SELECT 1 FROM public.qris_payment_settings
      WHERE id = TRUE AND is_active
    ) THEN
      RAISE EXCEPTION 'Pembayaran QRIS sedang tidak aktif.';
    END IF;

    IF p_route = 'manual_bank_transfer' AND NOT EXISTS (
      SELECT 1 FROM public.bank_transfer_settings
      WHERE id = TRUE AND is_active
    ) THEN
      RAISE EXCEPTION 'Transfer bank sedang tidak aktif.';
    END IF;

    UPDATE public.bookings
    SET payment_route = p_route, updated_at = NOW()
    WHERE id = p_booking_id;
    RETURN TRUE;
  END IF;

  IF v_booking.payment_route <> p_route THEN
    RAISE EXCEPTION 'Booking ini sudah mengunci metode pembayaran % dan tidak dapat berpindah.',
      v_booking.payment_route;
  END IF;

  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_booking_payment_route(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_booking_payment_route(UUID, TEXT) TO authenticated;


-- Remove Xendit as a server-side settlement provider as well.
-- The default is now manual QRIS; callers must explicitly pass bank transfer.
CREATE OR REPLACE FUNCTION public.settle_booking_payment(
  p_booking_id UUID,
  p_provider public.payment_provider_type DEFAULT 'manual_qris',
  p_provider_charge_id TEXT DEFAULT NULL,
  p_payment_method TEXT DEFAULT 'qris',
  p_webhook_payload JSONB DEFAULT '{}'::jsonb
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_route TEXT := p_provider::TEXT;
BEGIN
  IF session_user NOT IN ('postgres','supabase_admin')
     AND COALESCE(auth.jwt() ->> 'role','') <> 'service_role' THEN
    RAISE EXCEPTION 'Akses Ditolak: settlement hanya boleh dipanggil dari server.';
  END IF;

  IF p_provider IS NULL OR p_provider NOT IN (
    'manual_qris'::public.payment_provider_type,
    'manual_bank_transfer'::public.payment_provider_type
  ) THEN
    RAISE EXCEPTION 'Provider pembayaran tidak lagi didukung.';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking tidak ditemukan.';
  END IF;

  IF v_booking.status <> 'pending_payment'::public.booking_status_type THEN
    IF v_booking.status IN (
      'paid_held_in_escrow'::public.booking_status_type,
      'confirmed_by_talent'::public.booking_status_type,
      'in_progress'::public.booking_status_type,
      'completed'::public.booking_status_type
    ) THEN
      RETURN TRUE;
    END IF;
    RAISE EXCEPTION 'Booking sudah berstatus % dan tidak dapat dibayar.', v_booking.status;
  END IF;

  IF v_booking.payment_expires_at <= NOW() THEN
    UPDATE public.bookings
    SET status = 'expired'::public.booking_status_type,
        cancellation_reason = 'Batas waktu pembayaran telah habis',
        updated_at = NOW()
    WHERE id = p_booking_id;
    RAISE EXCEPTION 'Batas waktu pembayaran telah kedaluwarsa.';
  END IF;

  IF v_booking.payment_route IS NULL THEN
    UPDATE public.bookings
    SET payment_route = v_route, updated_at = NOW()
    WHERE id = p_booking_id;
  ELSIF v_booking.payment_route <> v_route THEN
    RAISE EXCEPTION 'Pembayaran ditolak: booking terkunci pada metode %.', v_booking.payment_route;
  END IF;

  INSERT INTO public.payments(
    booking_id, provider, provider_charge_id, payment_method,
    amount, payment_status, paid_at, webhook_payload_history
  )
  VALUES (
    v_booking.id, p_provider, p_provider_charge_id,
    COALESCE(NULLIF(TRIM(p_payment_method), ''), 'qris'),
    v_booking.gross_amount, 'settled_held'::public.payment_status_type,
    NOW(), ARRAY[COALESCE(p_webhook_payload, '{}'::jsonb)]
  )
  ON CONFLICT (booking_id) DO UPDATE SET
    provider = EXCLUDED.provider,
    provider_charge_id = COALESCE(EXCLUDED.provider_charge_id, public.payments.provider_charge_id),
    payment_method = EXCLUDED.payment_method,
    payment_status = 'settled_held'::public.payment_status_type,
    paid_at = COALESCE(public.payments.paid_at, NOW()),
    webhook_payload_history = array_append(
      public.payments.webhook_payload_history,
      COALESCE(p_webhook_payload, '{}'::jsonb)
    ),
    updated_at = NOW();

  UPDATE public.bookings
  SET status = 'paid_held_in_escrow'::public.booking_status_type,
      updated_at = NOW()
  WHERE id = v_booking.id;

  RETURN TRUE;
END;
$function$;

     OR NULLIF(TRIM(COALESCE(NEW.ktp_storage_path, '')), '') IS NULL THEN
    RAISE EXCEPTION 'KTP tidak dapat diverifikasi: nama legal, NIK 16 digit, dan dokumen KTP wajib tersedia.';
  END IF;

  IF LEFT(NEW.ktp_storage_path, CHAR_LENGTH(NEW.id::text || '/')) <> NEW.id::text || '/' THEN
    RAISE EXCEPTION 'KTP tidak dapat diverifikasi: lokasi dokumen tidak sesuai dengan pemilik akun.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id = 'ktp-documents'
      AND o.name = NEW.ktp_storage_path
      AND (o.owner = NEW.id OR o.owner_id = NEW.id::text)
  ) THEN
    RAISE EXCEPTION 'KTP tidak dapat diverifikasi: file tidak ditemukan atau bukan milik akun tersebut.';
  END IF;

  IF NULLIF(TRIM(COALESCE(NEW.selfie_storage_path, '')), '') IS NULL
     OR NEW.selfie_storage_path = NEW.ktp_storage_path THEN
    RAISE EXCEPTION 'Verifikasi identitas tidak dapat diselesaikan: selfie terpisah wajib tersedia untuk semua akun.';
  END IF;

  IF LEFT(NEW.selfie_storage_path, CHAR_LENGTH(NEW.id::text || '/')) <> NEW.id::text || '/' THEN
    RAISE EXCEPTION 'Verifikasi identitas tidak dapat diselesaikan: lokasi selfie tidak sesuai dengan pemilik akun.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id = 'ktp-documents'
      AND o.name = NEW.selfie_storage_path
      AND (o.owner = NEW.id OR o.owner_id = NEW.id::text)
  ) THEN
    RAISE EXCEPTION 'Verifikasi identitas tidak dapat diselesaikan: selfie tidak ditemukan atau bukan milik akun tersebut.';
  END IF;

  RETURN NEW;
END;
$function$;

-- FINAL replay hardening: this short-version migration runs after the
-- timestamped files and legacy numbered migrations (including 28, 38 and 39)
-- in the repository's Supabase CLI clean-replay order.
--
-- Keep policy/GRANT hardening here so legacy QRIS, Hero and audit migrations
-- cannot overwrite the final Finance/Super-Admin scopes later in the replay.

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

-- Storage policies: all referenced baseline policies are created by earlier
-- timestamped foundations or by legacy numbered migrations 06, 16, 38 and 39.
ALTER POLICY ktp_documents_owner_or_admin_select ON storage.objects
  USING (
    bucket_id = 'ktp-documents'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.can_admin_access_ktp(((storage.foldername(name))[1])::uuid)
    )
  );

ALTER POLICY branding_admin_insert ON storage.objects
  WITH CHECK (bucket_id = 'branding' AND public.is_super_admin());
ALTER POLICY branding_admin_update ON storage.objects
  USING (bucket_id = 'branding' AND public.is_super_admin())
  WITH CHECK (bucket_id = 'branding' AND public.is_super_admin());
ALTER POLICY branding_admin_delete ON storage.objects
  USING (bucket_id = 'branding' AND public.is_super_admin());

ALTER POLICY hero_bucket_admin_insert ON storage.objects
  WITH CHECK (bucket_id = 'hero' AND public.is_super_admin());
ALTER POLICY hero_bucket_admin_update ON storage.objects
  USING (bucket_id = 'hero' AND public.is_super_admin())
  WITH CHECK (bucket_id = 'hero' AND public.is_super_admin());
ALTER POLICY hero_bucket_admin_delete ON storage.objects
  USING (bucket_id = 'hero' AND public.is_super_admin());
ALTER POLICY hero_bucket_admin_select ON storage.objects
  USING (bucket_id = 'hero' AND public.is_super_admin());

ALTER POLICY promotions_bucket_admin_insert ON storage.objects
  WITH CHECK (bucket_id = 'promotions' AND public.is_super_admin());
ALTER POLICY promotions_bucket_admin_update ON storage.objects
  USING (bucket_id = 'promotions' AND public.is_super_admin())
  WITH CHECK (bucket_id = 'promotions' AND public.is_super_admin());
ALTER POLICY promotions_bucket_admin_delete ON storage.objects
  USING (bucket_id = 'promotions' AND public.is_super_admin());

ALTER POLICY talent_media_bucket_owner_delete ON storage.objects
  USING (
    bucket_id = 'talent-media'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.has_admin_permission('talent')
    )
  );

-- Admin audit log baseline is created by legacy migration 39; restrict it to
-- Super Admin after that legacy migration has recreated its broad Admin policy.
ALTER POLICY admin_audit_logs_select_admin ON public.admin_audit_logs
  USING (public.is_super_admin());

-- Apply final Hero policy scope after legacy migration 38 recreated its policies.
ALTER POLICY hero_slides_select_public ON public.hero_slides
  USING (is_active OR public.is_super_admin());
ALTER POLICY hero_slides_admin_insert ON public.hero_slides
  WITH CHECK (public.is_super_admin());
ALTER POLICY hero_slides_admin_update ON public.hero_slides
  USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
ALTER POLICY hero_slides_admin_delete ON public.hero_slides
  USING (public.is_super_admin());

-- The Admin summary RPC is replaced by legacy migration 56; apply its grants last.
REVOKE ALL ON FUNCTION public.get_admin_user_summaries(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_user_summaries(uuid[]) TO authenticated;

-- Reapply Xendit retirement after legacy migration 30 has restored its old route.
-- Retire Xendit from all new booking payment-route claims.
-- Historical payment_provider enum values and old payment rows remain intact.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.bookings WHERE payment_route = 'xendit') THEN
    RAISE EXCEPTION 'Cannot retire Xendit route while legacy Xendit bookings still exist; reconcile them first.';
  END IF;
END;
$$;

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_payment_route_check;

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_payment_route_check
  CHECK (payment_route IS NULL OR payment_route IN ('manual_qris', 'manual_bank_transfer'));

CREATE OR REPLACE FUNCTION public.claim_booking_payment_route(
  p_booking_id UUID,
  p_route TEXT
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_actor UUID := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_route IS NULL OR p_route NOT IN ('manual_qris', 'manual_bank_transfer') THEN
    RAISE EXCEPTION 'Metode pembayaran tidak tersedia.';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND OR v_booking.customer_id <> v_actor THEN
    RAISE EXCEPTION 'Booking tidak ditemukan.';
  END IF;

  IF v_booking.status <> 'pending_payment'::public.booking_status_type THEN
    RAISE EXCEPTION 'Booking tidak lagi menunggu pembayaran.';
  END IF;

  IF v_booking.payment_expires_at <= NOW() THEN
    RAISE EXCEPTION 'Batas waktu pembayaran telah kedaluwarsa.';
  END IF;

  IF v_booking.payment_route IS NULL THEN
    IF p_route = 'manual_qris' AND NOT EXISTS (
      SELECT 1 FROM public.qris_payment_settings
      WHERE id = TRUE AND is_active
    ) THEN
      RAISE EXCEPTION 'Pembayaran QRIS sedang tidak aktif.';
    END IF;

    IF p_route = 'manual_bank_transfer' AND NOT EXISTS (
      SELECT 1 FROM public.bank_transfer_settings
      WHERE id = TRUE AND is_active
    ) THEN
      RAISE EXCEPTION 'Transfer bank sedang tidak aktif.';
    END IF;

    UPDATE public.bookings
    SET payment_route = p_route, updated_at = NOW()
    WHERE id = p_booking_id;
    RETURN TRUE;
  END IF;

  IF v_booking.payment_route <> p_route THEN
    RAISE EXCEPTION 'Booking ini sudah mengunci metode pembayaran % dan tidak dapat berpindah.',
      v_booking.payment_route;
  END IF;

  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_booking_payment_route(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_booking_payment_route(UUID, TEXT) TO authenticated;


-- Remove Xendit as a server-side settlement provider as well.
-- The default is now manual QRIS; callers must explicitly pass bank transfer.
CREATE OR REPLACE FUNCTION public.settle_booking_payment(
  p_booking_id UUID,
  p_provider public.payment_provider_type DEFAULT 'manual_qris',
  p_provider_charge_id TEXT DEFAULT NULL,
  p_payment_method TEXT DEFAULT 'qris',
  p_webhook_payload JSONB DEFAULT '{}'::jsonb
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_route TEXT := p_provider::TEXT;
BEGIN
  IF session_user NOT IN ('postgres','supabase_admin')
     AND COALESCE(auth.jwt() ->> 'role','') <> 'service_role' THEN
    RAISE EXCEPTION 'Akses Ditolak: settlement hanya boleh dipanggil dari server.';
  END IF;

  IF p_provider IS NULL OR p_provider NOT IN (
    'manual_qris'::public.payment_provider_type,
    'manual_bank_transfer'::public.payment_provider_type
  ) THEN
    RAISE EXCEPTION 'Provider pembayaran tidak lagi didukung.';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking tidak ditemukan.';
  END IF;

  IF v_booking.status <> 'pending_payment'::public.booking_status_type THEN
    IF v_booking.status IN (
      'paid_held_in_escrow'::public.booking_status_type,
      'confirmed_by_talent'::public.booking_status_type,
      'in_progress'::public.booking_status_type,
      'completed'::public.booking_status_type
    ) THEN
      RETURN TRUE;
    END IF;
    RAISE EXCEPTION 'Booking sudah berstatus % dan tidak dapat dibayar.', v_booking.status;
  END IF;

  IF v_booking.payment_expires_at <= NOW() THEN
    UPDATE public.bookings
    SET status = 'expired'::public.booking_status_type,
        cancellation_reason = 'Batas waktu pembayaran telah habis',
        updated_at = NOW()
    WHERE id = p_booking_id;
    RAISE EXCEPTION 'Batas waktu pembayaran telah kedaluwarsa.';
  END IF;

  IF v_booking.payment_route IS NULL THEN
    UPDATE public.bookings
    SET payment_route = v_route, updated_at = NOW()
    WHERE id = p_booking_id;
  ELSIF v_booking.payment_route <> v_route THEN
    RAISE EXCEPTION 'Pembayaran ditolak: booking terkunci pada metode %.', v_booking.payment_route;
  END IF;

  INSERT INTO public.payments(
    booking_id, provider, provider_charge_id, payment_method,
    amount, payment_status, paid_at, webhook_payload_history
  )
  VALUES (
    v_booking.id, p_provider, p_provider_charge_id,
    COALESCE(NULLIF(TRIM(p_payment_method), ''), 'qris'),
    v_booking.gross_amount, 'settled_held'::public.payment_status_type,
    NOW(), ARRAY[COALESCE(p_webhook_payload, '{}'::jsonb)]
  )
  ON CONFLICT (booking_id) DO UPDATE SET
    provider = EXCLUDED.provider,
    provider_charge_id = COALESCE(EXCLUDED.provider_charge_id, public.payments.provider_charge_id),
    payment_method = EXCLUDED.payment_method,
    payment_status = 'settled_held'::public.payment_status_type,
    paid_at = COALESCE(public.payments.paid_at, NOW()),
    webhook_payload_history = array_append(
      public.payments.webhook_payload_history,
      COALESCE(p_webhook_payload, '{}'::jsonb)
    ),
    updated_at = NOW();

  UPDATE public.bookings
  SET status = 'paid_held_in_escrow'::public.booking_status_type,
      updated_at = NOW()
  WHERE id = v_booking.id;

  RETURN TRUE;
END;
$function$;
