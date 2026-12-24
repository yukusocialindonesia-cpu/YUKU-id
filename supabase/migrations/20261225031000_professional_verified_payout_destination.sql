-- Verified private bank destination for Professional provider payouts.
-- Finance must inspect ownership evidence; the account holder name must match verified KTP.
-- This does not activate Professional checkout or payout UI.

CREATE TABLE public.professional_provider_payout_destinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_user_id uuid NOT NULL REFERENCES public.professional_provider_profiles(user_id) ON DELETE RESTRICT,
  bank_name varchar(100) NOT NULL,
  bank_account_number varchar(40) NOT NULL,
  bank_account_holder_name varchar(150) NOT NULL,
  evidence_storage_path text NOT NULL,
  status text NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review','verified','rejected','superseded')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by_admin_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  review_reason text,
  CONSTRAINT professional_provider_payout_destination_account_digits
    CHECK (bank_account_number ~ '^[0-9]{5,40}$'),
  CONSTRAINT professional_provider_payout_destination_evidence_path
    CHECK (evidence_storage_path LIKE provider_user_id::text || '/%'),
  CONSTRAINT professional_provider_payout_destination_review_state
    CHECK ((status = 'pending_review' AND reviewed_by_admin_id IS NULL AND reviewed_at IS NULL)
        OR (status <> 'pending_review' AND status <> 'verified')
        OR (status = 'verified' AND reviewed_by_admin_id IS NOT NULL AND reviewed_at IS NOT NULL))
);

CREATE UNIQUE INDEX professional_provider_payout_destination_one_current
  ON public.professional_provider_payout_destinations(provider_user_id)
  WHERE status IN ('pending_review','verified');
CREATE INDEX professional_provider_payout_destination_review_queue
  ON public.professional_provider_payout_destinations(status, submitted_at);

ALTER TABLE public.professional_provider_payout_requests
  ADD COLUMN payout_destination_id uuid
  REFERENCES public.professional_provider_payout_destinations(id) ON DELETE RESTRICT;

ALTER TABLE public.professional_provider_payout_destinations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_provider_payout_destinations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.professional_provider_payout_destinations TO service_role;

INSERT INTO storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'professional-payout-evidence',
  'professional-payout-evidence',
  false,
  5242880,
  ARRAY['application/pdf','image/jpeg','image/png','image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 5242880,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS professional_payout_evidence_owner_insert ON storage.objects;
CREATE POLICY professional_payout_evidence_owner_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'professional-payout-evidence'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

DROP POLICY IF EXISTS professional_payout_evidence_owner_or_finance_select ON storage.objects;
CREATE POLICY professional_payout_evidence_owner_or_finance_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'professional-payout-evidence'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR public.has_admin_permission('finance')
    )
  );

CREATE OR REPLACE FUNCTION public.submit_professional_provider_payout_destination(
  p_bank_name text,
  p_bank_account_number text,
  p_bank_account_holder_name text,
  p_evidence_storage_path text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_legal_name text;
  v_destination_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;

  IF char_length(trim(coalesce(p_bank_name,''))) NOT BETWEEN 2 AND 100
     OR trim(coalesce(p_bank_account_number,'')) !~ '^[0-9]{5,40}$'
     OR char_length(trim(coalesce(p_bank_account_holder_name,''))) NOT BETWEEN 2 AND 150
     OR p_evidence_storage_path IS NULL
     OR split_part(p_evidence_storage_path,'/',1) <> v_actor::text
     OR p_evidence_storage_path !~ ('^' || v_actor::text || '/[A-Za-z0-9._-]+\.(pdf|jpg|jpeg|png|webp)$') THEN
    RAISE EXCEPTION 'Data rekening atau lokasi bukti kepemilikan tidak valid.' USING ERRCODE = '22023';
  END IF;

  SELECT ui.full_legal_name INTO v_legal_name
  FROM public.users u
  JOIN public.professional_provider_profiles pp ON pp.user_id = u.id
  JOIN public.user_identities ui ON ui.id = u.id
  WHERE u.id = v_actor
    AND u.account_status::text = 'active'
    AND u.is_verified_18 IS TRUE
    AND ui.ktp_verification_status::text = 'verified'
    AND pp.review_status = 'approved'
    AND pp.is_profile_complete IS TRUE
  FOR UPDATE OF pp;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil Profesional harus aktif, disetujui, dan KTP harus terverifikasi.' USING ERRCODE = '42501';
  END IF;

  IF regexp_replace(lower(trim(v_legal_name)), '[^[:alnum:]]', '', 'g')
     <> regexp_replace(lower(trim(p_bank_account_holder_name)), '[^[:alnum:]]', '', 'g') THEN
    RAISE EXCEPTION 'Nama pemilik rekening harus sama dengan nama legal pada KTP terverifikasi.' USING ERRCODE = '23514';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id = 'professional-payout-evidence'
      AND o.name = p_evidence_storage_path
  ) THEN
    RAISE EXCEPTION 'Bukti kepemilikan rekening belum diunggah.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.professional_provider_payout_destinations
     SET status = 'superseded'
   WHERE provider_user_id = v_actor
     AND status IN ('pending_review','verified');

  INSERT INTO public.professional_provider_payout_destinations(
    provider_user_id, bank_name, bank_account_number,
    bank_account_holder_name, evidence_storage_path
  ) VALUES (
    v_actor, trim(p_bank_name), trim(p_bank_account_number),
    trim(p_bank_account_holder_name), p_evidence_storage_path
  )
  RETURNING id INTO v_destination_id;

  RETURN v_destination_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_professional_provider_payout_destination()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;

  SELECT jsonb_build_object(
    'id', d.id,
    'bank_name', d.bank_name,
    'bank_account_number', d.bank_account_number,
    'bank_account_holder_name', d.bank_account_holder_name,
    'evidence_storage_path', d.evidence_storage_path,
    'status', d.status,
    'submitted_at', d.submitted_at,
    'reviewed_at', d.reviewed_at,
    'review_reason', d.review_reason
  ) INTO v_result
  FROM public.professional_provider_payout_destinations d
  WHERE d.provider_user_id = auth.uid()
  ORDER BY d.submitted_at DESC
  LIMIT 1;

  RETURN coalesce(v_result, '{}'::jsonb);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_professional_provider_payout_destinations()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat memeriksa rekening Profesional.' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.submitted_at, q.id), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT d.id, d.provider_user_id, d.bank_name, d.bank_account_number,
           d.bank_account_holder_name, d.evidence_storage_path, d.status,
           d.submitted_at, d.reviewed_by_admin_id, d.reviewed_at, d.review_reason,
           ui.full_legal_name AS verified_ktp_legal_name,
           pp.display_name AS provider_display_name
    FROM public.professional_provider_payout_destinations d
    JOIN public.user_identities ui ON ui.id = d.provider_user_id
    JOIN public.professional_provider_profiles pp ON pp.user_id = d.provider_user_id
    WHERE d.status = 'pending_review'
    ORDER BY d.submitted_at, d.id
    LIMIT 100
  ) q;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_professional_provider_payout_destination(
  p_destination_id uuid,
  p_decision text,
  p_reason text DEFAULT NULL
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
    RAISE EXCEPTION 'Keputusan hanya boleh verified atau rejected.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_destination
  FROM public.professional_provider_payout_destinations
  WHERE id = p_destination_id
  FOR UPDATE;
  IF NOT FOUND OR v_destination.status <> 'pending_review' THEN
    RAISE EXCEPTION 'Pengajuan rekening tidak ditemukan atau sudah diproses.' USING ERRCODE = '55000';
  END IF;
  IF v_destination.provider_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Admin tidak boleh menyetujui rekening milik akunnya sendiri.' USING ERRCODE = '42501';
  END IF;

  SELECT ui.full_legal_name INTO v_legal_name
  FROM public.user_identities ui
  JOIN public.users u ON u.id = ui.id
  WHERE ui.id = v_destination.provider_user_id
    AND ui.ktp_verification_status::text = 'verified'
    AND u.account_status::text = 'active'
    AND u.is_verified_18 IS TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'KTP atau status akun tidak lagi memenuhi syarat.' USING ERRCODE = '42501';
  END IF;

  IF p_decision = 'verified' THEN
    IF regexp_replace(lower(trim(v_legal_name)), '[^[:alnum:]]', '', 'g')
       <> regexp_replace(lower(trim(v_destination.bank_account_holder_name)), '[^[:alnum:]]', '', 'g') THEN
      RAISE EXCEPTION 'Nama rekening tidak cocok dengan nama legal KTP.' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM storage.objects o
      WHERE o.bucket_id = 'professional-payout-evidence'
        AND o.name = v_destination.evidence_storage_path
    ) THEN
      RAISE EXCEPTION 'Bukti kepemilikan rekening tidak tersedia.' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF char_length(trim(coalesce(p_reason,''))) < 5 THEN
      RAISE EXCEPTION 'Alasan penolakan minimal 5 karakter.' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.professional_provider_payout_destinations
     SET status = p_decision,
         reviewed_by_admin_id = auth.uid(),
         reviewed_at = now(),
         review_reason = CASE WHEN p_decision = 'rejected' THEN trim(p_reason) ELSE NULL END
   WHERE id = p_destination_id;

  INSERT INTO public.admin_audit_logs(
    admin_user_id, action_type, target_table, target_id, old_data, new_data
  ) VALUES (
    auth.uid(), 'admin_review_professional_provider_payout_destination',
    'professional_provider_payout_destinations', p_destination_id::text,
    jsonb_build_object('status', v_destination.status),
    jsonb_build_object('status', p_decision, 'provider_user_id', v_destination.provider_user_id)
  );

  RETURN TRUE;
END;
$function$;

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
       OR (p_bank_name IS NOT NULL AND v_existing.bank_name <> trim(p_bank_name))
       OR (p_bank_account_number IS NOT NULL AND v_existing.bank_account_number <> trim(p_bank_account_number))
       OR (p_bank_account_holder_name IS NOT NULL AND v_existing.bank_account_holder_name <> trim(p_bank_account_holder_name)) THEN
      RAISE EXCEPTION 'Kunci idempotensi sudah digunakan untuk permintaan pencairan yang berbeda.' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.id;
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

  SELECT * INTO v_destination
  FROM public.professional_provider_payout_destinations d
  WHERE d.provider_user_id = v_actor
    AND d.status = 'verified'
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rekening pencairan belum disetujui Finance.' USING ERRCODE = '42501';
  END IF;

  IF (p_bank_name IS NOT NULL AND trim(p_bank_name) <> v_destination.bank_name)
     OR (p_bank_account_number IS NOT NULL AND trim(p_bank_account_number) <> v_destination.bank_account_number)
     OR (p_bank_account_holder_name IS NOT NULL AND trim(p_bank_account_holder_name) <> v_destination.bank_account_holder_name) THEN
    RAISE EXCEPTION 'Data rekening harus menggunakan rekening yang telah disetujui Finance.' USING ERRCODE = '23514';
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
    v_payout_number, v_actor, p_amount, v_destination.bank_name, v_destination.bank_account_number,
    v_destination.bank_account_holder_name, p_idempotency_key, v_destination.id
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
       OR v_existing.bank_account_holder_name <> v_destination.bank_account_holder_name THEN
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

REVOKE ALL ON FUNCTION public.submit_professional_provider_payout_destination(text,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_professional_provider_payout_destination() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_professional_provider_payout_destinations() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_review_professional_provider_payout_destination(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_professional_provider_payout_destination(text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_professional_provider_payout_destination() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_professional_provider_payout_destinations() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_professional_provider_payout_destination(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) TO authenticated;

COMMENT ON TABLE public.professional_provider_payout_destinations IS
  'Private Professional provider bank destination submissions; Finance verifies ownership evidence and KTP-name match before payout eligibility.';
