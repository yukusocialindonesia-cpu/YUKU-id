-- Prevent Professional quote-offer ID existence probing by scoping the
-- target row lookup/lock to the authenticated provider.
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

  -- Filter by provider before SELECT FOR UPDATE. A non-owner now receives
  -- the same no-row response for existing and nonexistent quote IDs.
  SELECT *
    INTO v_quote
  FROM public.professional_service_quote_requests
  WHERE id = p_quote_request_id
    AND provider_id = auth.uid()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permintaan penawaran tidak ditemukan atau bukan ditujukan kepada akun ini.'
      USING ERRCODE = '42501';
  END IF;
  IF v_quote.status <> 'requested' THEN
    RAISE EXCEPTION 'Permintaan ini tidak lagi menunggu penawaran.' USING ERRCODE = '55000';
  END IF;

  SELECT s.provider_id
    INTO v_listing_provider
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
    SELECT 1
    FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id = p.user_id
    WHERE p.user_id = v_quote.provider_id
      AND p.review_status = 'approved'
      AND p.is_profile_complete IS TRUE
      AND u.account_status::text = 'active'
  ) THEN
    RAISE EXCEPTION 'Akun penyedia belum memenuhi syarat untuk mengirim penawaran.' USING ERRCODE = '55000';
  END IF;

  UPDATE public.professional_service_quote_requests
     SET status = 'offered',
         offer_amount = p_offer_amount,
         offer_message = trim(p_offer_message),
         offer_expires_at = p_expires_at,
         offered_at = now(),
         updated_at = now()
   WHERE id = p_quote_request_id;

  INSERT INTO public.professional_service_quote_events(
    quote_request_id, actor_id, event_type, event_data
  ) VALUES (
    p_quote_request_id, auth.uid(), 'offered',
    jsonb_build_object(
      'amount', p_offer_amount,
      'message', trim(p_offer_message),
      'expires_at', p_expires_at
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'quote_request_id', p_quote_request_id,
    'status', 'offered'
  );
END;
$function$;
