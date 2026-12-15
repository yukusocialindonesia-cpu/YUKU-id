-- STAGE E: Customer/Talent KTP and selfie evidence SQL contract checks.
-- Read-only assertions for the complete identity evidence path and owner checks.

DO $stage_e_contract$
DECLARE
  v_owner_type TEXT;
  v_owner_id_type TEXT;
  v_protect TEXT;
  v_guard TEXT;
  v_delete_policy TEXT;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'user_identities'
      AND column_name = 'selfie_storage_path'
      AND data_type = 'text'
  ) THEN
    RAISE EXCEPTION 'STAGE E failed: user_identities.selfie_storage_path text column is missing.';
  END IF;

  SELECT data_type INTO v_owner_type
  FROM information_schema.columns
  WHERE table_schema = 'storage' AND table_name = 'objects' AND column_name = 'owner';

  SELECT data_type INTO v_owner_id_type
  FROM information_schema.columns
  WHERE table_schema = 'storage' AND table_name = 'objects' AND column_name = 'owner_id';

  IF v_owner_type <> 'uuid' OR v_owner_id_type <> 'text' THEN
    RAISE EXCEPTION 'STAGE E failed: unexpected Storage owner types (owner %, owner_id %).', v_owner_type, v_owner_id_type;
  END IF;

  SELECT pg_get_functiondef('public.protect_and_verify_user_identities()'::regprocedure)
    INTO v_protect;
  IF position('selfie_storage_path' IN lower(v_protect)) = 0
     OR position('v_has_required_evidence' IN lower(v_protect)) = 0
     OR position('v_user_role' IN lower(v_protect)) > 0 THEN
    RAISE EXCEPTION 'STAGE E failed: identity protection must require separate KTP/selfie evidence without trusting legacy primary role.';
  END IF;

  SELECT pg_get_functiondef('public.guard_ktp_verified_requires_valid_identity()'::regprocedure)
    INTO v_guard;
  IF position('selfie_storage_path' IN lower(v_guard)) = 0
     OR position('customer_profiles' IN lower(v_guard)) = 0
     OR position('v_has_customer_profile' IN lower(v_guard)) = 0
     OR position('o.owner = new.id' IN lower(v_guard)) = 0
     OR position('o.owner_id = new.id::text' IN lower(v_guard)) = 0 THEN
    RAISE EXCEPTION 'STAGE E failed: KTP is required for every account; selfie is required for Customer profiles, and any submitted selfie must be separately owned.';
  END IF;

  SELECT qual INTO v_delete_policy
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname = 'ktp_documents_owner_delete_unreferenced';

  IF v_delete_policy IS NULL
     OR position('exists' IN lower(v_delete_policy)) = 0
     OR position('user_identities' IN lower(v_delete_policy)) = 0 THEN
    RAISE EXCEPTION 'STAGE E failed: orphan-only Storage delete policy is missing or incomplete.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.user_identities'::regclass
      AND tgname = 'trg_require_complete_ktp_evidence'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'STAGE E failed: complete KTP evidence trigger is missing.';
  END IF;
END;
$stage_e_contract$;

-- The status-verification trigger must require an exact 16-digit NIK and
-- separate selfie evidence, independent of the legacy primary role.
DO $stage_e_verification$
DECLARE
  v_guard TEXT;
  v_sanction TEXT;
BEGIN
  v_guard := pg_get_functiondef(
    'public.require_complete_ktp_evidence_before_verification()'::regprocedure
  );
  IF position('customer_profiles' IN lower(v_guard)) = 0
     OR position('v_has_customer_profile' IN lower(v_guard)) = 0
     OR position('^[0-9]{16}

  v_sanction := pg_get_functiondef(
    'public.prevent_scoped_admin_sanction_override()'::regprocedure
  );
  IF position('suspended' IN lower(v_sanction)) = 0
     OR position('banned' IN lower(v_sanction)) = 0
     OR position('is_super_admin' IN lower(v_sanction)) = 0 THEN
    RAISE EXCEPTION 'Sanction guard must protect suspended/banned accounts from non-Super-Admin changes';
  END IF;
END;
$stage_e_verification$;
 IN v_guard) = 0
     OR position('char_length(new.ktp_number)' IN lower(v_guard)) = 0
     OR position('selfie_storage_path' IN lower(v_guard)) = 0 THEN
    RAISE EXCEPTION 'KTP evidence guard must validate exact 16-digit NIK for every account and require separate selfie evidence only for Customer profiles';
  END IF;

  v_sanction := pg_get_functiondef(
    'public.prevent_scoped_admin_sanction_override()'::regprocedure
  );
  IF position('suspended' IN lower(v_sanction)) = 0
     OR position('banned' IN lower(v_sanction)) = 0
     OR position('is_super_admin' IN lower(v_sanction)) = 0 THEN
    RAISE EXCEPTION 'Sanction guard must protect suspended/banned accounts from non-Super-Admin changes';
  END IF;
END;
$stage_e_verification$;
