-- Contract checks for retry-safe Talent service onboarding and server-side NIK validation.
-- Run after a complete migration replay on a disposable local Supabase database.

DO $talent_onboarding_retry_contract$
DECLARE
  v_services_fn text;
  v_services_fn_normalized text;
  v_identity_guard text;
  v_trigger_exists boolean;
BEGIN
  v_services_fn := pg_get_functiondef(
    'public.request_talent_services(character varying[],bigint)'::regprocedure
  );

  IF position('auth.uid()' IN lower(v_services_fn)) = 0
     OR position('public.users' IN lower(v_services_fn)) = 0
     OR position('public.talent_profiles' IN lower(v_services_fn)) = 0
     OR position('for update' IN lower(v_services_fn)) = 0
     OR position('pg_advisory_xact_lock' IN lower(v_services_fn)) = 0
     OR position('v_existing.approval_status' IN lower(v_services_fn)) = 0
     OR position('v_existing.id' IN lower(v_services_fn)) = 0
     OR position('public.request_talent_service' IN lower(v_services_fn)) = 0 THEN
    RAISE EXCEPTION 'FAIL: service onboarding RPC contract mismatch. auth.uid=% users=% profiles=% lock=% advisory_lock=% existing_status=% existing_id=% single_rpc=%',
      position('auth.uid()' IN lower(v_services_fn)) > 0,
      position('public.users' IN lower(v_services_fn)) > 0,
      position('public.talent_profiles' IN lower(v_services_fn)) > 0,
      position('for update' IN lower(v_services_fn)) > 0,
      position('pg_advisory_xact_lock' IN lower(v_services_fn)) > 0,
      position('v_existing.approval_status' IN lower(v_services_fn)) > 0,
      position('v_existing.id' IN lower(v_services_fn)) > 0,
      position('public.request_talent_service' IN lower(v_services_fn)) > 0;
  END IF;

  -- Assert executable branch behavior, not explanatory comments: later security
  -- hardening migrations compact this function while preserving the same logic.
  v_services_fn_normalized := regexp_replace(lower(v_services_fn), '\\s+', '', 'g');

  IF position('ifv_existing.approval_status=''rejected''then' IN v_services_fn_normalized) = 0
     OR position('elsev_id:=v_existing.id;endif;' IN v_services_fn_normalized) = 0 THEN
    RAISE EXCEPTION 'FAIL: retry behavior must re-submit rejected services and preserve existing pending/approved/Admin-disabled rows';
  END IF;

  IF NOT has_function_privilege(
    'authenticated',
    'public.request_talent_services(character varying[],bigint)',
    'EXECUTE'
  ) OR has_function_privilege(
    'anon',
    'public.request_talent_services(character varying[],bigint)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'FAIL: service onboarding RPC grants are too broad or missing';
  END IF;

  v_identity_guard := pg_get_functiondef(
    'public.guard_ktp_verified_requires_valid_identity()'::regprocedure
  );

  IF position('new.ktp_number' IN lower(v_identity_guard)) = 0
     OR position('^[0-9]{16}' IN v_identity_guard) = 0
     OR position('char_length(new.ktp_number)' IN lower(v_identity_guard)) = 0
     OR position('new.ktp_storage_path' IN lower(v_identity_guard)) = 0
     OR position('new.selfie_storage_path' IN lower(v_identity_guard)) = 0
     OR position('storage.objects' IN lower(v_identity_guard)) = 0 THEN
    RAISE EXCEPTION 'FAIL: identity verification guard must enforce a 16-digit NIK and owner-matched KTP/selfie objects';
  END IF;

  IF position('new.ktp_number is distinct from old.ktp_number' IN lower(v_identity_guard)) = 0
     OR position('new.full_legal_name is distinct from old.full_legal_name' IN lower(v_identity_guard)) = 0
     OR position('new.date_of_birth is distinct from old.date_of_birth' IN lower(v_identity_guard)) = 0 THEN
    RAISE EXCEPTION 'FAIL: changing verified legal identity fields must trigger revalidation';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_trigger t
    WHERE t.tgrelid = 'public.user_identities'::regclass
      AND t.tgfoid = 'public.guard_ktp_verified_requires_valid_identity()'::regprocedure
      AND NOT t.tgisinternal
  ) INTO v_trigger_exists;

  IF NOT v_trigger_exists THEN
    RAISE EXCEPTION 'FAIL: identity verification guard trigger is missing';
  END IF;

  RAISE NOTICE 'PASS: Talent service submissions are retry-safe without reactivating Admin-disabled rows; verified identity requires a 16-digit NIK and valid private KTP/selfie objects';
END;
$talent_onboarding_retry_contract$;
