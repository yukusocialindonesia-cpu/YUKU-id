-- Allow each activity category to support Online, Offline, or both.
ALTER TABLE public.activity_categories
  ADD COLUMN IF NOT EXISTS is_offline_available BOOLEAN NOT NULL DEFAULT TRUE;

-- Preserve the intended online-only category while existing in-person categories remain offline.
UPDATE public.activity_categories
SET is_offline_available = FALSE
WHERE is_online_available = TRUE
  AND id = 'ngobrol-online';

-- Guard against categories that accidentally expose no booking mode.
ALTER TABLE public.activity_categories
  DROP CONSTRAINT IF EXISTS activity_categories_at_least_one_mode_check;
ALTER TABLE public.activity_categories
  ADD CONSTRAINT activity_categories_at_least_one_mode_check
  CHECK (is_online_available = TRUE OR is_offline_available = TRUE);

-- Enforce the category's allowed booking mode at the database boundary as well.
CREATE OR REPLACE FUNCTION public.enforce_activity_category_booking_mode()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_online BOOLEAN;
  v_offline BOOLEAN;
BEGIN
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

DROP TRIGGER IF EXISTS trg_enforce_activity_category_booking_mode ON public.bookings;
CREATE TRIGGER trg_enforce_activity_category_booking_mode
BEFORE INSERT OR UPDATE OF activity_category_id, booking_mode
ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.enforce_activity_category_booking_mode();


-- The Super Admin category manager creates categories and edits their metadata/status.
-- Public and authenticated users keep the existing read-only policies.
DROP POLICY IF EXISTS activity_categories_super_admin_insert ON public.activity_categories;
CREATE POLICY activity_categories_super_admin_insert
ON public.activity_categories
FOR INSERT
TO authenticated
WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS activity_categories_super_admin_update ON public.activity_categories;
CREATE POLICY activity_categories_super_admin_update
ON public.activity_categories
FOR UPDATE
TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());
