CREATE OR REPLACE FUNCTION public.enforce_approved_talent_service_for_booking()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  -- Preserve historical bookings when a Talent profile is intentionally purged.
  IF OLD.talent_id IS NOT NULL AND NEW.talent_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.talent_services ts
    JOIN public.activity_categories ac ON ac.id = ts.activity_category_id
    WHERE ts.talent_id = NEW.talent_id
      AND ts.activity_category_id = NEW.activity_category_id
      AND ts.approval_status = 'approved'
      AND ts.is_active = TRUE
      AND ac.is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Layanan Talent belum disetujui atau sedang tidak aktif';
  END IF;
  RETURN NEW;
END;
$function$;
