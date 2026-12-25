BEGIN;

-- Activity-only checks must never interpret nullable Activity fields on a
-- Professional booking. Professional eligibility is enforced separately by
-- enforce_approved_talent_service_for_booking().
CREATE OR REPLACE FUNCTION public.enforce_activity_category_booking_mode()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_online boolean;
  v_offline boolean;
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN
    RETURN NEW;
  END IF;

  SELECT ac.is_online_available, ac.is_offline_available
    INTO v_online, v_offline
  FROM public.activity_categories ac
  WHERE ac.id = NEW.activity_category_id
    AND ac.is_active = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kategori aktivitas tidak tersedia';
  END IF;
  IF NEW.booking_mode = 'online' AND NOT v_online THEN
    RAISE EXCEPTION 'Kategori aktivitas ini tidak menyediakan layanan online';
  END IF;
  IF NEW.booking_mode = 'offline' AND NOT v_offline THEN
    RAISE EXCEPTION 'Kategori aktivitas ini tidak menyediakan layanan offline';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_talent_booking_availability()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_timezone text;
  v_start_local timestamp;
  v_end_local timestamp;
  v_has_any_schedule boolean;
  v_has_specific_schedule boolean;
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.talent_availability ta
    WHERE ta.talent_id = NEW.talent_id
  ) INTO v_has_any_schedule;

  -- Preserve the established Activity behavior: no configured availability
  -- rows means open booking, not an implicit block. Professional bookings use
  -- their separate private schedule ledger.
  IF NOT v_has_any_schedule THEN
    RETURN NEW;
  END IF;

  SELECT public.indonesia_timezone_for_city(tp.city)
    INTO v_timezone
  FROM public.talent_profiles tp
  WHERE tp.id = NEW.talent_id;
  IF v_timezone IS NULL THEN
    RAISE EXCEPTION 'Lokasi layanan Talent belum memiliki zona waktu Indonesia yang valid.';
  END IF;
  v_start_local := NEW.start_time AT TIME ZONE v_timezone;
  v_end_local := NEW.end_time AT TIME ZONE v_timezone;

  IF v_start_local::date <> v_end_local::date THEN
    RAISE EXCEPTION 'Booking tidak dapat melewati tengah malam karena jadwal Talent menggunakan slot harian.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.talent_availability ta
    WHERE ta.talent_id = NEW.talent_id
      AND ta.specific_date = v_start_local::date
  ) INTO v_has_specific_schedule;

  IF v_has_specific_schedule THEN
    IF EXISTS (
      SELECT 1 FROM public.talent_availability ta
      WHERE ta.talent_id = NEW.talent_id
        AND ta.specific_date = v_start_local::date
        AND ta.is_available IS FALSE
        AND v_start_local::time < ta.end_time
        AND v_end_local::time > ta.start_time
    ) THEN
      RAISE EXCEPTION 'Talent menandai waktu ini tidak tersedia.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.talent_availability ta
      WHERE ta.talent_id = NEW.talent_id
        AND ta.specific_date = v_start_local::date
        AND ta.is_available IS TRUE
        AND ta.start_time <= v_start_local::time
        AND ta.end_time >= v_end_local::time
    ) THEN
      RAISE EXCEPTION 'Waktu booking berada di luar jadwal khusus Talent.';
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM public.talent_availability ta
      WHERE ta.talent_id = NEW.talent_id
        AND ta.specific_date IS NULL
        AND ta.day_of_week = EXTRACT(DOW FROM v_start_local)::integer
        AND ta.is_available IS FALSE
        AND v_start_local::time < ta.end_time
        AND v_end_local::time > ta.start_time
    ) THEN
      RAISE EXCEPTION 'Talent menandai waktu rutin ini tidak tersedia.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.talent_availability ta
      WHERE ta.talent_id = NEW.talent_id
        AND ta.specific_date IS NULL
        AND ta.day_of_week = EXTRACT(DOW FROM v_start_local)::integer
        AND ta.is_available IS TRUE
        AND ta.start_time <= v_start_local::time
        AND ta.end_time >= v_end_local::time
    ) THEN
      RAISE EXCEPTION 'Waktu booking berada di luar jadwal rutin Talent.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_talent_minimum_booking_hours()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_minimum_hours integer;
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN
    RETURN NEW;
  END IF;
  SELECT tp.minimum_booking_hours INTO v_minimum_hours
  FROM public.talent_profiles tp
  WHERE tp.id = NEW.talent_id;
  IF FOUND AND NEW.duration_hours < COALESCE(v_minimum_hours, 1) THEN
    RAISE EXCEPTION 'Minimal durasi pemesanan Talent ini adalah % jam', COALESCE(v_minimum_hours, 1);
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_booking_talent_availability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.talent_profiles tp
    WHERE tp.id = NEW.talent_id
      AND tp.is_approved = true
      AND tp.is_accepting_bookings = true
  ) THEN
    RAISE EXCEPTION 'Talent sedang tidak menerima booking.';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_booking_talent_service_mode()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_service_mode text;
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN
    RETURN NEW;
  END IF;
  IF NEW.booking_mode NOT IN (
    'online'::public.booking_mode_type,
    'offline'::public.booking_mode_type
  ) THEN
    RAISE EXCEPTION 'Mode pemesanan tidak valid';
  END IF;
  SELECT tp.service_mode INTO v_service_mode
  FROM public.talent_profiles tp
  WHERE tp.id = NEW.talent_id;
  IF NOT FOUND OR v_service_mode IS NULL THEN
    RAISE EXCEPTION 'Profil Talent atau mode layanan belum tersedia';
  END IF;
  IF NEW.booking_mode = 'online'::public.booking_mode_type
     AND v_service_mode NOT IN ('Online Only', 'Offline & Online') THEN
    RAISE EXCEPTION 'Talent ini tidak menerima pemesanan Online';
  END IF;
  IF NEW.booking_mode = 'offline'::public.booking_mode_type
     AND v_service_mode NOT IN ('Offline Only', 'Offline & Online') THEN
    RAISE EXCEPTION 'Talent ini tidak menerima pemesanan Offline';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_booking_session_start_window()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_start_at timestamptz;
  v_end_at timestamptz;
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN
    IF NEW.professional_pricing_unit_snapshot = 'per_project' THEN
      RETURN NEW;
    END IF;
    v_start_at := NEW.professional_schedule_start_at;
    v_end_at := NEW.professional_schedule_end_at;
  ELSE
    v_start_at := NEW.start_time;
    v_end_at := NEW.end_time;
  END IF;

  IF NEW.status = 'in_progress'::public.booking_status_type
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF v_start_at IS NULL OR v_end_at IS NULL THEN
      RAISE EXCEPTION 'Jadwal booking belum tersedia untuk memulai sesi.';
    END IF;
    IF now() < v_start_at - interval '15 minutes' THEN
      RAISE EXCEPTION 'Sesi hanya dapat dimulai maksimal 15 menit sebelum jadwal booking.';
    END IF;
    IF now() >= v_end_at THEN
      RAISE EXCEPTION 'Waktu booking telah berakhir. Sesi tidak dapat dimulai.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_talent_booking_acceptance_window()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_start_at timestamptz;
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN
    v_start_at := NEW.professional_schedule_start_at;
  ELSE
    v_start_at := NEW.start_time;
  END IF;
  IF NEW.status = 'confirmed_by_talent'::public.booking_status_type
     AND OLD.status = 'paid_held_in_escrow'::public.booking_status_type
     AND NEW.status IS DISTINCT FROM OLD.status
     AND v_start_at IS NOT NULL
     AND v_start_at <= NOW() THEN
    RAISE EXCEPTION 'Waktu sesi sudah dimulai atau terlewat. Booking perlu ditangani melalui laporan insiden/Admin.';
  END IF;
  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.enforce_activity_category_booking_mode() IS
  'Activity-only category/mode validation; Professional listings are validated by their dedicated listing guard.';
COMMENT ON FUNCTION public.enforce_talent_booking_availability() IS
  'Activity-only talent_availability validation; Professional schedule snapshots use the separate Professional schedule ledger.';
COMMENT ON FUNCTION public.enforce_talent_minimum_booking_hours() IS
  'Activity-only minimum-hour validation; Professional quantity is validated against its pricing unit.';
COMMENT ON FUNCTION private.guard_booking_talent_availability() IS
  'Activity profile eligibility guard; Professional provider eligibility is validated by the approved Professional listing guard.';
COMMENT ON FUNCTION public.enforce_booking_talent_service_mode() IS
  'Activity profile service-mode guard; Professional delivery mode is validated against the Professional listing snapshot.';
COMMENT ON FUNCTION public.enforce_booking_session_start_window() IS
  'Validates start window against the correct Activity or Professional schedule snapshot.';
COMMENT ON FUNCTION public.enforce_talent_booking_acceptance_window() IS
  'Validates Talent acceptance against the correct Activity or Professional schedule snapshot.';

COMMIT;
