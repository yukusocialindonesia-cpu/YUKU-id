-- Scope the remaining Professional quote/deliverable mutations by actor
-- before selecting and locking rows, preventing ID existence probing.
CREATE OR REPLACE FUNCTION public.submit_professional_quote_offer(
  p_quote_request_id uuid,
  p_offer_amount bigint,
  p_offer_message text,
  p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET row_security TO 'off'
AS $function$
DECLARE
  v_quote public.professional_service_quote_requests%rowtype;
  v_listing_provider uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;
  IF p_offer_amount IS NULL OR p_offer_amount <= 0
     OR char_length(trim(coalesce(p_offer_message,''))) NOT BETWEEN 10 AND 2000 THEN
    RAISE EXCEPTION 'Harga dan rincian penawaran wajib diisi dengan benar.' USING ERRCODE = '22023';
  END IF;
  IF p_expires_at IS NOT NULL AND p_expires_at <= now() THEN
    RAISE EXCEPTION 'Masa berlaku penawaran harus di masa depan.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_quote
  FROM public.professional_service_quote_requests
  WHERE id = p_quote_request_id AND provider_id = auth.uid()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permintaan penawaran tidak ditemukan atau bukan ditujukan kepada akun ini.' USING ERRCODE = '42501';
  END IF;
  IF v_quote.status <> 'requested' THEN
    RAISE EXCEPTION 'Permintaan ini tidak lagi menunggu penawaran.' USING ERRCODE = '55000';
  END IF;

  SELECT s.provider_id INTO v_listing_provider
  FROM public.professional_talent_services s
  WHERE s.id = v_quote.service_id
    AND s.provider_id = v_quote.provider_id
    AND s.approval_status = 'approved'
    AND s.is_active IS TRUE
    AND s.pricing_unit = 'per_project'
  FOR SHARE;
  IF v_listing_provider IS NULL THEN
    RAISE EXCEPTION 'Layanan proyek sudah tidak aktif atau tidak memenuhi syarat.' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id = p.user_id
    WHERE p.user_id = v_quote.provider_id
      AND p.review_status = 'approved'
      AND p.is_profile_complete IS TRUE
      AND u.account_status::text = 'active'
  ) THEN
    RAISE EXCEPTION 'Akun penyedia belum memenuhi syarat untuk mengirim penawaran.' USING ERRCODE = '55000';
  END IF;

  UPDATE public.professional_service_quote_requests
  SET status = 'offered', offer_amount = p_offer_amount,
      offer_message = trim(p_offer_message), offer_expires_at = p_expires_at,
      offered_at = now(), updated_at = now()
  WHERE id = p_quote_request_id;
  INSERT INTO public.professional_service_quote_events(quote_request_id, actor_id, event_type, event_data)
  VALUES (p_quote_request_id, auth.uid(), 'offered',
    jsonb_build_object('amount', p_offer_amount, 'message', trim(p_offer_message), 'expires_at', p_expires_at));
  RETURN jsonb_build_object('success', true, 'quote_request_id', p_quote_request_id, 'status', 'offered');
END;
$function$;

CREATE OR REPLACE FUNCTION public.customer_decide_professional_project_deliverable(
  p_deliverable_id uuid,
  p_decision text,
  p_feedback text DEFAULT NULL::text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_deliverable public.professional_project_deliverables%ROWTYPE;
  v_new_status text;
  v_event text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('request_revision','accept')
     OR (p_decision = 'request_revision' AND char_length(trim(coalesce(p_feedback,''))) NOT BETWEEN 5 AND 2000)
     OR char_length(trim(coalesce(p_feedback,''))) > 2000 THEN
    RAISE EXCEPTION 'Keputusan atau catatan revisi tidak valid.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_deliverable
  FROM public.professional_project_deliverables
  WHERE id = p_deliverable_id AND customer_user_id = v_actor
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hasil proyek tidak ditemukan atau bukan milik akun ini.' USING ERRCODE = '42501';
  END IF;
  IF v_deliverable.status <> 'submitted' THEN
    RAISE EXCEPTION 'Hasil proyek ini tidak sedang menunggu keputusan Customer.' USING ERRCODE = '55000';
  END IF;

  IF p_decision = 'accept' THEN
    v_new_status := 'customer_accepted_pending_finance';
    v_event := 'accepted';
  ELSE
    v_new_status := 'revision_requested';
    v_event := 'revision_requested';
  END IF;

  UPDATE public.professional_project_deliverables
  SET status = v_new_status, customer_decision_at = now(),
      customer_feedback = nullif(trim(coalesce(p_feedback,'')),''), updated_at = now()
  WHERE id = p_deliverable_id;

  INSERT INTO public.professional_project_deliverable_events(
    deliverable_id, booking_id, actor_user_id, event_type, version, note, evidence_urls
  ) VALUES (
    p_deliverable_id, v_deliverable.booking_id, v_actor, v_event,
    v_deliverable.version, nullif(trim(coalesce(p_feedback,'')),''), v_deliverable.evidence_urls
  );

  IF p_decision = 'accept' THEN
    IF EXISTS (
      SELECT 1 FROM public.professional_completion_requests r
      WHERE r.booking_id = v_deliverable.booking_id
        AND r.status NOT IN ('admin_rejected','withdrawn')
    ) THEN
      RAISE EXCEPTION 'Kasus penyelesaian aktif sudah ada untuk proyek ini.' USING ERRCODE = '55000';
    END IF;
    INSERT INTO public.professional_completion_requests(
      booking_id, provider_user_id, customer_user_id, provider_note,
      evidence_urls, customer_confirmed_at, status
    ) VALUES (
      v_deliverable.booking_id, v_deliverable.provider_user_id,
      v_deliverable.customer_user_id, v_deliverable.delivery_note,
      v_deliverable.evidence_urls, now(), 'customer_confirmed_pending_finance'
    );
  END IF;

  INSERT INTO public.booking_status_history(
    booking_id, previous_status, new_status, changed_by_user_id, notes, actor_type
  ) VALUES (
    v_deliverable.booking_id, 'in_progress', 'in_progress', v_actor,
    CASE WHEN p_decision = 'accept'
      THEN 'Customer menerima hasil proyek Profesional; masuk antrean Finance. Dana tetap ditahan.'
      ELSE 'Customer meminta revisi hasil proyek Profesional. Dana tetap ditahan.'
    END,
    'user'
  );
  RETURN v_new_status;
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_professional_project_deliverable(
  p_booking_id uuid,
  p_delivery_note text,
  p_evidence_urls text[] DEFAULT ARRAY[]::text[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_booking public.bookings%ROWTYPE;
  v_deliverable public.professional_project_deliverables%ROWTYPE;
  v_id uuid;
  v_event text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;
  IF char_length(trim(coalesce(p_delivery_note,''))) NOT BETWEEN 10 AND 5000
     OR coalesce(cardinality(p_evidence_urls),0) > 10
     OR EXISTS (
       SELECT 1 FROM unnest(coalesce(p_evidence_urls,ARRAY[]::text[])) AS x(url)
       WHERE length(x.url) > 2048 OR x.url !~ '^https://'
     ) THEN
    RAISE EXCEPTION 'Catatan atau bukti hasil proyek tidak valid.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
    AND booking_kind = 'professional_service'
    AND professional_provider_user_id_snapshot = v_actor
  FOR UPDATE;
  IF NOT FOUND
     OR v_booking.status::text <> 'in_progress'
     OR NOT EXISTS (
       SELECT 1 FROM public.professional_talent_services s
       WHERE s.id = v_booking.professional_talent_service_id AND s.pricing_unit = 'per_project'
     )
     OR NOT EXISTS (
       SELECT 1 FROM public.payments p
       WHERE p.booking_id = p_booking_id AND p.payment_status::text = 'settled_held'
     ) THEN
    RAISE EXCEPTION 'Proyek tidak ditemukan atau tidak memenuhi syarat pengiriman hasil.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_deliverable
  FROM public.professional_project_deliverables
  WHERE booking_id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.professional_project_deliverables(
      booking_id, provider_user_id, customer_user_id, delivery_note, evidence_urls
    ) VALUES (
      p_booking_id, v_actor, v_booking.customer_id, trim(p_delivery_note),
      coalesce(p_evidence_urls,ARRAY[]::text[])
    ) RETURNING id INTO v_id;
    v_event := 'submitted';
    SELECT * INTO v_deliverable FROM public.professional_project_deliverables WHERE id = v_id;
  ELSE
    IF v_deliverable.provider_user_id <> v_actor OR v_deliverable.status <> 'revision_requested' THEN
      RAISE EXCEPTION 'Hasil proyek hanya dapat dikirim ulang setelah Customer meminta revisi.' USING ERRCODE = '55000';
    END IF;
    UPDATE public.professional_project_deliverables
    SET version = version + 1, delivery_note = trim(p_delivery_note),
        evidence_urls = coalesce(p_evidence_urls,ARRAY[]::text[]),
        status = 'submitted', submitted_at = now(), customer_decision_at = NULL,
        customer_feedback = NULL, updated_at = now()
    WHERE id = v_deliverable.id
    RETURNING * INTO v_deliverable;
    v_id := v_deliverable.id;
    v_event := 'resubmitted';
  END IF;

  INSERT INTO public.professional_project_deliverable_events(
    deliverable_id, booking_id, actor_user_id, event_type, version, note, evidence_urls
  ) VALUES (
    v_id, p_booking_id, v_actor, v_event, v_deliverable.version,
    trim(p_delivery_note), coalesce(p_evidence_urls,ARRAY[]::text[])
  );
  RETURN v_id;
END;
$function$;
