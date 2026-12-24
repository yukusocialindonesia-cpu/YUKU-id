-- Regression contract: unauthorised callers must be rejected before the target
-- users row is read or locked, preventing an account-existence oracle.
DO $$
DECLARE
  v_definition text := pg_get_functiondef(
    'public.admin_review_ktp(uuid,ktp_status_type,text)'::regprocedure
  );
  v_talent_gate integer;
  v_support_gate integer;
  v_user_lookup integer;
BEGIN
  v_talent_gate := position(
    'public.has_admin_permission(''talent'')' IN v_definition
  );
  v_support_gate := position(
    'public.has_admin_permission(''support'')' IN v_definition
  );
  v_user_lookup := position('FROM public.users u' IN v_definition);

  IF v_talent_gate = 0 OR v_support_gate = 0 OR v_user_lookup = 0 THEN
    RAISE EXCEPTION 'KTP review capability gate or target lookup missing';
  END IF;

  IF greatest(v_talent_gate, v_support_gate) >= v_user_lookup THEN
    RAISE EXCEPTION 'KTP review target lookup occurs before capability checks';
  END IF;
END;
$$;
