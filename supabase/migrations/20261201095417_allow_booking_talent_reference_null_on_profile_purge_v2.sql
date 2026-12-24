CREATE OR REPLACE FUNCTION public.enforce_booking_talent_service_mode()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_service_mode TEXT;
BEGIN
  IF NEW.booking_mode NOT IN (
    'online'::public.booking_mode_type,
    'offline'::public.booking_mode_type
  ) THEN
    RAISE EXCEPTION 'Mode pemesanan tidak valid';
  END IF;

  -- Keep historical booking snapshots when the Talent profile is purged.
  IF OLD.talent_id IS NOT NULL AND NEW.talent_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT tp.service_mode
  INTO v_service_mode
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
