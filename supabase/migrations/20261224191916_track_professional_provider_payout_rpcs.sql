-- Bring the Production Professional payout RPCs under migration source control.
-- Preserve the existing isolated Professional ledger; do not activate checkout or payout.
-- Audit logs deliberately omit bank destination details.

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

  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));

  IF char_length(trim(coalesce(p_bank_name,''))) NOT BETWEEN 2 AND 100
     OR char_length(trim(coalesce(p_bank_account_number,''))) NOT BETWEEN 5 AND 40
     OR char_length(trim(coalesce(p_bank_account_holder_name,''))) NOT BETWEEN 2 AND 150 THEN
    RAISE EXCEPTION 'Data rekening bank tidak valid.' USING ERRCODE = '22023';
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

CREATE OR REPLACE FUNCTION public.admin_list_professional_provider_payouts()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat melihat pencairan Profesional.' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC, q.id), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT
      r.id, r.payout_number, r.provider_user_id, r.amount,
      r.bank_name, r.bank_account_number, r.bank_account_holder_name,
      r.payout_status, r.rejection_reason, r.payout_provider_ref,
      r.processed_at, r.paid_at, r.created_at,
      p.display_name AS provider_display_name,
      p.city AS provider_city
    FROM public.professional_provider_payout_requests r
    JOIN public.professional_provider_profiles p ON p.user_id = r.provider_user_id
    ORDER BY r.created_at DESC, r.id
    LIMIT 100
  ) q;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_process_professional_provider_payout(
  p_payout_id uuid,
  p_new_status text,
  p_rejection_reason text DEFAULT NULL,
  p_provider_reference text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_payout public.professional_provider_payout_requests%ROWTYPE;
  v_allocation record;
  v_reserved_total bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat memproses pencairan Profesional.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_payout
  FROM public.professional_provider_payout_requests
  WHERE id = p_payout_id
  FOR UPDATE;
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

    IF p_new_status = 'rejected'
       AND char_length(trim(coalesce(p_rejection_reason,''))) < 5 THEN
      RAISE EXCEPTION 'Alasan penolakan wajib diisi.' USING ERRCODE = '22023';
    END IF;
    IF p_new_status = 'paid'
       AND char_length(trim(coalesce(p_provider_reference,''))) < 3 THEN
      RAISE EXCEPTION 'Referensi transfer wajib diisi.' USING ERRCODE = '22023';
    END IF;

    SELECT coalesce(sum(a.allocated_amount), 0)::bigint
      INTO v_reserved_total
    FROM public.professional_provider_payout_allocations a
    WHERE a.payout_request_id = p_payout_id
      AND a.status = 'reserved';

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
                 WHEN net_earning = paid_out_amount + v_allocation.allocated_amount THEN 'paid_out'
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

  INSERT INTO public.admin_audit_logs(
    admin_user_id, action_type, target_table, target_id, old_data, new_data
  ) VALUES (
    auth.uid(), 'admin_process_professional_provider_payout',
    'professional_provider_payout_requests', p_payout_id::text,
    to_jsonb(v_payout) - ARRAY['bank_name','bank_account_number','bank_account_holder_name'],
    (SELECT to_jsonb(pr) - ARRAY['bank_name','bank_account_number','bank_account_holder_name']
       FROM public.professional_provider_payout_requests pr WHERE pr.id = p_payout_id)
  );
  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_professional_provider_payouts() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_process_professional_provider_payout(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_professional_provider_payouts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_process_professional_provider_payout(uuid,text,text,text) TO authenticated;
