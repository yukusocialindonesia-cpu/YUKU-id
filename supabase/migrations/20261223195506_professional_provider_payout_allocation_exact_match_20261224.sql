-- Fail closed if a Professional payout's reserved allocations do not exactly match its requested amount.
-- This prevents Admin from marking a partially allocated request paid or rejected.
BEGIN;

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
    to_jsonb(v_payout),
    (SELECT to_jsonb(pr) FROM public.professional_provider_payout_requests pr WHERE pr.id = p_payout_id)
  );
  RETURN TRUE;
END;
$function$;

COMMIT;