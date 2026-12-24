-- Contract test for the versioned, permission-scoped Admin booking reader.
DO $$
DECLARE
  v_definition text;
  v_result text;
BEGIN
  IF to_regprocedure('public.get_admin_bookings()') IS NULL THEN
    RAISE EXCEPTION 'Legacy Admin booking RPC must remain available.';
  END IF;

  IF to_regprocedure('public.get_admin_bookings_v2()') IS NULL THEN
    RAISE EXCEPTION 'Kind-aware Admin booking RPC is missing.';
  END IF;

  SELECT pg_get_functiondef('public.get_admin_bookings_v2()'::regprocedure),
         pg_get_function_result('public.get_admin_bookings_v2()'::regprocedure)
    INTO v_definition, v_result;

  IF position('has_admin_permission(''booking'')' IN v_definition) = 0
     OR position('professional_provider_user_id_snapshot' IN v_definition) = 0
     OR position('professional_service_title_snapshot' IN v_definition) = 0
     OR position('professional_pricing_unit_snapshot' IN v_definition) = 0
     OR position('professional_quantity_snapshot' IN v_definition) = 0
     OR position('professional_delivery_mode_snapshot' IN v_definition) = 0
     OR position('SET search_path TO ''''' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Kind-aware Admin booking RPC is missing a required scope or snapshot guard.';
  END IF;

  IF position('gross_amount' IN v_result) > 0
     OR position('platform_fee_amount' IN v_result) > 0
     OR position('talent_gross_share' IN v_result) > 0 THEN
    RAISE EXCEPTION 'Booking-only Admin RPC must not expose financial amounts.';
  END IF;

  IF has_function_privilege('anon', 'public.get_admin_bookings_v2()', 'EXECUTE')
     OR has_function_privilege('public', 'public.get_admin_bookings_v2()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous/PUBLIC execution must be revoked.';
  END IF;

  IF NOT has_function_privilege('authenticated', 'public.get_admin_bookings_v2()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated must retain entry to the permission-checked RPC.';
  END IF;
END;
$$;
