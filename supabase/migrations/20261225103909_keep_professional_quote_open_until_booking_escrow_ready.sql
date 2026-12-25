CREATE OR REPLACE FUNCTION public.accept_professional_quote_offer(p_quote_request_id uuid)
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
    RAISE EXCEPTION 'Penawaran tidak ditemukan atau bukan milik akun ini.'
      USING ERRCODE = '42501';
  END IF;

  IF v_quote.status <> 'offered' THEN
    RAISE EXCEPTION 'Penawaran tidak sedang menunggu persetujuan.'
      USING ERRCODE = '55000';
  END IF;

  IF v_quote.offer_expires_at IS NOT NULL
     AND v_quote.offer_expires_at <= now() THEN
    UPDATE public.professional_service_quote_requests
       SET status = 'expired', updated_at = now()
     WHERE id = p_quote_request_id;

    INSERT INTO public.professional_service_quote_events(
      quote_request_id, actor_id, event_type, event_data
    ) VALUES (
      p_quote_request_id, auth.uid(), 'expired', '{}'::jsonb
    );

    RETURN jsonb_build_object(
      'success', false,
      'status', 'expired',
      'message', 'Penawaran sudah kedaluwarsa.'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.account_status::text = 'active'
  ) THEN
    RAISE EXCEPTION 'Akun pelanggan tidak aktif dan tidak dapat menyetujui penawaran.'
      USING ERRCODE = '42501';
  END IF;

  -- Revalidate and lock the provider and the exact project listing before
  -- returning the still-pending offer. This prevents acceptance against a
  -- suspended provider or a listing that was paused/rejected after quotation.
  PERFORM 1
  FROM public.professional_talent_services s
  JOIN public.users provider ON provider.id = s.provider_id
  WHERE s.id = v_quote.service_id
    AND s.provider_id = v_quote.provider_id
    AND s.approval_status = 'approved'
    AND s.is_active IS TRUE
    AND provider.account_status::text = 'active'
  FOR SHARE OF s, provider;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Layanan proyek atau akun penyedia tidak lagi aktif dan disetujui.'
      USING ERRCODE = '42501';
  END IF;

  -- Keep the offer in the offered state until an atomic booking/payment/
  -- escrow lifecycle exists. Never record acceptance without a payable booking.
  RETURN jsonb_build_object(
    'success', false,
    'quote_request_id', p_quote_request_id,
    'status', 'offered',
    'next_step', 'booking_lifecycle_pending',
    'message', 'Persetujuan belum dapat diproses karena booking, pembayaran, dan escrow Profesional belum terintegrasi. Penawaran tetap tersimpan.'
  );
END;
$function$;