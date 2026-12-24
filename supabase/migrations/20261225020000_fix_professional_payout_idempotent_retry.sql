-- Return an existing Professional payout request before rechecking mutable eligibility.
-- Exact payload matching and caller ownership remain mandatory; new requests still
-- require an active, approved, identity-verified provider.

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

  -- Serialize identical retries before reading the request row.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));

  IF char_length(trim(coalesce(p_bank_name,''))) NOT BETWEEN 2 AND 100
     OR char_length(trim(coalesce(p_bank_account_number,''))) NOT BETWEEN 5 AND 40
     OR char_length(trim(coalesce(p_bank_account_holder_name,''))) NOT BETWEEN 2 AND 150 THEN
    RAISE EXCEPTION 'Data rekening bank tidak valid.' USING ERRCODE = '22023';
  END IF;

  -- A committed request is an immutable idempotent result. Verify ownership and
  -- every submitted field, then return it even if provider eligibility later changes.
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

  -- Eligibility applies only to a new payout request, not a safe replay.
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

  -- Lock all eligible rows before calculating and reserving the balance.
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

REVOKE ALL ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) TO authenticated;
