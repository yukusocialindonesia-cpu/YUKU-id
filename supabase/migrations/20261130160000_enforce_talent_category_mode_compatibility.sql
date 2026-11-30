-- Prevent Talents from submitting services in categories their profile mode cannot deliver.
-- Enforce this in the database as well as filtering the Talent dashboard UI.

CREATE OR REPLACE FUNCTION public.enforce_talent_service_category_mode()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_service_mode TEXT;
  v_category_online BOOLEAN;
  v_category_offline BOOLEAN;
  v_category_active BOOLEAN;
BEGIN
  SELECT tp.service_mode
  INTO v_service_mode
  FROM public.talent_profiles tp
  WHERE tp.id = NEW.talent_id;

  IF NOT FOUND OR v_service_mode IS NULL THEN
    RAISE EXCEPTION 'Profil Talent atau mode layanan belum tersedia';
  END IF;

  SELECT ac.is_online_available, ac.is_offline_available, ac.is_active
  INTO v_category_online, v_category_offline, v_category_active
  FROM public.activity_categories ac
  WHERE ac.id = NEW.activity_category_id;

  IF NOT FOUND OR v_category_active IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Kategori layanan tidak tersedia';
  END IF;

  IF v_service_mode = 'Hanya Online' AND v_category_online IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Kategori ini tidak mendukung layanan Online sesuai mode profil Talent';
  ELSIF v_service_mode = 'Hanya Offline' AND v_category_offline IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Kategori ini tidak mendukung layanan Offline sesuai mode profil Talent';
  ELSIF v_service_mode = 'Offline & Online'
    AND v_category_online IS DISTINCT FROM TRUE
    AND v_category_offline IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Kategori ini belum mendukung mode layanan Talent';
  ELSIF v_service_mode NOT IN ('Hanya Online', 'Hanya Offline', 'Offline & Online') THEN
    RAISE EXCEPTION 'Mode layanan pada profil Talent tidak valid';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_enforce_talent_service_category_mode ON public.talent_services;
CREATE TRIGGER trg_enforce_talent_service_category_mode
BEFORE INSERT OR UPDATE OF talent_id, activity_category_id
ON public.talent_services
FOR EACH ROW
EXECUTE FUNCTION public.enforce_talent_service_category_mode();

REVOKE ALL ON FUNCTION public.enforce_talent_service_category_mode() FROM PUBLIC, anon, authenticated;
