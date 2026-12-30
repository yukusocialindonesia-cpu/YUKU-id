-- Contract checks for narrow Talent profile and Professional proof permissions.
DO $contract$
DECLARE
  v_policy text;
  v_helper oid;
BEGIN
  IF NOT has_column_privilege('authenticated', 'public.talent_profiles', 'minimum_booking_hours', 'UPDATE') THEN
    RAISE EXCEPTION 'Talent cannot update the minimum_booking_hours profile setting';
  END IF;

  IF has_table_privilege('authenticated', 'public.professional_project_order_payments', 'SELECT') THEN
    RAISE EXCEPTION 'Authenticated users must not receive direct SELECT on Professional payment rows';
  END IF;

  v_helper := to_regprocedure('private.can_delete_unreferenced_professional_project_payment_proof(text)');
  IF v_helper IS NULL THEN
    RAISE EXCEPTION 'Private Professional proof ownership helper is missing';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_helper) THEN
    RAISE EXCEPTION 'Professional proof helper must use its restricted definer context';
  END IF;
  IF NOT has_function_privilege('authenticated', v_helper, 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated Storage policy cannot execute the private proof helper';
  END IF;

  SELECT pg_get_expr(pol.polqual, pol.polrelid)
    INTO v_policy
  FROM pg_policy pol
  WHERE pol.polrelid = 'storage.objects'::regclass
    AND pol.polname = 'professional_project_payment_proof_owner_delete_unreferenced';
  IF v_policy IS NULL OR position('can_delete_unreferenced_professional_project_payment_proof' IN v_policy) = 0 THEN
    RAISE EXCEPTION 'Professional proof delete policy does not use the restricted ownership helper';
  END IF;
END;
$contract$;
