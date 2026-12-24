-- Make Professional completion submission and Customer confirmation safe to retry.
-- This migration changes only the two Professional completion RPCs; Activity completion is untouched.

CREATE OR REPLACE FUNCTION public.request_professional_booking_completion(
  p_booking_id uuid,
  p_provider_note text DEFAULT NULL::text,
  p_evidence_urls text[] DEFAULT ARRAY[]::text[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_booking public.bookings%ROWTYPE;
  v_existing public.professional_completion_requests%ROWTYPE;
  v_request_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = v_actor
      AND u.account_status = 'active'::public.account_status_type
  ) THEN
    RAISE EXCEPTION 'Akun penyedia tidak aktif.' USING ERRCODE = '42501';
  END IF;

  IF coalesce(cardinality(p_evidence_urls),0) > 10
     OR EXISTS (
       SELECT 1 FROM unnest(coalesce(p_evidence_urls,ARRAY[]::text[])) AS x(url)
       WHERE length(x.url) > 2048 OR x.url !~ '^https://'
     ) THEN
    RAISE EXCEPTION 'Bukti penyelesaian tidak valid.' USING ERRCODE = '22023';
  END IF;

  -- Serialize retries for the same booking before checking/creating its request.
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_booking.booking_kind <> 'professional_service'
     OR v_booking.professional_provider_user_id_snapshot IS DISTINCT FROM v_actor
     OR v_booking.status <> 'in_progress'::public.booking_status_type
     OR EXISTS (
       SELECT 1 FROM public.professional_talent_services s
       WHERE s.id = v_booking.professional_talent_service_id
         AND s.pricing_unit = 'per_project'
     ) THEN
    RAISE EXCEPTION 'Booking Profesional tidak ditemukan, bukan milik penyedia ini, atau belum dalam pengerjaan.'
      USING ERRCODE = '42501';
  END IF;

  -- An active request is the idempotent result of a previous successful submit.
  -- Return its original ID without duplicating evidence, status history, or deadline.
  SELECT * INTO v_existing
  FROM public.professional_completion_requests
  WHERE booking_id = p_booking_id
    AND status NOT IN ('admin_rejected','withdrawn')
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.provider_user_id IS DISTINCT FROM v_actor
       OR v_existing.customer_user_id IS DISTINCT FROM v_booking.customer_id THEN
      RAISE EXCEPTION 'Data permintaan penyelesaian tidak cocok dengan booking.'
        USING ERRCODE = '42501';
    END IF;
    RETURN v_existing.id;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.payments p
    WHERE p.booking_id = p_booking_id
      AND p.payment_status = 'settled_held'::public.payment_status_type
  ) THEN
    RAISE EXCEPTION 'Dana booking belum berada dalam escrow.' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.professional_completion_requests(
    booking_id, provider_user_id, customer_user_id, provider_note, evidence_urls
  ) VALUES (
    p_booking_id, v_actor, v_booking.customer_id, nullif(trim(p_provider_note),''),
    coalesce(p_evidence_urls,ARRAY[]::text[])
  ) RETURNING id INTO v_request_id;

  INSERT INTO public.booking_status_history(
    booking_id, previous_status, new_status, changed_by_user_id, notes, actor_type
  ) VALUES (
    p_booking_id, v_booking.status::text, v_booking.status::text, v_actor,
    'Penyedia Profesional mengajukan penyelesaian; menunggu konfirmasi Customer. Dana tetap ditahan.',
    'user'
  );

  RETURN v_request_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.confirm_professional_booking_completion(p_request_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_request public.professional_completion_requests%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_request
  FROM public.professional_completion_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND OR v_request.customer_user_id <> v_actor THEN
    RAISE EXCEPTION 'Permintaan penyelesaian tidak ditemukan.' USING ERRCODE = '42501';
  END IF;

  -- Return the original successful outcome on a network/client retry.
  -- Finance approval is still pending; this function never releases funds.
  IF v_request.status IN ('customer_confirmed_pending_finance','admin_approved_pending_finance') THEN
    RETURN TRUE;
  END IF;

  -- A timeout already routed to Admin remains a hold; it is not auto-confirmed.
  IF v_request.status = 'admin_review_required'
     AND v_request.customer_response_deadline <= now() THEN
    RETURN FALSE;
  END IF;

  IF v_request.status <> 'awaiting_customer' THEN
    RAISE EXCEPTION 'Permintaan ini tidak lagi menunggu konfirmasi Customer.'
      USING ERRCODE = '55000';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = v_actor
      AND u.account_status = 'active'::public.account_status_type
  ) THEN
    RAISE EXCEPTION 'Akun Customer tidak aktif.' USING ERRCODE = '42501';
  END IF;

  IF now() > v_request.customer_response_deadline THEN
    UPDATE public.professional_completion_requests
       SET status = 'admin_review_required'
     WHERE id = p_request_id;
    RETURN FALSE;
  END IF;

  UPDATE public.professional_completion_requests
     SET status = 'customer_confirmed_pending_finance',
         customer_confirmed_at = now()
   WHERE id = p_request_id;

  INSERT INTO public.booking_status_history(
    booking_id, previous_status, new_status, changed_by_user_id, notes, actor_type
  ) VALUES (
    v_request.booking_id, 'in_progress', 'in_progress', v_actor,
    'Customer mengonfirmasi penyelesaian Profesional; menunggu pemeriksaan Finance. Dana tetap ditahan.',
    'user'
  );

  RETURN TRUE;
END;
$function$;

-- Keep these privileged RPCs authenticated-only.
REVOKE ALL ON FUNCTION public.request_professional_booking_completion(uuid,text,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_professional_booking_completion(uuid,text,text[]) TO authenticated;
REVOKE ALL ON FUNCTION public.confirm_professional_booking_completion(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_professional_booking_completion(uuid) TO authenticated;

COMMENT ON FUNCTION public.request_professional_booking_completion(uuid,text,text[])
IS 'Idempotent Professional completion submission: returns the existing active request ID for retries; never settles funds.';
COMMENT ON FUNCTION public.confirm_professional_booking_completion(uuid)
IS 'Idempotent Customer confirmation for Professional completion; timeout remains in Admin review and funds remain held.';
