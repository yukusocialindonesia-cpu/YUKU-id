-- Prevent inactive or anonymized accounts from creating new referral relationships.
-- Historical referral relationships and earned rewards are intentionally preserved.

CREATE OR REPLACE FUNCTION public.apply_talent_referral_code(p_referral_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_caller_id uuid := auth.uid();
  v_code text := UPPER(TRIM(COALESCE(p_referral_code, '')));
  v_referrer RECORD;
  v_existing_id uuid;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk menggunakan kode referral.';
  END IF;

  IF NOT private.is_current_user_active() THEN
    RAISE EXCEPTION 'Akun tidak aktif.' USING ERRCODE = '42501';
  END IF;

  IF v_code = '' THEN
    RAISE EXCEPTION 'Kode referral tidak boleh kosong.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.talent_profiles
    WHERE id = v_caller_id
  ) THEN
    RAISE EXCEPTION 'Profil Talent Anda belum terdaftar.';
  END IF;

  SELECT id INTO v_existing_id
  FROM public.referral_relationships
  WHERE referee_talent_id = v_caller_id
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    RAISE EXCEPTION 'Akun Talent Anda sudah terhubung dengan kode referral sebelumnya.';
  END IF;

  SELECT tp.id, tp.display_name, tp.referral_code
  INTO v_referrer
  FROM public.talent_profiles tp
  JOIN public.users u ON u.id = tp.id
  WHERE UPPER(TRIM(tp.referral_code)) = v_code
    AND u.account_status::text = 'active'
    AND u.deleted_at IS NULL
  LIMIT 1;

  IF v_referrer.id IS NULL THEN
    RAISE EXCEPTION 'Kode referral tidak ditemukan atau pemilik akun tidak aktif.';
  END IF;

  IF v_referrer.id = v_caller_id THEN
    RAISE EXCEPTION 'Anda tidak dapat menggunakan kode referral milik sendiri.';
  END IF;

  INSERT INTO public.referral_relationships (
    referrer_id,
    referee_talent_id,
    referral_code_used
  ) VALUES (
    v_referrer.id,
    v_caller_id,
    v_referrer.referral_code
  );

  RETURN jsonb_build_object(
    'referrer_id', v_referrer.id,
    'referrer_name', v_referrer.display_name,
    'referral_code_used', v_referrer.referral_code
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.validate_referral_relationship()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_referrer_user_id uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = NEW.referee_talent_id
        AND u.account_status::text = 'active'
        AND u.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Akun Talent yang menggunakan referral harus aktif.';
    END IF;

    SELECT tp.id
    INTO v_referrer_user_id
    FROM public.talent_profiles tp
    JOIN public.users u ON u.id = tp.id
    WHERE UPPER(TRIM(tp.referral_code)) = UPPER(TRIM(NEW.referral_code_used))
      AND u.account_status::text = 'active'
      AND u.deleted_at IS NULL
    LIMIT 1;

    IF v_referrer_user_id IS NULL THEN
      RAISE EXCEPTION 'Kode referral tidak ditemukan atau pemilik akun tidak aktif.';
    END IF;

    IF v_referrer_user_id = NEW.referee_talent_id THEN
      RAISE EXCEPTION 'Self-referral dilarang.';
    END IF;

    NEW.referrer_id := v_referrer_user_id;

  ELSIF TG_OP = 'UPDATE' THEN
    IF NOT public.has_admin_permission('finance')
       AND session_user NOT IN ('postgres', 'supabase_admin')
       AND COALESCE(auth.jwt() ->> 'role', '') <> 'service_role' THEN
      RAISE EXCEPTION 'Relasi referral hanya dapat diubah oleh Admin Keuangan.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
