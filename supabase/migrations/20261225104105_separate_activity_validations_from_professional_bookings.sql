-- Separate Activity-only validation from Professional booking rows without enabling Professional transactions.
CREATE OR REPLACE FUNCTION public.assign_booking_service_snapshot()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_service public.talent_services%ROWTYPE;
  v_category_title TEXT;
  v_requested_service_id UUID;
  v_matching_service_count INTEGER;
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN
    RETURN NEW;
  END IF;

  v_requested_service_id := NULLIF(pg_catalog.current_setting('yuku.booking_service_id', TRUE), '')::UUID;
  IF NEW.service_id IS NULL AND v_requested_service_id IS NOT NULL THEN NEW.service_id := v_requested_service_id; END IF;
  IF NEW.service_id IS NULL THEN
    SELECT pg_catalog.count(*)::INTEGER INTO v_matching_service_count
    FROM public.talent_services ts
    WHERE ts.talent_id = NEW.talent_id AND ts.activity_category_id = NEW.activity_category_id
      AND ts.approval_status = 'approved' AND ts.is_active IS TRUE;
    IF v_matching_service_count = 0 THEN RAISE EXCEPTION 'Tidak ada layanan aktif yang disetujui pada kategori ini';
    ELSIF v_matching_service_count > 1 THEN RAISE EXCEPTION 'Kategori ini memiliki beberapa layanan. Gunakan aplikasi YUKU versi terbaru untuk memilih layanan yang tepat.';
    END IF;
    SELECT ts.* INTO v_service FROM public.talent_services ts
    WHERE ts.talent_id = NEW.talent_id AND ts.activity_category_id = NEW.activity_category_id
      AND ts.approval_status = 'approved' AND ts.is_active IS TRUE FOR SHARE;
  ELSE
    SELECT ts.* INTO v_service FROM public.talent_services ts WHERE ts.id = NEW.service_id FOR SHARE;
    IF FOUND AND (v_service.talent_id IS DISTINCT FROM NEW.talent_id OR v_service.activity_category_id IS DISTINCT FROM NEW.activity_category_id) THEN
      RAISE EXCEPTION 'Selected service does not belong to this Talent/category';
    END IF;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'Selected Social Experience service was not found'; END IF;
  IF v_service.approval_status IS DISTINCT FROM 'approved' OR v_service.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Selected Social Experience service is not approved and active';
  END IF;
  NEW.service_id := v_service.id;
  IF NEW.service_title_snapshot IS NULL THEN
    SELECT ac.title INTO v_category_title FROM public.activity_categories ac WHERE ac.id = v_service.activity_category_id;
    NEW.service_title_snapshot := COALESCE(NULLIF(BTRIM(v_service.custom_title), ''), v_category_title);
  END IF;
  IF NEW.service_description_snapshot IS NULL THEN NEW.service_description_snapshot := v_service.custom_description; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_activity_category_booking_mode()
RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
DECLARE v_online BOOLEAN; v_offline BOOLEAN;
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN RETURN NEW; END IF;
  SELECT ac.is_online_available, ac.is_offline_available INTO v_online, v_offline
  FROM public.activity_categories ac WHERE ac.id = NEW.activity_category_id AND ac.is_active = TRUE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kategori aktivitas tidak tersedia'; END IF;
  IF NEW.booking_mode = 'online' AND NOT v_online THEN RAISE EXCEPTION 'Kategori aktivitas ini tidak menyediakan layanan online'; END IF;
  IF NEW.booking_mode = 'offline' AND NOT v_offline THEN RAISE EXCEPTION 'Kategori aktivitas ini tidak menyediakan layanan offline'; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_booking_session_start_window()
RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN RETURN NEW; END IF;
  IF NEW.status = 'in_progress'::public.booking_status_type AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF now() < NEW.start_time - interval '15 minutes' THEN RAISE EXCEPTION 'Sesi hanya dapat dimulai maksimal 15 menit sebelum jadwal booking.'; END IF;
    IF now() >= NEW.end_time THEN RAISE EXCEPTION 'Waktu booking telah berakhir. Sesi tidak dapat dimulai.'; END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_talent_booking_acceptance_window()
RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN RETURN NEW; END IF;
  IF NEW.status = 'confirmed_by_talent'::public.booking_status_type
     AND OLD.status = 'paid_held_in_escrow'::public.booking_status_type
     AND NEW.status IS DISTINCT FROM OLD.status AND NEW.start_time <= NOW() THEN
    RAISE EXCEPTION 'Waktu sesi sudah dimulai atau terlewat. Booking perlu ditangani melalui laporan insiden/Admin.';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_talent_booking_accepting_flag()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_accepting_bookings boolean;
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN RETURN NEW; END IF;
  SELECT tp.is_accepting_bookings INTO v_accepting_bookings FROM public.talent_profiles tp WHERE tp.id = NEW.talent_id FOR SHARE;
  IF NOT FOUND OR v_accepting_bookings IS NOT TRUE THEN RAISE EXCEPTION 'Talent sedang tidak menerima booking.'; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_talent_booking_availability()
RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
DECLARE
  v_timezone text; v_start_local TIMESTAMP; v_end_local TIMESTAMP;
  v_has_any_schedule BOOLEAN; v_has_specific_schedule BOOLEAN;
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN RETURN NEW; END IF;
  SELECT public.indonesia_timezone_for_city(tp.city) INTO v_timezone FROM public.talent_profiles tp WHERE tp.id = NEW.talent_id;
  IF v_timezone IS NULL THEN RAISE EXCEPTION 'Lokasi layanan Talent belum memiliki zona waktu Indonesia yang valid.'; END IF;
  v_start_local := NEW.start_time AT TIME ZONE v_timezone; v_end_local := NEW.end_time AT TIME ZONE v_timezone;
  IF v_start_local::DATE <> v_end_local::DATE THEN RAISE EXCEPTION 'Booking tidak dapat melewati tengah malam karena jadwal Talent menggunakan slot harian.'; END IF;
  SELECT EXISTS (SELECT 1 FROM public.talent_availability ta WHERE ta.talent_id = NEW.talent_id) INTO v_has_any_schedule;
  IF NOT v_has_any_schedule THEN RAISE EXCEPTION 'Talent belum mengatur jadwal ketersediaan.'; END IF;
  SELECT EXISTS (SELECT 1 FROM public.talent_availability ta WHERE ta.talent_id = NEW.talent_id AND ta.specific_date = v_start_local::DATE) INTO v_has_specific_schedule;
  IF v_has_specific_schedule THEN
    IF EXISTS (SELECT 1 FROM public.talent_availability ta WHERE ta.talent_id = NEW.talent_id AND ta.specific_date = v_start_local::DATE AND ta.is_available IS FALSE AND v_start_local::TIME < ta.end_time AND v_end_local::TIME > ta.start_time) THEN
      RAISE EXCEPTION 'Talent menandai waktu ini tidak tersedia.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.talent_availability ta WHERE ta.talent_id = NEW.talent_id AND ta.specific_date = v_start_local::DATE AND ta.is_available IS TRUE AND ta.start_time <= v_start_local::TIME AND ta.end_time >= v_end_local::TIME) THEN
      RAISE EXCEPTION 'Waktu booking berada di luar jadwal khusus Talent.';
    END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM public.talent_availability ta WHERE ta.talent_id = NEW.talent_id AND ta.specific_date IS NULL AND ta.day_of_week = EXTRACT(DOW FROM v_start_local)::INTEGER AND ta.is_available IS FALSE AND v_start_local::TIME < ta.end_time AND v_end_local::TIME > ta.start_time) THEN
      RAISE EXCEPTION 'Talent menandai waktu rutin ini tidak tersedia.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.talent_availability ta WHERE ta.talent_id = NEW.talent_id AND ta.specific_date IS NULL AND ta.day_of_week = EXTRACT(DOW FROM v_start_local)::INTEGER AND ta.is_available IS TRUE AND ta.start_time <= v_start_local::TIME AND ta.end_time >= v_end_local::TIME) THEN
      RAISE EXCEPTION 'Waktu booking berada di luar jadwal rutin Talent.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_talent_minimum_booking_hours()
RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
DECLARE v_minimum_hours INTEGER;
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN RETURN NEW; END IF;
  SELECT tp.minimum_booking_hours INTO v_minimum_hours FROM public.talent_profiles tp WHERE tp.id = NEW.talent_id;
  IF FOUND AND NEW.duration_hours < COALESCE(v_minimum_hours, 1) THEN
    RAISE EXCEPTION 'Minimal durasi pemesanan Talent ini adalah % jam', COALESCE(v_minimum_hours, 1);
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_booking_talent_service_mode()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_service_mode TEXT;
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN RETURN NEW; END IF;
  IF NEW.booking_mode NOT IN ('online'::public.booking_mode_type, 'offline'::public.booking_mode_type) THEN RAISE EXCEPTION 'Mode pemesanan tidak valid'; END IF;
  IF TG_OP = 'UPDATE' AND OLD.talent_id IS NOT NULL AND NEW.talent_id IS NULL THEN RETURN NEW; END IF;
  SELECT tp.service_mode INTO v_service_mode FROM public.talent_profiles tp WHERE tp.id = NEW.talent_id;
  IF NOT FOUND OR v_service_mode IS NULL THEN RAISE EXCEPTION 'Profil Talent atau mode layanan belum tersedia'; END IF;
  IF NEW.booking_mode = 'online'::public.booking_mode_type AND v_service_mode NOT IN ('Online Only', 'Offline & Online') THEN RAISE EXCEPTION 'Talent ini tidak menerima pemesanan Online'; END IF;
  IF NEW.booking_mode = 'offline'::public.booking_mode_type AND v_service_mode NOT IN ('Offline Only', 'Offline & Online') THEN RAISE EXCEPTION 'Talent ini tidak menerima pemesanan Offline'; END IF;
  RETURN NEW;
END;
$function$;