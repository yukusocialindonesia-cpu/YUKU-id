-- GPS discovery hardening contract; safe on an empty disposable database.
DO $gps_discovery_contract$
DECLARE
  v_nearest_def text;
  v_toggle_def text;
  v_get_location_def text;
BEGIN
  v_nearest_def := pg_get_functiondef(
    'public.find_nearest_talents(double precision,double precision,integer)'::regprocedure
  );
  IF position('security definer' in lower(v_nearest_def)) = 0
     OR position('auth.uid()' in lower(v_nearest_def)) = 0
     OR position('customer_profiles' in lower(v_nearest_def)) = 0
     OR position('account_status' in lower(v_nearest_def)) = 0
     OR position('u.role::text = ''customer''' in lower(v_nearest_def)) > 0
     OR position('account_status' in lower(v_nearest_def)) = 0
     OR position('is_talent_profile_publicly_visible' in lower(v_nearest_def)) = 0
     OR position('is_accepting_bookings' in lower(v_nearest_def)) = 0
     OR position('approval_status' in lower(v_nearest_def)) = 0
     OR position('is_offline_available' in lower(v_nearest_def)) = 0
     OR position('updated_at' in lower(v_nearest_def)) = 0
     OR position('90 days' in lower(v_nearest_def)) = 0
     OR position('talent_gps_search_rate_limits' in lower(v_nearest_def)) = 0
     OR position('request_count' in lower(v_nearest_def)) = 0
     OR position('round(d.km::numeric * 2)' in lower(v_nearest_def)) = 0 THEN
    RAISE EXCEPTION 'FAIL: nearest Talent RPC is missing required eligibility, freshness, rate-limit, or coarse-distance protections';
  END IF;

  IF has_function_privilege(
       'anon', 'public.find_nearest_talents(double precision,double precision,integer)', 'EXECUTE'
     )
     OR NOT has_function_privilege(
       'authenticated', 'public.find_nearest_talents(double precision,double precision,integer)', 'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'FAIL: nearest Talent RPC grants must be authenticated-only';
  END IF;

  IF has_table_privilege('anon', 'private.talent_gps_search_rate_limits', 'SELECT')
     OR has_table_privilege('authenticated', 'private.talent_gps_search_rate_limits', 'SELECT')
     OR has_table_privilege('anon', 'private.talent_gps_search_rate_limits', 'INSERT')
     OR has_table_privilege('authenticated', 'private.talent_gps_search_rate_limits', 'INSERT') THEN
    RAISE EXCEPTION 'FAIL: GPS rate-limit counters must not be directly accessible through API roles';
  END IF;

  v_toggle_def := pg_get_functiondef(
    'public.set_talent_location_active(boolean)'::regprocedure
  );
  IF position('updated_at =' in lower(v_toggle_def)) > 0
     OR position('90 days' in lower(v_toggle_def)) = 0
     OR position('auth.uid()' in lower(v_toggle_def)) = 0 THEN
    RAISE EXCEPTION 'FAIL: GPS activation must be owner-scoped and must not refresh stale timestamps';
  END IF;

  v_get_location_def := pg_get_functiondef(
    'public.get_my_talent_service_location()'::regprocedure
  );
  IF position('auth.uid()' in lower(v_get_location_def)) = 0
     OR position('updated_at' in lower(v_get_location_def)) = 0
     OR has_function_privilege('anon', 'public.get_my_talent_service_location()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.get_my_talent_service_location()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: saved GPS details and freshness timestamp must be returned only to the owning authenticated Talent';
  END IF;

  RAISE NOTICE 'PASS: GPS discovery eligibility, privacy, rate-limit, freshness, and RPC grants contract';
END;
$gps_discovery_contract$;
