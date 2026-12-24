-- Prevent quote-request existence probing: scope row selection and locking
-- to the authenticated owner, rather than checking ownership after lookup.
CREATE OR REPLACE FUNCTION public.accept_professional_quote_offer(p_quote_request_id uuid)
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

  SELECT *
    INTO v_quote
  FROM public.professional_service_quote_requests
  WHERE id = p_quote_request_id
    AND customer_id = auth.uid()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Penawaran tidak ditemukan atau bukan milik akun ini.' USING ERRCODE = '42501';
  END IF;

  IF v_quote.status <> 'offered' THEN
    RAISE EXCEPTION 'Penawaran tidak sedang menunggu persetujuan.' USING ERRCODE = '55000';
  END IF;

  IF v_quote.offer_expires_at IS NOT NULL AND v_quote.offer_expires_at <= now() THEN
    UPDATE public.professional_service_quote_requests
       SET status = 'expired', updated_at = now()
     WHERE id = p_quote_request_id;
    INSERT INTO public.professional_service_quote_events(quote_request_id, actor_id, event_type, event_data)
    VALUES (p_quote_request_id, auth.uid(), 'expired', '{}'::jsonb);
    RETURN jsonb_build_object('success', false, 'status', 'expired', 'message', 'Penawaran sudah kedaluwarsa.');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid() AND u.account_status::text = 'active'
  ) THEN
    RAISE EXCEPTION 'Akun pelanggan tidak aktif dan tidak dapat menyetujui penawaran.' USING ERRCODE = '42501';
  END IF;

  SELECT s.provider_id
    INTO v_listing_provider
  FROM public.professional_talent_services s
  JOIN public.professional_provider_profiles p ON p.user_id = s.provider_id
  JOIN public.users u ON u.id = p.user_id
  WHERE s.id = v_quote.service_id
    AND s.provider_id = v_quote.provider_id
    AND s.approval_status = 'approved'
    AND s.is_active IS TRUE
    AND s.pricing_unit = 'per_project'
    AND p.review_status = 'approved'
    AND p.is_profile_complete IS TRUE
    AND u.account_status::text = 'active'
  FOR SHARE OF s, p;

  IF v_listing_provider IS NULL THEN
    RAISE EXCEPTION 'Layanan atau akun penyedia sudah tidak tersedia; penawaran tidak dapat disetujui.' USING ERRCODE = '55000';
  END IF;

  UPDATE public.professional_service_quote_requests
     SET status = 'accepted', accepted_at = now(), updated_at = now()
   WHERE id = p_quote_request_id;

  INSERT INTO public.professional_service_quote_events(quote_request_id, actor_id, event_type, event_data)
  VALUES (p_quote_request_id, auth.uid(), 'offer_accepted', jsonb_build_object('accepted_amount', v_quote.offer_amount));

  RETURN jsonb_build_object('success', true, 'quote_request_id', p_quote_request_id, 'status', 'accepted', 'agreed_amount', v_quote.offer_amount, 'next_step', 'booking_lifecycle_pending');
END;
$function$;

CREATE OR REPLACE FUNCTION public.decline_professional_quote_request(
  p_quote_request_id uuid,
  p_reason text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET row_security TO 'off'
AS $function$
DECLARE
  v_quote public.professional_service_quote_requests%rowtype;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;

  SELECT *
    INTO v_quote
  FROM public.professional_service_quote_requests
  WHERE id = p_quote_request_id
    AND provider_id = auth.uid()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permintaan penawaran tidak ditemukan atau bukan ditujukan kepada akun ini.' USING ERRCODE = '42501';
  END IF;

  IF v_quote.status <> 'requested' THEN
    RAISE EXCEPTION 'Permintaan tidak lagi menunggu keputusan penyedia.' USING ERRCODE = '55000';
  END IF;

  UPDATE public.professional_service_quote_requests
     SET status = 'declined', updated_at = now()
   WHERE id = p_quote_request_id;

  INSERT INTO public.professional_service_quote_events(quote_request_id, actor_id, event_type, event_data)
  VALUES (p_quote_request_id, auth.uid(), 'declined', jsonb_build_object('reason', nullif(trim(coalesce(p_reason, '')), '')));

  RETURN jsonb_build_object('success', true, 'status', 'declined');
END;
$function$;

CREATE OR REPLACE FUNCTION public.withdraw_professional_quote_request(p_quote_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET row_security TO 'off'
AS $function$
DECLARE
  v_quote public.professional_service_quote_requests%rowtype;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;

  SELECT *
    INTO v_quote
  FROM public.professional_service_quote_requests
  WHERE id = p_quote_request_id
    AND customer_id = auth.uid()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permintaan penawaran tidak ditemukan atau bukan milik akun ini.' USING ERRCODE = '42501';
  END IF;

  IF v_quote.status NOT IN ('requested', 'offered') THEN
    RAISE EXCEPTION 'Permintaan tidak dapat dibatalkan pada status ini.' USING ERRCODE = '55000';
  END IF;

  UPDATE public.professional_service_quote_requests
     SET status = 'withdrawn', updated_at = now()
   WHERE id = p_quote_request_id;

  INSERT INTO public.professional_service_quote_events(quote_request_id, actor_id, event_type, event_data)
  VALUES (p_quote_request_id, auth.uid(), 'withdrawn', '{}'::jsonb);

  RETURN jsonb_build_object('success', true, 'status', 'withdrawn');
END;
$function$;
