-- Registration identity and onboarding authorization contract.
-- Run after a complete migration replay on a disposable local Supabase database.

DO $registration_identity_contract$
DECLARE
  v_column record;
  v_constraint text;
  v_signup_fn text;
  v_guard_fn text;
  v_talent_fn text;
  v_trigger_enabled boolean;
BEGIN
  SELECT column_default, is_nullable
    INTO v_column
  FROM information_schema.columns
  WHERE table_schema='public'
    AND table_name='users'
    AND column_name='registration_type';

  IF NOT FOUND OR v_column.is_nullable <> 'NO'
     OR position('legacy' IN coalesce(v_column.column_default,'')) = 0 THEN
    RAISE EXCEPTION 'registration_type must exist, be NOT NULL, and default to legacy';
  END IF;

  SELECT pg_get_constraintdef(oid)
    INTO v_constraint
  FROM pg_constraint
  WHERE conrelid='public.users'::regclass
    AND conname='users_registration_type_check'
    AND convalidated;

  IF v_constraint IS NULL
     OR position('customer' IN v_constraint)=0
     OR position('talent' IN v_constraint)=0
     OR position('professional_provider' IN v_constraint)=0
     OR position('merchant_partner' IN v_constraint)=0
     OR position('legacy' IN v_constraint)=0 THEN
    RAISE EXCEPTION 'registration_type must have a validated five-value allowlist';
  END IF;

  v_signup_fn := pg_get_functiondef('public.handle_new_user()'::regprocedure);
  IF position('onboarding_intent' IN lower(v_signup_fn))=0
     OR position('professional_provider' IN v_signup_fn)=0
     OR position('merchant_partner' IN v_signup_fn)=0
     OR position('talent' IN v_signup_fn)=0
     OR position('customer' IN v_signup_fn)=0
     OR position('''customer''::public.user_role_type' IN lower(v_signup_fn))=0
     OR position('''admin''' IN lower(v_signup_fn))>0 THEN
    RAISE EXCEPTION 'Signup trigger must map only four public intents and always initialize the internal role as Customer';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM pg_trigger t
    WHERE t.tgrelid='auth.users'::regclass
      AND t.tgname='trg_on_auth_user_created'
      AND t.tgfoid='public.handle_new_user()'::regprocedure
      AND NOT t.tgisinternal
      AND t.tgenabled='O'
  ) INTO v_trigger_enabled;

  IF NOT v_trigger_enabled THEN
    RAISE EXCEPTION 'Auth signup trigger is missing or disabled';
  END IF;

  v_guard_fn := pg_get_functiondef('public.prevent_user_security_column_tampering()'::regprocedure);
  IF position('registration_type' IN lower(v_guard_fn))=0
     OR position('v_self_service_talent_upgrade' IN lower(v_guard_fn))=0
     OR position('auth.uid()' IN lower(v_guard_fn))=0 THEN
    RAISE EXCEPTION 'User security trigger must protect registration identity and retain the narrow self-service Talent exception';
  END IF;

  -- The authenticated browser role must not be able to update users directly.
  -- Talent promotion is performed by the narrowly scoped SECURITY DEFINER RPC.
  IF has_table_privilege('authenticated','public.users','UPDATE') THEN
    RAISE EXCEPTION 'Authenticated users unexpectedly have direct UPDATE on public.users';
  END IF;

  v_talent_fn := pg_get_functiondef('public.become_talent()'::regprocedure);
  IF position('auth.uid()' IN lower(v_talent_fn))=0
     OR position('for update' IN lower(v_talent_fn))=0
     OR position('''customer''::public.user_role_type' IN lower(v_talent_fn))=0
     OR position('''talent''::public.user_role_type' IN lower(v_talent_fn))=0
     OR NOT has_function_privilege('authenticated','public.become_talent()','EXECUTE')
     OR has_function_privilege('anon','public.become_talent()','EXECUTE') THEN
    RAISE EXCEPTION 'Talent promotion RPC must lock and promote only the authenticated caller; anon must not execute it';
  END IF;

  IF has_function_privilege('anon','public.create_merchant_business(text,text,text,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.create_merchant_business(text,text,text,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Merchant business creation RPC must be authenticated-only';
  END IF;

  RAISE NOTICE 'PASS: registration identity, four public intents, Admin exclusion, protected user role, Talent promotion RPC, and Merchant RPC grants';
END;
$registration_identity_contract$;
