-- Finance review is a decision gate only. It never settles or releases escrow.
CREATE OR REPLACE FUNCTION public.admin_review_professional_completion(
  p_request_id uuid,
  p_decision text,
  p_admin_note text DEFAULT NULL::text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_request public.professional_completion_requests%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_target_status text;
BEGIN
  IF v_actor IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses Finance Admin diperlukan.' USING ERRCODE = '42501';
  END IF;

  IF p_decision IS NULL OR p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Keputusan Finance tidak valid.' USING ERRCODE = '22023';
  END IF;

  IF length(coalesce(p_admin_note, '')) > 2000
     OR (p_decision = 'reject' AND nullif(trim(p_admin_note), '') IS NULL) THEN
    RAISE EXCEPTION 'Catatan wajib untuk penolakan dan maksimal 2.000 karakter.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_request
  FROM public.professional_completion_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permintaan penyelesaian Profesional tidak ditemukan.' USING ERRCODE = 'P0002';
  END IF;

  v_target_status := CASE p_decision
    WHEN 'approve' THEN 'admin_approved_pending_finance'
    ELSE 'admin_rejected'
  END;

  -- Safe retry: return an already-recorded identical decision without a
  -- duplicate audit row. A conflicting decision requires separate escalation.
  IF v_request.status = v_target_status THEN
    RETURN TRUE;
  END IF;
  IF v_request.status IN ('admin_approved_pending_finance', 'admin_rejected', 'withdrawn') THEN
    RAISE EXCEPTION 'Keputusan Finance sebelumnya sudah tercatat.' USING ERRCODE = '55000';
  END IF;

  IF v_request.status = 'awaiting_customer'
     AND v_request.customer_response_deadline > now() THEN
    RAISE EXCEPTION 'Masa konfirmasi Customer 24 jam belum berakhir.' USING ERRCODE = '55000';
  ELSIF v_request.status NOT IN (
    'awaiting_customer',
    'customer_confirmed_pending_finance',
    'admin_review_required'
  ) THEN
    RAISE EXCEPTION 'Permintaan belum berada dalam antrean pemeriksaan Finance.' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = v_request.booking_id
  FOR KEY SHARE;

  IF NOT FOUND
     OR v_booking.booking_kind <> 'professional_service'
     OR v_booking.professional_provider_user_id_snapshot IS DISTINCT FROM v_request.provider_user_id
     OR v_booking.customer_id IS DISTINCT FROM v_request.customer_user_id THEN
    RAISE EXCEPTION 'Snapshot booking Profesional tidak cocok dengan permintaan penyelesaian.' USING ERRCODE = '23514';
  END IF;

  UPDATE public.professional_completion_requests
     SET status = v_target_status,
         admin_reviewed_by = v_actor,
         admin_reviewed_at = now(),
         admin_note = nullif(trim(p_admin_note), '')
   WHERE id = p_request_id;

  INSERT INTO public.admin_audit_logs(
    admin_user_id, action_type, target_table, target_id, old_data, new_data
  ) VALUES (
    v_actor,
    'professional_completion_' || p_decision,
    'professional_completion_requests',
    p_request_id::text,
    jsonb_build_object(
      'status', v_request.status,
      'customer_response_deadline', v_request.customer_response_deadline
    ),
    jsonb_build_object(
      'status', v_target_status,
      'admin_note', nullif(trim(p_admin_note), '')
    )
  );

  -- Deliberately do not update bookings/payments, create earnings/payouts,
  -- or invoke escrow release. Settlement is a separate gated workflow.
  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_review_professional_completion(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_professional_completion(uuid,text,text) TO authenticated;

COMMENT ON FUNCTION public.admin_review_professional_completion(uuid,text,text)
IS 'Finance-only decision gate for Professional completion. Audits approve/reject decisions but never completes bookings or releases escrow.';
