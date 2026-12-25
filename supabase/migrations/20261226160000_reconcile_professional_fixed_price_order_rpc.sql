-- Reconcile the Production fixed-price Professional checkout RPC with the
-- versioned migration history. The function was present in Production but had
-- no creating migration, which caused clean migration replay to fail later.
CREATE OR REPLACE FUNCTION public.create_professional_fixed_price_order(
  p_service_id uuid,
  p_start_at timestamptz,
  p_units integer,
  p_brief text,
  p_timezone text DEFAULT 'Asia/Jakarta'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_service public.professional_talent_services%ROWTYPE;
  v_customer public.users%ROWTYPE;
  v_end timestamptz;
  v_local timestamp;
  v_amount bigint;
  v_quote uuid;
  v_order uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000';
  END IF;

  SELECT * INTO v_customer
  FROM public.users
  WHERE id=v_actor
  FOR SHARE;

  IF NOT FOUND
     OR v_customer.account_status <> 'active'::public.account_status_type
     OR v_customer.is_verified_18 IS NOT TRUE
     OR NOT EXISTS (SELECT 1 FROM public.customer_profiles cp WHERE cp.id=v_actor)
     OR NOT EXISTS (
       SELECT 1 FROM public.user_identities ui
       WHERE ui.id=v_actor
         AND ui.ktp_verification_status='verified'::public.ktp_status_type
     ) THEN
    RAISE EXCEPTION 'Akun Customer harus aktif, berusia terverifikasi 18+, memiliki profil, dan KTP terverifikasi.' USING ERRCODE='42501';
  END IF;

  IF p_timezone IS NULL
     OR p_timezone NOT IN ('Asia/Jakarta','Asia/Makassar','Asia/Jayapura')
     OR p_units IS NULL
     OR p_start_at IS NULL
     OR p_start_at < now() + interval '30 minutes'
     OR p_start_at > now() + interval '90 days'
     OR char_length(trim(coalesce(p_brief,''))) NOT BETWEEN 20 AND 5000 THEN
    RAISE EXCEPTION 'Jadwal, jumlah, atau rincian pesanan tidak valid.' USING ERRCODE='22023';
  END IF;

  SELECT s.* INTO v_service
  FROM public.professional_talent_services s
  JOIN public.professional_provider_profiles p ON p.user_id=s.provider_id
  JOIN public.users u ON u.id=s.provider_id
  JOIN public.professional_service_subcategories sc ON sc.id=s.subcategory_id
  JOIN public.professional_service_categories c ON c.id=sc.category_id
  WHERE s.id=p_service_id
    AND s.approval_status='approved'
    AND s.is_active IS TRUE
    AND s.pricing_unit IN ('per_session','per_hour','per_day')
    AND s.scope_contract_version=1
    AND s.rate_amount > 0
    AND p.review_status='approved'
    AND p.is_profile_complete IS TRUE
    AND u.account_status='active'::public.account_status_type
    AND u.is_verified_18 IS TRUE
    AND sc.is_active IS TRUE
    AND c.is_active IS TRUE
    AND s.delivery_modes <@ sc.delivery_modes
  FOR SHARE OF s;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Layanan Profesional tidak tersedia atau belum disetujui.' USING ERRCODE='55000';
  END IF;

  IF v_service.provider_id=v_actor THEN
    RAISE EXCEPTION 'Tidak dapat memesan layanan sendiri.' USING ERRCODE='42501';
  END IF;

  v_local := p_start_at AT TIME ZONE p_timezone;

  IF v_service.pricing_unit='per_session' THEN
    IF p_units<>1 THEN
      RAISE EXCEPTION 'Pesan satu sesi per pesanan.' USING ERRCODE='22023';
    END IF;
    v_end := p_start_at + make_interval(mins => v_service.session_duration_minutes);
  ELSIF v_service.pricing_unit='per_hour' THEN
    IF p_units NOT BETWEEN 1 AND 12 THEN
      RAISE EXCEPTION 'Durasi 1 sampai 12 jam.' USING ERRCODE='22023';
    END IF;
    v_end := p_start_at + make_interval(hours => p_units);
  ELSE
    IF p_units NOT BETWEEN 1 AND 30
       OR v_local::time <> v_service.daily_start_time THEN
      RAISE EXCEPTION 'Pesanan harian harus mulai pada jam kerja penyedia, 1 sampai 30 hari.' USING ERRCODE='22023';
    END IF;
    v_end := ((v_local::date + p_units - 1) + v_service.daily_end_time) AT TIME ZONE p_timezone;
  END IF;

  IF v_end IS NULL OR v_end <= p_start_at THEN
    RAISE EXCEPTION 'Durasi layanan belum dikonfigurasi dengan benar.' USING ERRCODE='23514';
  END IF;

  IF v_service.rate_amount::numeric * p_units > 9223372036854775807::numeric THEN
    RAISE EXCEPTION 'Total pesanan melebihi batas nominal.' USING ERRCODE='22003';
  END IF;
  v_amount := (v_service.rate_amount::numeric * p_units)::bigint;

  PERFORM pg_advisory_xact_lock(hashtextextended('pro-fixed-customer:'||v_actor::text,0));
  PERFORM pg_advisory_xact_lock(hashtextextended('pro-fixed-provider:'||v_service.provider_id::text,0));

  IF EXISTS (
    SELECT 1 FROM public.professional_project_orders o
    WHERE o.customer_id=v_actor
      AND o.status IN ('awaiting_payment_activation','payment_pending')
  ) THEN
    RAISE EXCEPTION 'Selesaikan pembayaran pesanan Profesional sebelumnya sebelum membuat pesanan baru.' USING ERRCODE='55000';
  END IF;

  UPDATE public.professional_project_orders o
  SET status='cancelled', updated_at=now()
  FROM public.professional_fixed_price_orders f
  WHERE f.project_order_id=o.id
    AND f.provider_user_id=v_service.provider_id
    AND o.status IN ('awaiting_payment_activation','payment_pending')
    AND o.created_at < now()-interval '60 minutes'
    AND NOT EXISTS (
      SELECT 1 FROM public.professional_project_order_payments p
      WHERE p.project_order_id=o.id
        AND p.status NOT IN ('awaiting_proof','rejected')
    );

  IF EXISTS (
    SELECT 1
    FROM public.professional_fixed_price_orders f
    JOIN public.professional_project_orders o ON o.id=f.project_order_id
    WHERE f.provider_user_id=v_service.provider_id
      AND o.status NOT IN ('cancelled','refunded','partially_refunded','completed')
      AND tstzrange(f.start_at,f.end_at,'[)') && tstzrange(p_start_at,v_end,'[)')
  ) THEN
    RAISE EXCEPTION 'Jadwal penyedia sudah terisi.' USING ERRCODE='23P01';
  END IF;

  INSERT INTO public.professional_service_quote_requests(
    service_id,customer_id,provider_id,customer_brief,status,
    offer_amount,offer_message,offered_at,accepted_at
  ) VALUES (
    v_service.id,v_actor,v_service.provider_id,trim(p_brief),'accepted',
    v_amount,'Pesan Sekarang: harga pasti',now(),now()
  ) RETURNING id INTO v_quote;

  INSERT INTO public.professional_project_orders(
    quote_request_id,service_id,customer_id,provider_id,customer_brief,
    agreed_amount,offer_message,included_revisions,status
  ) VALUES (
    v_quote,v_service.id,v_actor,v_service.provider_id,trim(p_brief),
    v_amount,'Pesan Sekarang: harga pasti',0,'awaiting_payment_activation'
  ) RETURNING id INTO v_order;

  INSERT INTO public.professional_fixed_price_orders(
    project_order_id,provider_user_id,pricing_unit,units,rate_amount,
    start_at,end_at,timezone
  ) VALUES (
    v_order,v_service.provider_id,v_service.pricing_unit,p_units,
    v_service.rate_amount,p_start_at,v_end,p_timezone
  );

  RETURN jsonb_build_object(
    'success',true,
    'project_order_id',v_order,
    'amount',v_amount,
    'start_at',p_start_at,
    'end_at',v_end
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_professional_fixed_price_order(uuid,timestamptz,integer,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_professional_fixed_price_order(uuid,timestamptz,integer,text,text) TO authenticated;
