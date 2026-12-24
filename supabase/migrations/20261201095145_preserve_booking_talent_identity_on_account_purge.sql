ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS talent_name_snapshot varchar;

UPDATE public.bookings b
SET talent_name_snapshot = tp.display_name
FROM public.talent_profiles tp
WHERE tp.id = b.talent_id
  AND b.talent_name_snapshot IS NULL;

CREATE OR REPLACE FUNCTION public.assign_booking_talent_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.talent_name_snapshot IS NULL AND NEW.talent_id IS NOT NULL THEN
    SELECT tp.display_name INTO NEW.talent_name_snapshot
    FROM public.talent_profiles tp
    WHERE tp.id = NEW.talent_id;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_assign_booking_talent_snapshot ON public.bookings;
CREATE TRIGGER trg_assign_booking_talent_snapshot
BEFORE INSERT ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.assign_booking_talent_snapshot();

ALTER TABLE public.bookings ALTER COLUMN talent_id DROP NOT NULL;
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_talent_id_fkey;
ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_talent_id_fkey
  FOREIGN KEY (talent_id) REFERENCES public.talent_profiles(id)
  ON DELETE SET NULL;
