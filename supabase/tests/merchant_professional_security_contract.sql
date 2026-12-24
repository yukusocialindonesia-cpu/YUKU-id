-- Read-only multi-profile contract: Merchant tenancy and Professional Provider review.
DO $multi_profile_contract$
DECLARE
  v_name TEXT;
  v_qual TEXT;
  v_check TEXT;
  v_def TEXT;
BEGIN
  FOREACH v_name IN ARRAY ARRAY[
    'merchant_businesses','merchant_memberships','merchant_locations',
    'merchant_business_review_history','merchant_membership_history',
    'merchant_offers','merchant_offer_history',
    'professional_provider_profiles','professional_service_applications',
    'professional_service_application_status_history',
    'professional_service_categories','professional_service_subcategories',
    'professional_talent_services'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=v_name AND c.relrowsecurity
    ) THEN
      RAISE EXCEPTION 'Merchant/Professional table missing or RLS disabled: %', v_name;
    END IF;
  END LOOP;

  IF to_regprocedure('public.create_merchant_business(text,text,text,text,text)') IS NULL
     OR to_regprocedure('public.invite_merchant_member_by_email(uuid,text,text)') IS NULL
     OR to_regprocedure('public.accept_merchant_invitation(uuid)') IS NULL
     OR to_regprocedure('public.revoke_merchant_business_member(uuid,uuid)') IS NULL
     OR to_regprocedure('public.get_merchant_business_members(uuid)') IS NULL
     OR to_regprocedure('public.save_merchant_offer(uuid,uuid,text,text,text,timestamp with time zone,timestamp with time zone,text,integer,text,text)') IS NULL
     OR to_regprocedure('public.submit_merchant_offer_for_review(uuid)') IS NULL
     OR to_regprocedure('public.admin_review_merchant_business(uuid,text,text)') IS NULL
     OR to_regprocedure('public.admin_review_merchant_offer(uuid,text,text)') IS NULL
     OR to_regprocedure('public.admin_review_professional_service_application(uuid,text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'A required Merchant or Professional workflow RPC is missing';
  END IF;

  -- Browser-facing write/review endpoints must be authenticated-only and pinned SECURITY DEFINER.
  FOREACH v_name IN ARRAY ARRAY[
    'create_merchant_business(text,text,text,text,text)',
    'invite_merchant_member_by_email(uuid,text,text)',
    'accept_merchant_invitation(uuid)',
    'revoke_merchant_business_member(uuid,uuid)',
    'get_merchant_business_members(uuid)',
    'submit_merchant_offer_for_review(uuid)',
    'admin_review_merchant_business(uuid,text,text)',
    'admin_review_merchant_offer(uuid,text,text)',
    'admin_review_professional_service_application(uuid,text,text,text)'
  ] LOOP
    IF has_function_privilege('anon','public.'||v_name,'EXECUTE')
       OR NOT has_function_privilege('authenticated','public.'||v_name,'EXECUTE') THEN
      RAISE EXCEPTION 'Merchant/Professional RPC grant mismatch: %',v_name;
    END IF;
    SELECT pg_get_functiondef(to_regprocedure('public.'||v_name)) INTO v_def;
    IF position('SECURITY DEFINER' IN upper(v_def))=0
       OR position('search_path' IN lower(v_def))=0 THEN
      RAISE EXCEPTION 'RPC must be SECURITY DEFINER with a pinned search_path: %',v_name;
    END IF;
  END LOOP;

  SELECT qual INTO v_qual FROM pg_policies
  WHERE schemaname='public' AND tablename='merchant_businesses'
    AND policyname='merchant_businesses_public_or_member_read';
  IF v_qual IS NULL OR position('approved' IN lower(v_qual))=0
     OR position('has_merchant_business_access' IN lower(v_qual))=0 THEN
    RAISE EXCEPTION 'Public Merchant business reads must require approval or scoped membership';
  END IF;

  SELECT qual INTO v_qual FROM pg_policies
  WHERE schemaname='public' AND tablename='merchant_offers'
    AND policyname='merchant_offers_public_or_member_read';
  IF v_qual IS NULL OR position('approved' IN lower(v_qual))=0
     OR position('starts_at' IN lower(v_qual))=0
     OR position('has_merchant_business_access' IN lower(v_qual))=0 THEN
    RAISE EXCEPTION 'Public Merchant offers must be approved, in-date, and business-scoped';
  END IF;

  SELECT qual INTO v_qual FROM pg_policies
  WHERE schemaname='public' AND tablename='merchant_memberships'
    AND policyname='merchant_memberships_self_or_admin_read';
  IF v_qual IS NULL OR position('user_id' IN lower(v_qual))=0
     OR position('auth.uid' IN lower(v_qual))=0 THEN
    RAISE EXCEPTION 'Raw Merchant membership reads must be limited to the current member or Merchant Admin';
  END IF;

  -- The single policy must retain public listing visibility plus owner and Admin access.
  SELECT qual INTO v_qual FROM pg_policies
  WHERE schemaname='public' AND tablename='professional_talent_services'
    AND policyname='professional_talent_services_select';
  IF v_qual IS NULL OR position('approved' IN lower(v_qual))=0
     OR position('is_active' IN lower(v_qual))=0
     OR position('professional_provider_has_public_listing' IN lower(v_qual))=0
     OR position('provider_id' IN lower(v_qual))=0
     OR position('auth.uid' IN lower(v_qual))=0
     OR position('has_admin_permission' IN lower(v_qual))=0
     OR NOT EXISTS (
       SELECT 1 FROM pg_policies
       WHERE schemaname='public' AND tablename='professional_talent_services'
         AND policyname='professional_talent_services_select'
         AND roles @> ARRAY['anon','authenticated']::name[]
     )
     OR EXISTS (
       SELECT 1 FROM pg_policies
       WHERE schemaname='public' AND tablename='professional_talent_services'
         AND policyname IN (
           'professional_talent_services_public_read',
           'professional_talent_services_owner_read',
           'professional_talent_services_admin_read'
         )
     ) THEN
    RAISE EXCEPTION 'Professional services must preserve public, owner, and admin visibility in one consolidated policy';
  END IF;

  SELECT with_check INTO v_check FROM pg_policies
  WHERE schemaname='public' AND tablename='professional_service_applications'
    AND policyname='professional_service_applications_owner_insert';
  IF v_check IS NULL OR position('auth.uid' IN lower(v_check))=0
     OR position('is_verified_18' IN lower(v_check))=0
     OR position('ktp_verification_status' IN lower(v_check))=0
     OR position('is_profile_complete' IN lower(v_check))=0
     OR position('pending' IN lower(v_check))=0 THEN
    RAISE EXCEPTION 'Professional application insert must require active verified adult, KTP, complete provider profile, and pending state';
  END IF;

  SELECT qual,with_check INTO v_qual,v_check FROM pg_policies
  WHERE schemaname='public' AND tablename='professional_service_applications'
    AND policyname='professional_service_applications_owner_revision_update';
  IF v_qual IS NULL OR v_check IS NULL
     OR position('needs_revision' IN lower(v_qual))=0
     OR position('pending' IN lower(v_check))=0
     OR position('reviewed_by' IN lower(v_check))=0 THEN
    RAISE EXCEPTION 'Professional application revisions must start from needs_revision and reset review fields';
  END IF;
END;
$multi_profile_contract$;
