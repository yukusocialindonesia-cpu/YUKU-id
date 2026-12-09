-- Secure booking status transitions behind actor-validated RPCs.
-- Existing public helper RPCs remain callable because RLS/storage policies
-- require their boolean visibility/authorization checks for anonymous reads.

DROP POLICY IF EXISTS bookings_update_parties_or_admin ON public.bookings;

CREATE OR REPLACE FUNCTION public.talent_confirm_booking(p_booking_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_booking public.bookings%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING errcode = '28000';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.talent_profiles tp ON tp.id = u.id
    JOIN public.user_identities ui ON ui.id = u.id
    WHERE u.id = v_actor
      AND u.role = 'talent'::public.user_role_type
      AND u.account_status = 'active'::public.account_status_type
      AND u.is_verified_18 IS TRUE
      AND tp.is_approved IS TRUE
      AND ui.ktp_verification_status = 'verified'::public.ktp_status_type
  ) THEN
    RAISE EXCEPTION 'Hanya Talent aktif yang telah diverifikasi dan disetujui dapat mengonfirmasi booking.'
      USING errcode = '42501';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND OR v_booking.talent_id IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'Booking tidak ditemukan atau bukan milik Talent ini.'
      USING errcode = '42501';
  END IF;

  IF v_booking.status <> 'paid_held_in_escrow'::public.booking_status_type THEN
    RAISE EXCEPTION 'Hanya booking yang sudah dibayar dan berada dalam escrow yang dapat dikonfirmasi.'
      USING errcode = '55000';
  END IF;

  UPDATE public.bookings
  SET status = 'confirmed_by_talent'::public.booking_status_type,
      updated_at = NOW()
  WHERE id = p_booking_id;

  RETURN TRUE;
END;
$function$;

CREATE OR REPLACE FUNCTION public.talent_start_booking(p_booking_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_booking public.bookings%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING errcode = '28000';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.talent_profiles tp ON tp.id = u.id
    JOIN public.user_identities ui ON ui.id = u.id
    WHERE u.id = v_actor
      AND u.role = 'talent'::public.user_role_type
      AND u.account_status = 'active'::public.account_status_type
      AND u.is_verified_18 IS TRUE
      AND tp.is_approved IS TRUE
      AND ui.ktp_verification_status = 'verified'::public.ktp_status_type
  ) THEN
    RAISE EXCEPTION 'Hanya Talent aktif yang telah diverifikasi dan disetujui dapat memulai sesi.'
      USING errcode = '42501';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND OR v_booking.talent_id IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'Booking tidak ditemukan atau bukan milik Talent ini.'
      USING errcode = '42501';
  END IF;

  IF v_booking.status <> 'confirmed_by_talent'::public.booking_status_type THEN
    RAISE EXCEPTION 'Hanya booking yang sudah dikonfirmasi Talent yang dapat dimulai.'
      USING errcode = '55000';
  END IF;

  IF NOW() < v_booking.start_time - INTERVAL '15 minutes' THEN
    RAISE EXCEPTION 'Sesi hanya dapat dimulai maksimal 15 menit sebelum jadwal booking.'
      USING errcode = '55000';
  END IF;

  IF NOW() >= v_booking.end_time THEN
    RAISE EXCEPTION 'Waktu booking telah berakhir. Sesi tidak dapat dimulai.'
      USING errcode = '55000';
  END IF;

  UPDATE public.bookings
  SET status = 'in_progress'::public.booking_status_type,
      updated_at = NOW()
  WHERE id = p_booking_id;

  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.talent_confirm_booking(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.talent_start_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.talent_confirm_booking(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.talent_start_booking(uuid) TO authenticated;
