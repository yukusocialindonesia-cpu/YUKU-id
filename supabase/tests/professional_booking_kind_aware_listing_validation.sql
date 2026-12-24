-- Contract test for the kind-aware listing eligibility trigger.
DO $test$
DECLARE
  v_definition text;
  v_function text;
  v_guard_function text;
BEGIN
  SELECT pg_get_triggerdef(t.oid)
    INTO v_definition
    FROM pg_trigger t
   WHERE t.tgrelid = 'public.bookings'::regclass
     AND t.tgname = 'trg_enforce_approved_talent_service_for_booking'
     AND NOT t.tgisinternal;

  IF v_definition IS NULL
     OR position('professional_talent_service_id' IN v_definition) = 0
     OR position('professional_provider_user_id_snapshot' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Professional listing identity changes are not covered by the eligibility trigger.';
  END IF;

  SELECT pg_get_functiondef('public.enforce_approved_talent_service_for_booking()'::regprocedure)
    INTO v_function;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    WHERE t.tgrelid = 'public.bookings'::regclass
      AND t.tgname = 'trg_guard_professional_provider_snapshot_immutable'
      AND NOT t.tgisinternal
      AND position('booking_kind' IN pg_get_triggerdef(t.oid)) > 0
      AND position('professional_talent_service_id' IN pg_get_triggerdef(t.oid)) > 0
      AND position('professional_category_id_snapshot' IN pg_get_triggerdef(t.oid)) > 0
      AND position('professional_subcategory_id_snapshot' IN pg_get_triggerdef(t.oid)) > 0
      AND position('professional_service_title_snapshot' IN pg_get_triggerdef(t.oid)) > 0
      AND position('professional_pricing_unit_snapshot' IN pg_get_triggerdef(t.oid)) > 0
      AND position('professional_quantity_snapshot' IN pg_get_triggerdef(t.oid)) > 0
      AND position('professional_unit_rate_snapshot' IN pg_get_triggerdef(t.oid)) > 0
      AND position('professional_delivery_mode_snapshot' IN pg_get_triggerdef(t.oid)) > 0
  ) THEN
    RAISE EXCEPTION 'Professional category snapshots must be covered by the immutable trigger.';
  END IF;

  SELECT pg_get_functiondef('public.guard_professional_provider_snapshot_immutable()'::regprocedure)
    INTO v_guard_function;

  IF position('NEW.booking_kind IS DISTINCT FROM OLD.booking_kind' IN v_guard_function) = 0
     OR position('NEW.professional_talent_service_id' IN v_guard_function) = 0
     OR position('NEW.professional_provider_user_id_snapshot' IN v_guard_function) = 0
     OR position('NEW.professional_category_id_snapshot' IN v_guard_function) = 0
     OR position('NEW.professional_subcategory_id_snapshot' IN v_guard_function) = 0
     OR position('NEW.professional_service_title_snapshot' IN v_guard_function) = 0
     OR position('NEW.professional_pricing_unit_snapshot' IN v_guard_function) = 0
     OR position('NEW.professional_quantity_snapshot' IN v_guard_function) = 0
     OR position('NEW.professional_unit_rate_snapshot' IN v_guard_function) = 0
     OR position('NEW.professional_delivery_mode_snapshot' IN v_guard_function) = 0 THEN
    RAISE EXCEPTION 'All Professional listing and pricing snapshots must be immutable after booking creation.';
  END IF;

  IF position('OLD.talent_id IS NOT NULL' IN v_function) = 0
     OR position('NEW.talent_id IS NULL' IN v_function) = 0 THEN
    RAISE EXCEPTION 'Historical Activity booking cleanup behavior must remain intact.';
  END IF;

  IF position('NEW.booking_kind = ''professional_service''' IN v_function) = 0
     OR position('public.professional_provider_profiles' IN v_function) = 0
     OR position('public.talent_services' IN v_function) = 0
     OR position('public.activity_categories' IN v_function) = 0 THEN
    RAISE EXCEPTION 'Eligibility function must contain both the Professional and unchanged Activity branches.';
  END IF;

  IF position('pts.approval_status = ''approved''' IN v_function) = 0
     OR position('pts.is_active IS TRUE' IN v_function) = 0
     OR position('pp.review_status = ''approved''' IN v_function) = 0
     OR position('pp.is_profile_complete IS TRUE' IN v_function) = 0
     OR position('u.account_status' IN v_function) = 0
     OR position('professional_delivery_mode_snapshot' IN v_function) = 0
     OR position('FOR SHARE OF pts, sc, c, pp, u' IN v_function) = 0 THEN
    RAISE EXCEPTION 'Professional listing approval, account, delivery-mode, and row-lock checks are incomplete.';
  END IF;

  IF position('NEW.professional_provider_user_id_snapshot IS DISTINCT FROM v_provider_id' IN v_function) = 0
     OR position('NEW.professional_subcategory_id_snapshot IS DISTINCT FROM v_subcategory_id' IN v_function) = 0
     OR position('NEW.professional_category_id_snapshot IS DISTINCT FROM v_category_id' IN v_function) = 0 THEN
    RAISE EXCEPTION 'Professional provider/category snapshots must match the selected listing.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
     WHERE tgrelid = 'public.bookings'::regclass
       AND tgname = 'trg_guard_professional_booking_creation_disabled'
       AND NOT tgisinternal
       AND tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Professional booking creation must remain fail-closed until lifecycle integration is complete.';
  END IF;
END;
$test$;
