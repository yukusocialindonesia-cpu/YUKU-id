-- Restore booking-kind isolation in the legacy Activity service snapshot trigger.
-- This does not enable Professional booking creation or payment.
-- Professional rows must be populated only by the dedicated, future RPC.
BEGIN;

CREATE OR REPLACE FUNCTION public.assign_booking_service_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_service public.talent_services%ROWTYPE;
  v_category_title TEXT;
  v_requested_service_id UUID;
  v_matching_service_count INTEGER;
BEGIN
  -- Professional listings use their own taxonomy and immutable snapshots.
  -- Never query talent_services or activity_categories for these rows.
  IF NEW.booking_kind = 'professional_service' THEN
    RETURN NEW;
  END IF;

  v_requested_service_id := NULLIF(pg_catalog.current_setting('yuku.booking_service_id', TRUE), '')::UUID;

  IF NEW.service_id IS NULL AND v_requested_service_id IS NOT NULL THEN
    NEW.service_id := v_requested_service_id;
  END IF;

  IF NEW.service_id IS NULL THEN
    SELECT pg_catalog.count(*)::INTEGER
      INTO v_matching_service_count
      FROM public.talent_services ts
     WHERE ts.talent_id = NEW.talent_id
       AND ts.activity_category_id = NEW.activity_category_id
       AND ts.approval_status = 'approved'
       AND ts.is_active IS TRUE;

    IF v_matching_service_count = 0 THEN
      RAISE EXCEPTION 'Tidak ada layanan aktif yang disetujui pada kategori ini';
    ELSIF v_matching_service_count > 1 THEN
      RAISE EXCEPTION 'Kategori ini memiliki beberapa layanan. Gunakan aplikasi YUKU versi terbaru untuk memilih layanan yang tepat.';
    END IF;

    SELECT ts.* INTO v_service
      FROM public.talent_services ts
     WHERE ts.talent_id = NEW.talent_id
       AND ts.activity_category_id = NEW.activity_category_id
       AND ts.approval_status = 'approved'
       AND ts.is_active IS TRUE
     FOR SHARE;
  ELSE
    SELECT ts.* INTO v_service
      FROM public.talent_services ts
     WHERE ts.id = NEW.service_id
     FOR SHARE;

    IF FOUND AND (
      v_service.talent_id IS DISTINCT FROM NEW.talent_id
      OR v_service.activity_category_id IS DISTINCT FROM NEW.activity_category_id
    ) THEN
      RAISE EXCEPTION 'Selected service does not belong to this Talent/category';
    END IF;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected Social Experience service was not found';
  END IF;

  IF v_service.approval_status IS DISTINCT FROM 'approved'
     OR v_service.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Selected Social Experience service is not approved and active';
  END IF;

  NEW.service_id := v_service.id;

  IF NEW.service_title_snapshot IS NULL THEN
    SELECT ac.title INTO v_category_title
      FROM public.activity_categories ac
     WHERE ac.id = v_service.activity_category_id;

    NEW.service_title_snapshot := COALESCE(
      NULLIF(BTRIM(v_service.custom_title), ''),
      v_category_title
    );
  END IF;

  IF NEW.service_description_snapshot IS NULL THEN
    NEW.service_description_snapshot := v_service.custom_description;
  END IF;

  RETURN NEW;
END;
$function$;

COMMIT;
