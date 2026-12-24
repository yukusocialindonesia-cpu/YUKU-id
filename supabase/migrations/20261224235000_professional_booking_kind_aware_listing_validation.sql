-- Professional listing eligibility branch for the shared bookings table.
-- This is a compatibility slice only: Activity validation is retained verbatim and
-- Professional creation/payment remain blocked by the separate fail-closed guard.
BEGIN;

-- Protect every server-owned Professional listing and pricing snapshot from mutation.
CREATE OR REPLACE FUNCTION public.guard_professional_provider_snapshot_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF OLD.booking_kind = 'professional_service'
     AND (
       NEW.booking_kind IS DISTINCT FROM OLD.booking_kind
       OR        NEW.professional_talent_service_id
         IS DISTINCT FROM OLD.professional_talent_service_id
       OR NEW.professional_provider_user_id_snapshot
         IS DISTINCT FROM OLD.professional_provider_user_id_snapshot
       OR NEW.professional_category_id_snapshot
         IS DISTINCT FROM OLD.professional_category_id_snapshot
       OR NEW.professional_subcategory_id_snapshot
         IS DISTINCT FROM OLD.professional_subcategory_id_snapshot
       OR NEW.professional_service_title_snapshot
         IS DISTINCT FROM OLD.professional_service_title_snapshot
       OR NEW.professional_pricing_unit_snapshot
         IS DISTINCT FROM OLD.professional_pricing_unit_snapshot
       OR NEW.professional_quantity_snapshot
         IS DISTINCT FROM OLD.professional_quantity_snapshot
       OR NEW.professional_unit_rate_snapshot
         IS DISTINCT FROM OLD.professional_unit_rate_snapshot
       OR NEW.professional_delivery_mode_snapshot
         IS DISTINCT FROM OLD.professional_delivery_mode_snapshot
     ) THEN
    RAISE EXCEPTION
      'Snapshot layanan, penyedia, dan harga booking profesional tidak dapat diubah.'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_professional_provider_snapshot_immutable
  ON public.bookings;

CREATE TRIGGER trg_guard_professional_provider_snapshot_immutable
BEFORE UPDATE OF
  booking_kind,
  professional_talent_service_id,
  professional_provider_user_id_snapshot,
  professional_category_id_snapshot,
  professional_subcategory_id_snapshot,
  professional_service_title_snapshot,
  professional_pricing_unit_snapshot,
  professional_quantity_snapshot,
  professional_unit_rate_snapshot,
  professional_delivery_mode_snapshot
ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.guard_professional_provider_snapshot_immutable();

-- Keep this migration independently replayable from main. These immutable
-- taxonomy snapshots were previously proposed on a separate draft branch.
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS professional_category_id_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_subcategory_id_snapshot text;

CREATE OR REPLACE FUNCTION public.enforce_approved_talent_service_for_booking()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_provider_id uuid;
  v_subcategory_id text;
  v_category_id text;
  v_delivery_modes text[];
BEGIN
  -- Preserve historical Activity bookings when a Talent profile is intentionally purged.
  IF TG_OP = 'UPDATE'
     AND OLD.booking_kind = 'activity'
     AND OLD.talent_id IS NOT NULL
     AND NEW.talent_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.booking_kind = 'professional_service' THEN
    SELECT
      pts.provider_id,
      pts.subcategory_id,
      sc.category_id,
      pts.delivery_modes
    INTO
      v_provider_id,
      v_subcategory_id,
      v_category_id,
      v_delivery_modes
    FROM public.professional_talent_services pts
    JOIN public.professional_service_subcategories sc
      ON sc.id = pts.subcategory_id
    JOIN public.professional_service_categories c
      ON c.id = sc.category_id
    JOIN public.professional_provider_profiles pp
      ON pp.user_id = pts.provider_id
    JOIN public.users u
      ON u.id = pp.user_id
    WHERE pts.id = NEW.professional_talent_service_id
      AND pts.approval_status = 'approved'
      AND pts.is_active IS TRUE
      AND sc.is_active IS TRUE
      AND c.is_active IS TRUE
      AND pp.review_status = 'approved'
      AND pp.is_profile_complete IS TRUE
      AND u.account_status = 'active'::public.account_status_type
    FOR SHARE OF pts, sc, c, pp, u;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'Layanan profesional tidak tersedia, belum disetujui, atau akun penyedia tidak memenuhi syarat.'
        USING ERRCODE = '55000';
    END IF;

    IF NEW.professional_provider_user_id_snapshot IS DISTINCT FROM v_provider_id
       OR NEW.professional_subcategory_id_snapshot IS DISTINCT FROM v_subcategory_id
       OR NEW.professional_category_id_snapshot IS DISTINCT FROM v_category_id THEN
      RAISE EXCEPTION
        'Snapshot penyedia atau kategori jasa profesional tidak cocok dengan listing yang dipilih.'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.professional_delivery_mode_snapshot IS NULL
       OR NOT (v_delivery_modes @> ARRAY[NEW.professional_delivery_mode_snapshot]::text[]) THEN
      RAISE EXCEPTION
        'Metode layanan tidak tersedia pada listing profesional ini.'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  -- Preserve the established Activity eligibility rule unchanged.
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

REVOKE ALL ON FUNCTION public.enforce_approved_talent_service_for_booking()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_approved_talent_service_for_booking
  ON public.bookings;

CREATE TRIGGER trg_enforce_approved_talent_service_for_booking
BEFORE INSERT OR UPDATE OF
  talent_id,
  activity_category_id,
  booking_kind,
  professional_talent_service_id,
  professional_provider_user_id_snapshot,
  professional_subcategory_id_snapshot,
  professional_category_id_snapshot,
  professional_delivery_mode_snapshot
ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.enforce_approved_talent_service_for_booking();

COMMENT ON FUNCTION public.enforce_approved_talent_service_for_booking() IS
  'Validates approved Activity services using the legacy rule and Professional listings against their independent provider/category snapshot. Professional booking creation remains fail-closed until the shared lifecycle is released.';

COMMIT;
