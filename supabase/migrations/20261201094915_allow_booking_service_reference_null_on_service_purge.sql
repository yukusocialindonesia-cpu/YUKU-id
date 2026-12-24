CREATE OR REPLACE FUNCTION public.prevent_booking_service_identity_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF (NEW.service_id IS DISTINCT FROM OLD.service_id
      AND NOT (OLD.service_id IS NOT NULL AND NEW.service_id IS NULL))
     OR NEW.service_title_snapshot IS DISTINCT FROM OLD.service_title_snapshot
     OR NEW.service_description_snapshot IS DISTINCT FROM OLD.service_description_snapshot THEN
    RAISE EXCEPTION 'Booking service identity snapshots are immutable';
  END IF;
  RETURN NEW;
END;
$function$;
