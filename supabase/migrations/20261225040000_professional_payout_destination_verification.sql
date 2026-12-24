-- Finance-reviewed Professional provider payout destinations.
-- Existing payout requests retain their immutable bank snapshots; new requests
-- must use a verified destination with bank ownership proof and KTP name match.

ALTER TABLE public.professional_provider_payout_requests
  ADD COLUMN IF NOT EXISTS payout_destination_id uuid;

CREATE TABLE IF NOT EXISTS public.professional_provider_payout_destinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_user_id uuid NOT NULL REFERENCES public.professional_provider_profiles(user_id) ON DELETE RESTRICT,
  bank_name varchar(100) NOT NULL,
  bank_account_number varchar(40) NOT NULL,
  bank_account_holder_name varchar(150) NOT NULL,
  ownership_proof_path text NOT NULL,
  status text NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review','verified','rejected','superseded')),
  rejection_reason text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by_admin_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_payout_destination_account_digits CHECK (bank_account_number ~ '^[0-9]{5,40}
    (status = 'pending_review' AND reviewed_at IS NULL AND reviewed_by_admin_id IS NULL)
    OR (status <> 'pending_review' AND reviewed_at IS NOT NULL AND reviewed_by_admin_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_professional_payout_destinations_provider_history
  ON public.professional_provider_payout_destinations(provider_user_id, submitted_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_professional_payout_destinations_one_pending
  ON public.professional_provider_payout_destinations(provider_user_id)
  WHERE status = 'pending_review';

ALTER TABLE public.professional_provider_payout_requests
  ADD CONSTRAINT professional_provider_payout_destination_fk
  FOREIGN KEY (payout_destination_id)
  REFERENCES public.professional_provider_payout_destinations(id)
  ON DELETE RESTRICT;

ALTER TABLE public.professional_provider_payout_destinations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_provider_payout_destinations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.professional_provider_payout_destinations TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'professional-payout-verification-documents',
  'professional-payout-verification-documents',
  false,
  5242880,
  ARRAY['image/jpeg','image/png','image/webp','application/pdf']::text[]
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS professional_payout_proof_owner_upload ON storage.objects;
CREATE POLICY professional_payout_proof_owner_upload
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'professional-payout-verification-documents'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND (storage.foldername(name))[2] = 'ownership'
  AND EXISTS (
    SELECT 1
    FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id = p.user_id
    WHERE p.user_id = (SELECT auth.uid())
      AND p.is_profile_complete IS TRUE
      AND u.account_status::text = 'active'
  )
);

DROP POLICY IF EXISTS professional_payout_proof_owner_or_finance_read ON storage.objects;
CREATE POLICY professional_payout_proof_owner_or_finance_read
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'professional-payout-verification-documents'
  AND (
    (storage.foldername(name))[1] = (SELECT auth.uid())::text
    OR public.has_admin_permission('finance')
  )
);

CREATE OR REPLACE FUNCTION public.submit_professional_payout_destination(
  p_bank_name text,
  p_bank_account_number text,
  p_bank_account_holder_name text,
  p_ownership_proof_path text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_destination_id uuid;
  v_legal_name text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;
  IF char_length(trim(coalesce(p_bank_name,''))) NOT BETWEEN 2 AND 100
     OR trim(coalesce(p_bank_account_number,'')) !~ '^[0-9]{5,40}
     OR char_length(trim(coalesce(p_bank_account_holder_name,''))) NOT BETWEEN 2 AND 150 THEN
    RAISE EXCEPTION 'Data rekening bank tidak valid.' USING ERRCODE = '22023';
  END IF;
  IF p_ownership_proof_path IS NULL
     OR (storage.foldername(p_ownership_proof_path))[1] <> v_actor::text
     OR (storage.foldername(p_ownership_proof_path))[2] <> 'ownership' THEN
    RAISE EXCEPTION 'Bukti kepemilikan rekening harus diunggah ke folder pribadi Anda.' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.professional_provider_profiles
  WHERE user_id = v_actor AND review_status = 'approved' AND is_profile_complete IS TRUE
  FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = v_actor AND u.account_status::text = 'active' AND u.is_verified_18 IS TRUE
  ) THEN
    RAISE EXCEPTION 'Profil penyedia Profesional harus aktif dan disetujui.' USING ERRCODE = '42501';
  END IF;

  SELECT ui.full_legal_name INTO v_legal_name
  FROM public.user_identities ui
  WHERE ui.id = v_actor AND ui.ktp_verification_status::text = 'verified';
  IF v_legal_name IS NULL THEN
    RAISE EXCEPTION 'Identitas KTP harus terverifikasi sebelum rekening diajukan.' USING ERRCODE = '42501';
  END IF;

  IF upper(regexp_replace(trim(p_bank_account_holder_name), '[^[:alnum:]]', '', 'g'))
     <> upper(regexp_replace(trim(v_legal_name), '[^[:alnum:]]', '', 'g')) THEN
    RAISE EXCEPTION 'Nama pemilik rekening harus cocok dengan nama legal KTP terverifikasi.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id = 'professional-payout-verification-documents'
      AND o.name = p_ownership_proof_path
      AND o.owner_id = v_actor::text
  ) THEN
    RAISE EXCEPTION 'Bukti kepemilikan rekening tidak ditemukan pada penyimpanan pribadi.' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.professional_provider_payout_destinations d
    WHERE d.provider_user_id = v_actor AND d.status = 'pending_review'
  ) THEN
    RAISE EXCEPTION 'Pengajuan rekening Anda masih menunggu pemeriksaan Finance.' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.professional_provider_payout_destinations(
    provider_user_id, bank_name, bank_account_number,
    bank_account_holder_name, ownership_proof_path
  ) VALUES (
    v_actor, trim(p_bank_name), trim(p_bank_account_number),
    trim(p_bank_account_holder_name), p_ownership_proof_path
  )
  RETURNING id INTO v_destination_id;

  RETURN v_destination_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_professional_payout_destination()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;

  SELECT jsonb_build_object(
    'id', d.id,
    'bank_name', d.bank_name,
    'account_holder_name', d.bank_account_holder_name,
    'masked_account_number', CASE
      WHEN length(d.bank_account_number) <= 4 THEN d.bank_account_number
      ELSE repeat('•', length(d.bank_account_number) - 4) || right(d.bank_account_number, 4)
    END,
    'status', d.status,
    'rejection_reason', d.rejection_reason,
    'submitted_at', d.submitted_at,
    'reviewed_at', d.reviewed_at
  ) INTO v_result
  FROM public.professional_provider_payout_destinations d
  WHERE d.provider_user_id = v_actor
  ORDER BY d.submitted_at DESC
  LIMIT 1;

  RETURN coalesce(v_result, '{}'::jsonb);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_professional_payout_destinations()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat memeriksa rekening Profesional.' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.submitted_at DESC), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT d.id, d.provider_user_id, p.display_name AS provider_display_name,
      ui.full_legal_name AS verified_legal_name, d.bank_name,
      d.bank_account_number, d.bank_account_holder_name,
      d.ownership_proof_path, d.status, d.rejection_reason,
      d.submitted_at, d.reviewed_at, d.reviewed_by_admin_id
    FROM public.professional_provider_payout_destinations d
    JOIN public.professional_provider_profiles p ON p.user_id = d.provider_user_id
    JOIN public.user_identities ui ON ui.id = d.provider_user_id
    WHERE d.status = 'pending_review'
    ORDER BY d.submitted_at ASC
    LIMIT 100
  ) q;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_professional_payout_destination(
  p_destination_id uuid,
  p_decision text,
  p_review_note text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_destination public.professional_provider_payout_destinations%ROWTYPE;
  v_legal_name text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat menyetujui rekening Profesional.' USING ERRCODE = '42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('verified','rejected') THEN
    RAISE EXCEPTION 'Keputusan pemeriksaan tidak valid.' USING ERRCODE = '22023';
  END IF;
  IF char_length(trim(coalesce(p_review_note,''))) < 5 THEN
    RAISE EXCEPTION 'Catatan pemeriksaan wajib diisi.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_destination
  FROM public.professional_provider_payout_destinations
  WHERE id = p_destination_id
  FOR UPDATE;
  IF NOT FOUND OR v_destination.status <> 'pending_review' THEN
    RAISE EXCEPTION 'Pengajuan rekening tidak ditemukan atau sudah diperiksa.' USING ERRCODE = '55000';
  END IF;
  IF v_destination.provider_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Pemeriksa tidak boleh menyetujui rekening miliknya sendiri.' USING ERRCODE = '42501';
  END IF;

  IF p_decision = 'verified' THEN
    SELECT ui.full_legal_name INTO v_legal_name
    FROM public.user_identities ui
    WHERE ui.id = v_destination.provider_user_id
      AND ui.ktp_verification_status::text = 'verified';

    IF v_legal_name IS NULL
       OR upper(regexp_replace(trim(v_destination.bank_account_holder_name), '[^[:alnum:]]', '', 'g'))
          <> upper(regexp_replace(trim(v_legal_name), '[^[:alnum:]]', '', 'g')) THEN
      RAISE EXCEPTION 'Rekening tidak dapat disetujui: nama pemilik tidak cocok dengan KTP terverifikasi.' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM storage.objects o
      WHERE o.bucket_id = 'professional-payout-verification-documents'
        AND o.name = v_destination.ownership_proof_path
        AND o.owner_id = v_destination.provider_user_id::text
    ) THEN
      RAISE EXCEPTION 'Bukti kepemilikan rekening tidak tersedia.' USING ERRCODE = '23514';
    END IF;

    UPDATE public.professional_provider_payout_destinations
       SET status = 'superseded', updated_at = now()
     WHERE provider_user_id = v_destination.provider_user_id
       AND status = 'verified';

    UPDATE public.professional_provider_payout_destinations
       SET status = 'verified', reviewed_by_admin_id = auth.uid(),
           reviewed_at = now(), rejection_reason = NULL, updated_at = now()
     WHERE id = p_destination_id;
  ELSE
    UPDATE public.professional_provider_payout_destinations
       SET status = 'rejected', reviewed_by_admin_id = auth.uid(),
           reviewed_at = now(), rejection_reason = trim(p_review_note), updated_at = now()
     WHERE id = p_destination_id;
  END IF;

  INSERT INTO public.admin_audit_logs(
    admin_user_id, action_type, target_table, target_id, old_data, new_data
  ) VALUES (
    auth.uid(), 'professional_payout_destination_review',
    'professional_provider_payout_destinations', p_destination_id::text,
    jsonb_build_object('provider_user_id',v_destination.provider_user_id,'status',v_destination.status),
    jsonb_build_object('status',p_decision,'review_note',trim(p_review_note))
  );

  RETURN TRUE;
END;
$function$;

-- New payout requests snapshot only the Finance-verified destination.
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
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_existing public.professional_provider_payout_requests%ROWTYPE;
  v_destination public.professional_provider_payout_destinations%ROWTYPE;
  v_payout_id uuid;
  v_payout_number text;
  v_remaining bigint;
  v_earning record;
  v_available bigint;
  v_take bigint;
  v_legal_name text;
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

  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));

  SELECT * INTO v_existing
  FROM public.professional_provider_payout_requests
  WHERE idempotency_key = p_idempotency_key
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.provider_user_id <> v_actor
       OR v_existing.amount <> p_amount
       OR v_existing.bank_name <> trim(coalesce(p_bank_name,''))
       OR v_existing.bank_account_number <> trim(coalesce(p_bank_account_number,''))
       OR v_existing.bank_account_holder_name <> trim(coalesce(p_bank_account_holder_name,'')) THEN
      RAISE EXCEPTION 'Kunci idempotensi sudah digunakan untuk permintaan pencairan yang berbeda.' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  SELECT * INTO v_destination
  FROM public.professional_provider_payout_destinations d
  WHERE d.provider_user_id = v_actor AND d.status = 'verified'
  ORDER BY d.reviewed_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rekening pencairan harus diverifikasi Finance sebelum mengajukan pencairan.' USING ERRCODE = '42501';
  END IF;

  IF trim(coalesce(p_bank_name,'')) <> v_destination.bank_name
     OR trim(coalesce(p_bank_account_number,'')) <> v_destination.bank_account_number
     OR trim(coalesce(p_bank_account_holder_name,'')) <> v_destination.bank_account_holder_name THEN
    RAISE EXCEPTION 'Data rekening harus sama dengan rekening terverifikasi Finance.' USING ERRCODE = '22023';
  END IF;

  SELECT ui.full_legal_name INTO v_legal_name
  FROM public.user_identities ui
  WHERE ui.id = v_actor AND ui.ktp_verification_status::text = 'verified';
  IF v_legal_name IS NULL
     OR upper(regexp_replace(trim(v_destination.bank_account_holder_name), '[^[:alnum:]]', '', 'g'))
        <> upper(regexp_replace(trim(v_legal_name), '[^[:alnum:]]', '', 'g')) THEN
    RAISE EXCEPTION 'Identitas rekening tidak lagi cocok dengan KTP terverifikasi.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id = p.user_id
    WHERE p.user_id = v_actor
      AND p.review_status = 'approved'
      AND p.is_profile_complete IS TRUE
      AND u.account_status::text = 'active'
      AND u.is_verified_18 IS TRUE
  ) THEN
    RAISE EXCEPTION 'Hanya penyedia Profesional aktif yang sudah disetujui dan terverifikasi dapat mengajukan pencairan.' USING ERRCODE = '42501';
  END IF;

  PERFORM 1
  FROM public.professional_provider_earnings e
  WHERE e.provider_user_id = v_actor
    AND e.status IN ('available_for_payout','partially_paid_out')
    AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount
  ORDER BY e.available_at ASC NULLS LAST, e.created_at ASC
  FOR UPDATE;

  SELECT coalesce(sum(e.net_earning - e.allocated_payout_amount - e.paid_out_amount),0)::bigint
    INTO v_available
  FROM public.professional_provider_earnings e
  WHERE e.provider_user_id = v_actor
    AND e.status IN ('available_for_payout','partially_paid_out')
    AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount;

  IF p_amount > v_available THEN
    RAISE EXCEPTION 'Saldo Profesional tidak mencukupi. Tersedia: Rp%.', v_available USING ERRCODE = '22023';
  END IF;

  v_payout_number := 'YK' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,18));
  INSERT INTO public.professional_provider_payout_requests(
    payout_number, provider_user_id, amount, bank_name, bank_account_number,
    bank_account_holder_name, idempotency_key, payout_destination_id
  ) VALUES (
    v_payout_number, v_actor, p_amount, v_destination.bank_name,
    v_destination.bank_account_number, v_destination.bank_account_holder_name,
    p_idempotency_key, v_destination.id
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
       OR v_existing.bank_name <> v_destination.bank_name
       OR v_existing.bank_account_number <> v_destination.bank_account_number
       OR v_existing.bank_account_holder_name <> v_destination.bank_account_holder_name
       OR v_existing.payout_destination_id IS DISTINCT FROM v_destination.id THEN
      RAISE EXCEPTION 'Konflik kunci idempotensi pada permintaan pencairan Profesional.' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  v_remaining := p_amount;
  FOR v_earning IN
    SELECT e.id, e.net_earning, e.allocated_payout_amount, e.paid_out_amount
    FROM public.professional_provider_earnings e
    WHERE e.provider_user_id = v_actor
      AND e.status IN ('available_for_payout','partially_paid_out')
      AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount
    ORDER BY e.available_at ASC NULLS LAST, e.created_at ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_take := least(v_remaining, v_earning.net_earning - v_earning.allocated_payout_amount - v_earning.paid_out_amount);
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

REVOKE ALL ON FUNCTION public.submit_professional_payout_destination(text,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_professional_payout_destination() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_professional_payout_destinations() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_review_professional_payout_destination(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_professional_payout_destination(text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_professional_payout_destination() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_professional_payout_destinations() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_professional_payout_destination(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) TO authenticated;
),
  CONSTRAINT professional_payout_destination_review_state_check CHECK (
    (status = 'pending_review' AND reviewed_at IS NULL AND reviewed_by_admin_id IS NULL)
    OR (status <> 'pending_review' AND reviewed_at IS NOT NULL AND reviewed_by_admin_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_professional_payout_destinations_provider_history
  ON public.professional_provider_payout_destinations(provider_user_id, submitted_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_professional_payout_destinations_one_pending
  ON public.professional_provider_payout_destinations(provider_user_id)
  WHERE status = 'pending_review';

ALTER TABLE public.professional_provider_payout_requests
  ADD CONSTRAINT professional_provider_payout_destination_fk
  FOREIGN KEY (payout_destination_id)
  REFERENCES public.professional_provider_payout_destinations(id)
  ON DELETE RESTRICT;

ALTER TABLE public.professional_provider_payout_destinations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_provider_payout_destinations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.professional_provider_payout_destinations TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'professional-payout-verification-documents',
  'professional-payout-verification-documents',
  false,
  5242880,
  ARRAY['image/jpeg','image/png','image/webp','application/pdf']::text[]
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS professional_payout_proof_owner_upload ON storage.objects;
CREATE POLICY professional_payout_proof_owner_upload
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'professional-payout-verification-documents'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND (storage.foldername(name))[2] = 'ownership'
  AND EXISTS (
    SELECT 1
    FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id = p.user_id
    WHERE p.user_id = (SELECT auth.uid())
      AND p.is_profile_complete IS TRUE
      AND u.account_status::text = 'active'
  )
);

DROP POLICY IF EXISTS professional_payout_proof_owner_or_finance_read ON storage.objects;
CREATE POLICY professional_payout_proof_owner_or_finance_read
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'professional-payout-verification-documents'
  AND (
    (storage.foldername(name))[1] = (SELECT auth.uid())::text
    OR public.has_admin_permission('finance')
  )
);

CREATE OR REPLACE FUNCTION public.submit_professional_payout_destination(
  p_bank_name text,
  p_bank_account_number text,
  p_bank_account_holder_name text,
  p_ownership_proof_path text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_destination_id uuid;
  v_legal_name text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;
  IF char_length(trim(coalesce(p_bank_name,''))) NOT BETWEEN 2 AND 100
     OR char_length(trim(coalesce(p_bank_account_number,''))) NOT BETWEEN 5 AND 40
     OR char_length(trim(coalesce(p_bank_account_holder_name,''))) NOT BETWEEN 2 AND 150 THEN
    RAISE EXCEPTION 'Data rekening bank tidak valid.' USING ERRCODE = '22023';
  END IF;
  IF p_ownership_proof_path IS NULL
     OR (storage.foldername(p_ownership_proof_path))[1] <> v_actor::text
     OR (storage.foldername(p_ownership_proof_path))[2] <> 'ownership' THEN
    RAISE EXCEPTION 'Bukti kepemilikan rekening harus diunggah ke folder pribadi Anda.' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.professional_provider_profiles
  WHERE user_id = v_actor AND review_status = 'approved' AND is_profile_complete IS TRUE
  FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = v_actor AND u.account_status::text = 'active' AND u.is_verified_18 IS TRUE
  ) THEN
    RAISE EXCEPTION 'Profil penyedia Profesional harus aktif dan disetujui.' USING ERRCODE = '42501';
  END IF;

  SELECT ui.full_legal_name INTO v_legal_name
  FROM public.user_identities ui
  WHERE ui.id = v_actor AND ui.ktp_verification_status::text = 'verified';
  IF v_legal_name IS NULL THEN
    RAISE EXCEPTION 'Identitas KTP harus terverifikasi sebelum rekening diajukan.' USING ERRCODE = '42501';
  END IF;

  IF upper(regexp_replace(trim(p_bank_account_holder_name), '[^[:alnum:]]', '', 'g'))
     <> upper(regexp_replace(trim(v_legal_name), '[^[:alnum:]]', '', 'g')) THEN
    RAISE EXCEPTION 'Nama pemilik rekening harus cocok dengan nama legal KTP terverifikasi.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id = 'professional-payout-verification-documents'
      AND o.name = p_ownership_proof_path
      AND o.owner_id = v_actor::text
  ) THEN
    RAISE EXCEPTION 'Bukti kepemilikan rekening tidak ditemukan pada penyimpanan pribadi.' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.professional_provider_payout_destinations d
    WHERE d.provider_user_id = v_actor AND d.status = 'pending_review'
  ) THEN
    RAISE EXCEPTION 'Pengajuan rekening Anda masih menunggu pemeriksaan Finance.' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.professional_provider_payout_destinations(
    provider_user_id, bank_name, bank_account_number,
    bank_account_holder_name, ownership_proof_path
  ) VALUES (
    v_actor, trim(p_bank_name), trim(p_bank_account_number),
    trim(p_bank_account_holder_name), p_ownership_proof_path
  )
  RETURNING id INTO v_destination_id;

  RETURN v_destination_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_professional_payout_destination()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;

  SELECT jsonb_build_object(
    'id', d.id,
    'bank_name', d.bank_name,
    'account_holder_name', d.bank_account_holder_name,
    'masked_account_number', CASE
      WHEN length(d.bank_account_number) <= 4 THEN d.bank_account_number
      ELSE repeat('•', length(d.bank_account_number) - 4) || right(d.bank_account_number, 4)
    END,
    'status', d.status,
    'rejection_reason', d.rejection_reason,
    'submitted_at', d.submitted_at,
    'reviewed_at', d.reviewed_at
  ) INTO v_result
  FROM public.professional_provider_payout_destinations d
  WHERE d.provider_user_id = v_actor
  ORDER BY d.submitted_at DESC
  LIMIT 1;

  RETURN coalesce(v_result, '{}'::jsonb);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_professional_payout_destinations()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat memeriksa rekening Profesional.' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.submitted_at DESC), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT d.id, d.provider_user_id, p.display_name AS provider_display_name,
      ui.full_legal_name AS verified_legal_name, d.bank_name,
      d.bank_account_number, d.bank_account_holder_name,
      d.ownership_proof_path, d.status, d.rejection_reason,
      d.submitted_at, d.reviewed_at, d.reviewed_by_admin_id
    FROM public.professional_provider_payout_destinations d
    JOIN public.professional_provider_profiles p ON p.user_id = d.provider_user_id
    JOIN public.user_identities ui ON ui.id = d.provider_user_id
    WHERE d.status = 'pending_review'
    ORDER BY d.submitted_at ASC
    LIMIT 100
  ) q;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_professional_payout_destination(
  p_destination_id uuid,
  p_decision text,
  p_review_note text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_destination public.professional_provider_payout_destinations%ROWTYPE;
  v_legal_name text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat menyetujui rekening Profesional.' USING ERRCODE = '42501';
  END IF;
  IF p_decision NOT IN ('verified','rejected') THEN
    RAISE EXCEPTION 'Keputusan pemeriksaan tidak valid.' USING ERRCODE = '22023';
  END IF;
  IF char_length(trim(coalesce(p_review_note,''))) < 5 THEN
    RAISE EXCEPTION 'Catatan pemeriksaan wajib diisi.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_destination
  FROM public.professional_provider_payout_destinations
  WHERE id = p_destination_id
  FOR UPDATE;
  IF NOT FOUND OR v_destination.status <> 'pending_review' THEN
    RAISE EXCEPTION 'Pengajuan rekening tidak ditemukan atau sudah diperiksa.' USING ERRCODE = '55000';
  END IF;
  IF v_destination.provider_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Pemeriksa tidak boleh menyetujui rekening miliknya sendiri.' USING ERRCODE = '42501';
  END IF;

  IF p_decision = 'verified' THEN
    SELECT ui.full_legal_name INTO v_legal_name
    FROM public.user_identities ui
    WHERE ui.id = v_destination.provider_user_id
      AND ui.ktp_verification_status::text = 'verified';

    IF v_legal_name IS NULL
       OR upper(regexp_replace(trim(v_destination.bank_account_holder_name), '[^[:alnum:]]', '', 'g'))
          <> upper(regexp_replace(trim(v_legal_name), '[^[:alnum:]]', '', 'g')) THEN
      RAISE EXCEPTION 'Rekening tidak dapat disetujui: nama pemilik tidak cocok dengan KTP terverifikasi.' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM storage.objects o
      WHERE o.bucket_id = 'professional-payout-verification-documents'
        AND o.name = v_destination.ownership_proof_path
        AND o.owner_id = v_destination.provider_user_id::text
    ) THEN
      RAISE EXCEPTION 'Bukti kepemilikan rekening tidak tersedia.' USING ERRCODE = '23514';
    END IF;

    UPDATE public.professional_provider_payout_destinations
       SET status = 'superseded', updated_at = now()
     WHERE provider_user_id = v_destination.provider_user_id
       AND status = 'verified';

    UPDATE public.professional_provider_payout_destinations
       SET status = 'verified', reviewed_by_admin_id = auth.uid(),
           reviewed_at = now(), rejection_reason = NULL, updated_at = now()
     WHERE id = p_destination_id;
  ELSE
    UPDATE public.professional_provider_payout_destinations
       SET status = 'rejected', reviewed_by_admin_id = auth.uid(),
           reviewed_at = now(), rejection_reason = trim(p_review_note), updated_at = now()
     WHERE id = p_destination_id;
  END IF;

  INSERT INTO public.admin_audit_logs(
    admin_user_id, action_type, target_table, target_id, old_data, new_data
  ) VALUES (
    auth.uid(), 'professional_payout_destination_review',
    'professional_provider_payout_destinations', p_destination_id::text,
    jsonb_build_object('provider_user_id',v_destination.provider_user_id,'status',v_destination.status),
    jsonb_build_object('status',p_decision,'review_note',trim(p_review_note))
  );

  RETURN TRUE;
END;
$function$;

-- New payout requests snapshot only the Finance-verified destination.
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
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_existing public.professional_provider_payout_requests%ROWTYPE;
  v_destination public.professional_provider_payout_destinations%ROWTYPE;
  v_payout_id uuid;
  v_payout_number text;
  v_remaining bigint;
  v_earning record;
  v_available bigint;
  v_take bigint;
  v_legal_name text;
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

  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));

  SELECT * INTO v_existing
  FROM public.professional_provider_payout_requests
  WHERE idempotency_key = p_idempotency_key
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.provider_user_id <> v_actor
       OR v_existing.amount <> p_amount
       OR v_existing.bank_name <> trim(coalesce(p_bank_name,''))
       OR v_existing.bank_account_number <> trim(coalesce(p_bank_account_number,''))
       OR v_existing.bank_account_holder_name <> trim(coalesce(p_bank_account_holder_name,'')) THEN
      RAISE EXCEPTION 'Kunci idempotensi sudah digunakan untuk permintaan pencairan yang berbeda.' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  SELECT * INTO v_destination
  FROM public.professional_provider_payout_destinations d
  WHERE d.provider_user_id = v_actor AND d.status = 'verified'
  ORDER BY d.reviewed_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rekening pencairan harus diverifikasi Finance sebelum mengajukan pencairan.' USING ERRCODE = '42501';
  END IF;

  IF trim(coalesce(p_bank_name,'')) <> v_destination.bank_name
     OR trim(coalesce(p_bank_account_number,'')) <> v_destination.bank_account_number
     OR trim(coalesce(p_bank_account_holder_name,'')) <> v_destination.bank_account_holder_name THEN
    RAISE EXCEPTION 'Data rekening harus sama dengan rekening terverifikasi Finance.' USING ERRCODE = '22023';
  END IF;

  SELECT ui.full_legal_name INTO v_legal_name
  FROM public.user_identities ui
  WHERE ui.id = v_actor AND ui.ktp_verification_status::text = 'verified';
  IF v_legal_name IS NULL
     OR upper(regexp_replace(trim(v_destination.bank_account_holder_name), '[^[:alnum:]]', '', 'g'))
        <> upper(regexp_replace(trim(v_legal_name), '[^[:alnum:]]', '', 'g')) THEN
    RAISE EXCEPTION 'Identitas rekening tidak lagi cocok dengan KTP terverifikasi.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id = p.user_id
    WHERE p.user_id = v_actor
      AND p.review_status = 'approved'
      AND p.is_profile_complete IS TRUE
      AND u.account_status::text = 'active'
      AND u.is_verified_18 IS TRUE
  ) THEN
    RAISE EXCEPTION 'Hanya penyedia Profesional aktif yang sudah disetujui dan terverifikasi dapat mengajukan pencairan.' USING ERRCODE = '42501';
  END IF;

  PERFORM 1
  FROM public.professional_provider_earnings e
  WHERE e.provider_user_id = v_actor
    AND e.status IN ('available_for_payout','partially_paid_out')
    AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount
  ORDER BY e.available_at ASC NULLS LAST, e.created_at ASC
  FOR UPDATE;

  SELECT coalesce(sum(e.net_earning - e.allocated_payout_amount - e.paid_out_amount),0)::bigint
    INTO v_available
  FROM public.professional_provider_earnings e
  WHERE e.provider_user_id = v_actor
    AND e.status IN ('available_for_payout','partially_paid_out')
    AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount;

  IF p_amount > v_available THEN
    RAISE EXCEPTION 'Saldo Profesional tidak mencukupi. Tersedia: Rp%.', v_available USING ERRCODE = '22023';
  END IF;

  v_payout_number := 'YK' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,18));
  INSERT INTO public.professional_provider_payout_requests(
    payout_number, provider_user_id, amount, bank_name, bank_account_number,
    bank_account_holder_name, idempotency_key, payout_destination_id
  ) VALUES (
    v_payout_number, v_actor, p_amount, v_destination.bank_name,
    v_destination.bank_account_number, v_destination.bank_account_holder_name,
    p_idempotency_key, v_destination.id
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
       OR v_existing.bank_name <> v_destination.bank_name
       OR v_existing.bank_account_number <> v_destination.bank_account_number
       OR v_existing.bank_account_holder_name <> v_destination.bank_account_holder_name
       OR v_existing.payout_destination_id IS DISTINCT FROM v_destination.id THEN
      RAISE EXCEPTION 'Konflik kunci idempotensi pada permintaan pencairan Profesional.' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  v_remaining := p_amount;
  FOR v_earning IN
    SELECT e.id, e.net_earning, e.allocated_payout_amount, e.paid_out_amount
    FROM public.professional_provider_earnings e
    WHERE e.provider_user_id = v_actor
      AND e.status IN ('available_for_payout','partially_paid_out')
      AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount
    ORDER BY e.available_at ASC NULLS LAST, e.created_at ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_take := least(v_remaining, v_earning.net_earning - v_earning.allocated_payout_amount - v_earning.paid_out_amount);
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

REVOKE ALL ON FUNCTION public.submit_professional_payout_destination(text,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_professional_payout_destination() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_professional_payout_destinations() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_review_professional_payout_destination(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_professional_payout_destination(text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_professional_payout_destination() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_professional_payout_destinations() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_professional_payout_destination(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) TO authenticated;

     OR char_length(trim(coalesce(p_bank_account_holder_name,''))) NOT BETWEEN 2 AND 150 THEN
    RAISE EXCEPTION 'Data rekening bank tidak valid.' USING ERRCODE = '22023';
  END IF;
  IF p_ownership_proof_path IS NULL
     OR (storage.foldername(p_ownership_proof_path))[1] <> v_actor::text
     OR (storage.foldername(p_ownership_proof_path))[2] <> 'ownership' THEN
    RAISE EXCEPTION 'Bukti kepemilikan rekening harus diunggah ke folder pribadi Anda.' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.professional_provider_profiles
  WHERE user_id = v_actor AND review_status = 'approved' AND is_profile_complete IS TRUE
  FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = v_actor AND u.account_status::text = 'active' AND u.is_verified_18 IS TRUE
  ) THEN
    RAISE EXCEPTION 'Profil penyedia Profesional harus aktif dan disetujui.' USING ERRCODE = '42501';
  END IF;

  SELECT ui.full_legal_name INTO v_legal_name
  FROM public.user_identities ui
  WHERE ui.id = v_actor AND ui.ktp_verification_status::text = 'verified';
  IF v_legal_name IS NULL THEN
    RAISE EXCEPTION 'Identitas KTP harus terverifikasi sebelum rekening diajukan.' USING ERRCODE = '42501';
  END IF;

  IF upper(regexp_replace(trim(p_bank_account_holder_name), '[^[:alnum:]]', '', 'g'))
     <> upper(regexp_replace(trim(v_legal_name), '[^[:alnum:]]', '', 'g')) THEN
    RAISE EXCEPTION 'Nama pemilik rekening harus cocok dengan nama legal KTP terverifikasi.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id = 'professional-payout-verification-documents'
      AND o.name = p_ownership_proof_path
      AND o.owner_id = v_actor::text
  ) THEN
    RAISE EXCEPTION 'Bukti kepemilikan rekening tidak ditemukan pada penyimpanan pribadi.' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.professional_provider_payout_destinations d
    WHERE d.provider_user_id = v_actor AND d.status = 'pending_review'
  ) THEN
    RAISE EXCEPTION 'Pengajuan rekening Anda masih menunggu pemeriksaan Finance.' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.professional_provider_payout_destinations(
    provider_user_id, bank_name, bank_account_number,
    bank_account_holder_name, ownership_proof_path
  ) VALUES (
    v_actor, trim(p_bank_name), trim(p_bank_account_number),
    trim(p_bank_account_holder_name), p_ownership_proof_path
  )
  RETURNING id INTO v_destination_id;

  RETURN v_destination_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_professional_payout_destination()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;

  SELECT jsonb_build_object(
    'id', d.id,
    'bank_name', d.bank_name,
    'account_holder_name', d.bank_account_holder_name,
    'masked_account_number', CASE
      WHEN length(d.bank_account_number) <= 4 THEN d.bank_account_number
      ELSE repeat('•', length(d.bank_account_number) - 4) || right(d.bank_account_number, 4)
    END,
    'status', d.status,
    'rejection_reason', d.rejection_reason,
    'submitted_at', d.submitted_at,
    'reviewed_at', d.reviewed_at
  ) INTO v_result
  FROM public.professional_provider_payout_destinations d
  WHERE d.provider_user_id = v_actor
  ORDER BY d.submitted_at DESC
  LIMIT 1;

  RETURN coalesce(v_result, '{}'::jsonb);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_professional_payout_destinations()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat memeriksa rekening Profesional.' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.submitted_at DESC), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT d.id, d.provider_user_id, p.display_name AS provider_display_name,
      ui.full_legal_name AS verified_legal_name, d.bank_name,
      d.bank_account_number, d.bank_account_holder_name,
      d.ownership_proof_path, d.status, d.rejection_reason,
      d.submitted_at, d.reviewed_at, d.reviewed_by_admin_id
    FROM public.professional_provider_payout_destinations d
    JOIN public.professional_provider_profiles p ON p.user_id = d.provider_user_id
    JOIN public.user_identities ui ON ui.id = d.provider_user_id
    WHERE d.status = 'pending_review'
    ORDER BY d.submitted_at ASC
    LIMIT 100
  ) q;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_professional_payout_destination(
  p_destination_id uuid,
  p_decision text,
  p_review_note text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_destination public.professional_provider_payout_destinations%ROWTYPE;
  v_legal_name text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat menyetujui rekening Profesional.' USING ERRCODE = '42501';
  END IF;
  IF p_decision NOT IN ('verified','rejected') THEN
    RAISE EXCEPTION 'Keputusan pemeriksaan tidak valid.' USING ERRCODE = '22023';
  END IF;
  IF char_length(trim(coalesce(p_review_note,''))) < 5 THEN
    RAISE EXCEPTION 'Catatan pemeriksaan wajib diisi.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_destination
  FROM public.professional_provider_payout_destinations
  WHERE id = p_destination_id
  FOR UPDATE;
  IF NOT FOUND OR v_destination.status <> 'pending_review' THEN
    RAISE EXCEPTION 'Pengajuan rekening tidak ditemukan atau sudah diperiksa.' USING ERRCODE = '55000';
  END IF;
  IF v_destination.provider_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Pemeriksa tidak boleh menyetujui rekening miliknya sendiri.' USING ERRCODE = '42501';
  END IF;

  IF p_decision = 'verified' THEN
    SELECT ui.full_legal_name INTO v_legal_name
    FROM public.user_identities ui
    WHERE ui.id = v_destination.provider_user_id
      AND ui.ktp_verification_status::text = 'verified';

    IF v_legal_name IS NULL
       OR upper(regexp_replace(trim(v_destination.bank_account_holder_name), '[^[:alnum:]]', '', 'g'))
          <> upper(regexp_replace(trim(v_legal_name), '[^[:alnum:]]', '', 'g')) THEN
      RAISE EXCEPTION 'Rekening tidak dapat disetujui: nama pemilik tidak cocok dengan KTP terverifikasi.' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM storage.objects o
      WHERE o.bucket_id = 'professional-payout-verification-documents'
        AND o.name = v_destination.ownership_proof_path
        AND o.owner_id = v_destination.provider_user_id::text
    ) THEN
      RAISE EXCEPTION 'Bukti kepemilikan rekening tidak tersedia.' USING ERRCODE = '23514';
    END IF;

    UPDATE public.professional_provider_payout_destinations
       SET status = 'superseded', updated_at = now()
     WHERE provider_user_id = v_destination.provider_user_id
       AND status = 'verified';

    UPDATE public.professional_provider_payout_destinations
       SET status = 'verified', reviewed_by_admin_id = auth.uid(),
           reviewed_at = now(), rejection_reason = NULL, updated_at = now()
     WHERE id = p_destination_id;
  ELSE
    UPDATE public.professional_provider_payout_destinations
       SET status = 'rejected', reviewed_by_admin_id = auth.uid(),
           reviewed_at = now(), rejection_reason = trim(p_review_note), updated_at = now()
     WHERE id = p_destination_id;
  END IF;

  INSERT INTO public.admin_audit_logs(
    admin_user_id, action_type, target_table, target_id, old_data, new_data
  ) VALUES (
    auth.uid(), 'professional_payout_destination_review',
    'professional_provider_payout_destinations', p_destination_id::text,
    jsonb_build_object('provider_user_id',v_destination.provider_user_id,'status',v_destination.status),
    jsonb_build_object('status',p_decision,'review_note',trim(p_review_note))
  );

  RETURN TRUE;
END;
$function$;

-- New payout requests snapshot only the Finance-verified destination.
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
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_existing public.professional_provider_payout_requests%ROWTYPE;
  v_destination public.professional_provider_payout_destinations%ROWTYPE;
  v_payout_id uuid;
  v_payout_number text;
  v_remaining bigint;
  v_earning record;
  v_available bigint;
  v_take bigint;
  v_legal_name text;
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

  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));

  SELECT * INTO v_existing
  FROM public.professional_provider_payout_requests
  WHERE idempotency_key = p_idempotency_key
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.provider_user_id <> v_actor
       OR v_existing.amount <> p_amount
       OR v_existing.bank_name <> trim(coalesce(p_bank_name,''))
       OR v_existing.bank_account_number <> trim(coalesce(p_bank_account_number,''))
       OR v_existing.bank_account_holder_name <> trim(coalesce(p_bank_account_holder_name,'')) THEN
      RAISE EXCEPTION 'Kunci idempotensi sudah digunakan untuk permintaan pencairan yang berbeda.' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  SELECT * INTO v_destination
  FROM public.professional_provider_payout_destinations d
  WHERE d.provider_user_id = v_actor AND d.status = 'verified'
  ORDER BY d.reviewed_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rekening pencairan harus diverifikasi Finance sebelum mengajukan pencairan.' USING ERRCODE = '42501';
  END IF;

  IF trim(coalesce(p_bank_name,'')) <> v_destination.bank_name
     OR trim(coalesce(p_bank_account_number,'')) <> v_destination.bank_account_number
     OR trim(coalesce(p_bank_account_holder_name,'')) <> v_destination.bank_account_holder_name THEN
    RAISE EXCEPTION 'Data rekening harus sama dengan rekening terverifikasi Finance.' USING ERRCODE = '22023';
  END IF;

  SELECT ui.full_legal_name INTO v_legal_name
  FROM public.user_identities ui
  WHERE ui.id = v_actor AND ui.ktp_verification_status::text = 'verified';
  IF v_legal_name IS NULL
     OR upper(regexp_replace(trim(v_destination.bank_account_holder_name), '[^[:alnum:]]', '', 'g'))
        <> upper(regexp_replace(trim(v_legal_name), '[^[:alnum:]]', '', 'g')) THEN
    RAISE EXCEPTION 'Identitas rekening tidak lagi cocok dengan KTP terverifikasi.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id = p.user_id
    WHERE p.user_id = v_actor
      AND p.review_status = 'approved'
      AND p.is_profile_complete IS TRUE
      AND u.account_status::text = 'active'
      AND u.is_verified_18 IS TRUE
  ) THEN
    RAISE EXCEPTION 'Hanya penyedia Profesional aktif yang sudah disetujui dan terverifikasi dapat mengajukan pencairan.' USING ERRCODE = '42501';
  END IF;

  PERFORM 1
  FROM public.professional_provider_earnings e
  WHERE e.provider_user_id = v_actor
    AND e.status IN ('available_for_payout','partially_paid_out')
    AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount
  ORDER BY e.available_at ASC NULLS LAST, e.created_at ASC
  FOR UPDATE;

  SELECT coalesce(sum(e.net_earning - e.allocated_payout_amount - e.paid_out_amount),0)::bigint
    INTO v_available
  FROM public.professional_provider_earnings e
  WHERE e.provider_user_id = v_actor
    AND e.status IN ('available_for_payout','partially_paid_out')
    AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount;

  IF p_amount > v_available THEN
    RAISE EXCEPTION 'Saldo Profesional tidak mencukupi. Tersedia: Rp%.', v_available USING ERRCODE = '22023';
  END IF;

  v_payout_number := 'YK' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,18));
  INSERT INTO public.professional_provider_payout_requests(
    payout_number, provider_user_id, amount, bank_name, bank_account_number,
    bank_account_holder_name, idempotency_key, payout_destination_id
  ) VALUES (
    v_payout_number, v_actor, p_amount, v_destination.bank_name,
    v_destination.bank_account_number, v_destination.bank_account_holder_name,
    p_idempotency_key, v_destination.id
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
       OR v_existing.bank_name <> v_destination.bank_name
       OR v_existing.bank_account_number <> v_destination.bank_account_number
       OR v_existing.bank_account_holder_name <> v_destination.bank_account_holder_name
       OR v_existing.payout_destination_id IS DISTINCT FROM v_destination.id THEN
      RAISE EXCEPTION 'Konflik kunci idempotensi pada permintaan pencairan Profesional.' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  v_remaining := p_amount;
  FOR v_earning IN
    SELECT e.id, e.net_earning, e.allocated_payout_amount, e.paid_out_amount
    FROM public.professional_provider_earnings e
    WHERE e.provider_user_id = v_actor
      AND e.status IN ('available_for_payout','partially_paid_out')
      AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount
    ORDER BY e.available_at ASC NULLS LAST, e.created_at ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_take := least(v_remaining, v_earning.net_earning - v_earning.allocated_payout_amount - v_earning.paid_out_amount);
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

REVOKE ALL ON FUNCTION public.submit_professional_payout_destination(text,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_professional_payout_destination() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_professional_payout_destinations() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_review_professional_payout_destination(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_professional_payout_destination(text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_professional_payout_destination() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_professional_payout_destinations() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_professional_payout_destination(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) TO authenticated;
),
  CONSTRAINT professional_payout_destination_review_state_check CHECK (
    (status = 'pending_review' AND reviewed_at IS NULL AND reviewed_by_admin_id IS NULL)
    OR (status <> 'pending_review' AND reviewed_at IS NOT NULL AND reviewed_by_admin_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_professional_payout_destinations_provider_history
  ON public.professional_provider_payout_destinations(provider_user_id, submitted_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_professional_payout_destinations_one_pending
  ON public.professional_provider_payout_destinations(provider_user_id)
  WHERE status = 'pending_review';

ALTER TABLE public.professional_provider_payout_requests
  ADD CONSTRAINT professional_provider_payout_destination_fk
  FOREIGN KEY (payout_destination_id)
  REFERENCES public.professional_provider_payout_destinations(id)
  ON DELETE RESTRICT;

ALTER TABLE public.professional_provider_payout_destinations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_provider_payout_destinations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.professional_provider_payout_destinations TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'professional-payout-verification-documents',
  'professional-payout-verification-documents',
  false,
  5242880,
  ARRAY['image/jpeg','image/png','image/webp','application/pdf']::text[]
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS professional_payout_proof_owner_upload ON storage.objects;
CREATE POLICY professional_payout_proof_owner_upload
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'professional-payout-verification-documents'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND (storage.foldername(name))[2] = 'ownership'
  AND EXISTS (
    SELECT 1
    FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id = p.user_id
    WHERE p.user_id = (SELECT auth.uid())
      AND p.is_profile_complete IS TRUE
      AND u.account_status::text = 'active'
  )
);

DROP POLICY IF EXISTS professional_payout_proof_owner_or_finance_read ON storage.objects;
CREATE POLICY professional_payout_proof_owner_or_finance_read
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'professional-payout-verification-documents'
  AND (
    (storage.foldername(name))[1] = (SELECT auth.uid())::text
    OR public.has_admin_permission('finance')
  )
);

CREATE OR REPLACE FUNCTION public.submit_professional_payout_destination(
  p_bank_name text,
  p_bank_account_number text,
  p_bank_account_holder_name text,
  p_ownership_proof_path text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_destination_id uuid;
  v_legal_name text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;
  IF char_length(trim(coalesce(p_bank_name,''))) NOT BETWEEN 2 AND 100
     OR char_length(trim(coalesce(p_bank_account_number,''))) NOT BETWEEN 5 AND 40
     OR char_length(trim(coalesce(p_bank_account_holder_name,''))) NOT BETWEEN 2 AND 150 THEN
    RAISE EXCEPTION 'Data rekening bank tidak valid.' USING ERRCODE = '22023';
  END IF;
  IF p_ownership_proof_path IS NULL
     OR (storage.foldername(p_ownership_proof_path))[1] <> v_actor::text
     OR (storage.foldername(p_ownership_proof_path))[2] <> 'ownership' THEN
    RAISE EXCEPTION 'Bukti kepemilikan rekening harus diunggah ke folder pribadi Anda.' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.professional_provider_profiles
  WHERE user_id = v_actor AND review_status = 'approved' AND is_profile_complete IS TRUE
  FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = v_actor AND u.account_status::text = 'active' AND u.is_verified_18 IS TRUE
  ) THEN
    RAISE EXCEPTION 'Profil penyedia Profesional harus aktif dan disetujui.' USING ERRCODE = '42501';
  END IF;

  SELECT ui.full_legal_name INTO v_legal_name
  FROM public.user_identities ui
  WHERE ui.id = v_actor AND ui.ktp_verification_status::text = 'verified';
  IF v_legal_name IS NULL THEN
    RAISE EXCEPTION 'Identitas KTP harus terverifikasi sebelum rekening diajukan.' USING ERRCODE = '42501';
  END IF;

  IF upper(regexp_replace(trim(p_bank_account_holder_name), '[^[:alnum:]]', '', 'g'))
     <> upper(regexp_replace(trim(v_legal_name), '[^[:alnum:]]', '', 'g')) THEN
    RAISE EXCEPTION 'Nama pemilik rekening harus cocok dengan nama legal KTP terverifikasi.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id = 'professional-payout-verification-documents'
      AND o.name = p_ownership_proof_path
      AND o.owner_id = v_actor::text
  ) THEN
    RAISE EXCEPTION 'Bukti kepemilikan rekening tidak ditemukan pada penyimpanan pribadi.' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.professional_provider_payout_destinations d
    WHERE d.provider_user_id = v_actor AND d.status = 'pending_review'
  ) THEN
    RAISE EXCEPTION 'Pengajuan rekening Anda masih menunggu pemeriksaan Finance.' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.professional_provider_payout_destinations(
    provider_user_id, bank_name, bank_account_number,
    bank_account_holder_name, ownership_proof_path
  ) VALUES (
    v_actor, trim(p_bank_name), trim(p_bank_account_number),
    trim(p_bank_account_holder_name), p_ownership_proof_path
  )
  RETURNING id INTO v_destination_id;

  RETURN v_destination_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_professional_payout_destination()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;

  SELECT jsonb_build_object(
    'id', d.id,
    'bank_name', d.bank_name,
    'account_holder_name', d.bank_account_holder_name,
    'masked_account_number', CASE
      WHEN length(d.bank_account_number) <= 4 THEN d.bank_account_number
      ELSE repeat('•', length(d.bank_account_number) - 4) || right(d.bank_account_number, 4)
    END,
    'status', d.status,
    'rejection_reason', d.rejection_reason,
    'submitted_at', d.submitted_at,
    'reviewed_at', d.reviewed_at
  ) INTO v_result
  FROM public.professional_provider_payout_destinations d
  WHERE d.provider_user_id = v_actor
  ORDER BY d.submitted_at DESC
  LIMIT 1;

  RETURN coalesce(v_result, '{}'::jsonb);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_professional_payout_destinations()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat memeriksa rekening Profesional.' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.submitted_at DESC), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT d.id, d.provider_user_id, p.display_name AS provider_display_name,
      ui.full_legal_name AS verified_legal_name, d.bank_name,
      d.bank_account_number, d.bank_account_holder_name,
      d.ownership_proof_path, d.status, d.rejection_reason,
      d.submitted_at, d.reviewed_at, d.reviewed_by_admin_id
    FROM public.professional_provider_payout_destinations d
    JOIN public.professional_provider_profiles p ON p.user_id = d.provider_user_id
    JOIN public.user_identities ui ON ui.id = d.provider_user_id
    WHERE d.status = 'pending_review'
    ORDER BY d.submitted_at ASC
    LIMIT 100
  ) q;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_professional_payout_destination(
  p_destination_id uuid,
  p_decision text,
  p_review_note text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_destination public.professional_provider_payout_destinations%ROWTYPE;
  v_legal_name text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat menyetujui rekening Profesional.' USING ERRCODE = '42501';
  END IF;
  IF p_decision NOT IN ('verified','rejected') THEN
    RAISE EXCEPTION 'Keputusan pemeriksaan tidak valid.' USING ERRCODE = '22023';
  END IF;
  IF char_length(trim(coalesce(p_review_note,''))) < 5 THEN
    RAISE EXCEPTION 'Catatan pemeriksaan wajib diisi.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_destination
  FROM public.professional_provider_payout_destinations
  WHERE id = p_destination_id
  FOR UPDATE;
  IF NOT FOUND OR v_destination.status <> 'pending_review' THEN
    RAISE EXCEPTION 'Pengajuan rekening tidak ditemukan atau sudah diperiksa.' USING ERRCODE = '55000';
  END IF;
  IF v_destination.provider_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Pemeriksa tidak boleh menyetujui rekening miliknya sendiri.' USING ERRCODE = '42501';
  END IF;

  IF p_decision = 'verified' THEN
    SELECT ui.full_legal_name INTO v_legal_name
    FROM public.user_identities ui
    WHERE ui.id = v_destination.provider_user_id
      AND ui.ktp_verification_status::text = 'verified';

    IF v_legal_name IS NULL
       OR upper(regexp_replace(trim(v_destination.bank_account_holder_name), '[^[:alnum:]]', '', 'g'))
          <> upper(regexp_replace(trim(v_legal_name), '[^[:alnum:]]', '', 'g')) THEN
      RAISE EXCEPTION 'Rekening tidak dapat disetujui: nama pemilik tidak cocok dengan KTP terverifikasi.' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM storage.objects o
      WHERE o.bucket_id = 'professional-payout-verification-documents'
        AND o.name = v_destination.ownership_proof_path
        AND o.owner_id = v_destination.provider_user_id::text
    ) THEN
      RAISE EXCEPTION 'Bukti kepemilikan rekening tidak tersedia.' USING ERRCODE = '23514';
    END IF;

    UPDATE public.professional_provider_payout_destinations
       SET status = 'superseded', updated_at = now()
     WHERE provider_user_id = v_destination.provider_user_id
       AND status = 'verified';

    UPDATE public.professional_provider_payout_destinations
       SET status = 'verified', reviewed_by_admin_id = auth.uid(),
           reviewed_at = now(), rejection_reason = NULL, updated_at = now()
     WHERE id = p_destination_id;
  ELSE
    UPDATE public.professional_provider_payout_destinations
       SET status = 'rejected', reviewed_by_admin_id = auth.uid(),
           reviewed_at = now(), rejection_reason = trim(p_review_note), updated_at = now()
     WHERE id = p_destination_id;
  END IF;

  INSERT INTO public.admin_audit_logs(
    admin_user_id, action_type, target_table, target_id, old_data, new_data
  ) VALUES (
    auth.uid(), 'professional_payout_destination_review',
    'professional_provider_payout_destinations', p_destination_id::text,
    jsonb_build_object('provider_user_id',v_destination.provider_user_id,'status',v_destination.status),
    jsonb_build_object('status',p_decision,'review_note',trim(p_review_note))
  );

  RETURN TRUE;
END;
$function$;

-- New payout requests snapshot only the Finance-verified destination.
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
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_existing public.professional_provider_payout_requests%ROWTYPE;
  v_destination public.professional_provider_payout_destinations%ROWTYPE;
  v_payout_id uuid;
  v_payout_number text;
  v_remaining bigint;
  v_earning record;
  v_available bigint;
  v_take bigint;
  v_legal_name text;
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

  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));

  SELECT * INTO v_existing
  FROM public.professional_provider_payout_requests
  WHERE idempotency_key = p_idempotency_key
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.provider_user_id <> v_actor
       OR v_existing.amount <> p_amount
       OR v_existing.bank_name <> trim(coalesce(p_bank_name,''))
       OR v_existing.bank_account_number <> trim(coalesce(p_bank_account_number,''))
       OR v_existing.bank_account_holder_name <> trim(coalesce(p_bank_account_holder_name,'')) THEN
      RAISE EXCEPTION 'Kunci idempotensi sudah digunakan untuk permintaan pencairan yang berbeda.' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  SELECT * INTO v_destination
  FROM public.professional_provider_payout_destinations d
  WHERE d.provider_user_id = v_actor AND d.status = 'verified'
  ORDER BY d.reviewed_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rekening pencairan harus diverifikasi Finance sebelum mengajukan pencairan.' USING ERRCODE = '42501';
  END IF;

  IF trim(coalesce(p_bank_name,'')) <> v_destination.bank_name
     OR trim(coalesce(p_bank_account_number,'')) <> v_destination.bank_account_number
     OR trim(coalesce(p_bank_account_holder_name,'')) <> v_destination.bank_account_holder_name THEN
    RAISE EXCEPTION 'Data rekening harus sama dengan rekening terverifikasi Finance.' USING ERRCODE = '22023';
  END IF;

  SELECT ui.full_legal_name INTO v_legal_name
  FROM public.user_identities ui
  WHERE ui.id = v_actor AND ui.ktp_verification_status::text = 'verified';
  IF v_legal_name IS NULL
     OR upper(regexp_replace(trim(v_destination.bank_account_holder_name), '[^[:alnum:]]', '', 'g'))
        <> upper(regexp_replace(trim(v_legal_name), '[^[:alnum:]]', '', 'g')) THEN
    RAISE EXCEPTION 'Identitas rekening tidak lagi cocok dengan KTP terverifikasi.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id = p.user_id
    WHERE p.user_id = v_actor
      AND p.review_status = 'approved'
      AND p.is_profile_complete IS TRUE
      AND u.account_status::text = 'active'
      AND u.is_verified_18 IS TRUE
  ) THEN
    RAISE EXCEPTION 'Hanya penyedia Profesional aktif yang sudah disetujui dan terverifikasi dapat mengajukan pencairan.' USING ERRCODE = '42501';
  END IF;

  PERFORM 1
  FROM public.professional_provider_earnings e
  WHERE e.provider_user_id = v_actor
    AND e.status IN ('available_for_payout','partially_paid_out')
    AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount
  ORDER BY e.available_at ASC NULLS LAST, e.created_at ASC
  FOR UPDATE;

  SELECT coalesce(sum(e.net_earning - e.allocated_payout_amount - e.paid_out_amount),0)::bigint
    INTO v_available
  FROM public.professional_provider_earnings e
  WHERE e.provider_user_id = v_actor
    AND e.status IN ('available_for_payout','partially_paid_out')
    AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount;

  IF p_amount > v_available THEN
    RAISE EXCEPTION 'Saldo Profesional tidak mencukupi. Tersedia: Rp%.', v_available USING ERRCODE = '22023';
  END IF;

  v_payout_number := 'YK' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,18));
  INSERT INTO public.professional_provider_payout_requests(
    payout_number, provider_user_id, amount, bank_name, bank_account_number,
    bank_account_holder_name, idempotency_key, payout_destination_id
  ) VALUES (
    v_payout_number, v_actor, p_amount, v_destination.bank_name,
    v_destination.bank_account_number, v_destination.bank_account_holder_name,
    p_idempotency_key, v_destination.id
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
       OR v_existing.bank_name <> v_destination.bank_name
       OR v_existing.bank_account_number <> v_destination.bank_account_number
       OR v_existing.bank_account_holder_name <> v_destination.bank_account_holder_name
       OR v_existing.payout_destination_id IS DISTINCT FROM v_destination.id THEN
      RAISE EXCEPTION 'Konflik kunci idempotensi pada permintaan pencairan Profesional.' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  v_remaining := p_amount;
  FOR v_earning IN
    SELECT e.id, e.net_earning, e.allocated_payout_amount, e.paid_out_amount
    FROM public.professional_provider_earnings e
    WHERE e.provider_user_id = v_actor
      AND e.status IN ('available_for_payout','partially_paid_out')
      AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount
    ORDER BY e.available_at ASC NULLS LAST, e.created_at ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_take := least(v_remaining, v_earning.net_earning - v_earning.allocated_payout_amount - v_earning.paid_out_amount);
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

REVOKE ALL ON FUNCTION public.submit_professional_payout_destination(text,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_professional_payout_destination() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_professional_payout_destinations() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_review_professional_payout_destination(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_professional_payout_destination(text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_professional_payout_destination() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_professional_payout_destinations() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_professional_payout_destination(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) TO authenticated;
