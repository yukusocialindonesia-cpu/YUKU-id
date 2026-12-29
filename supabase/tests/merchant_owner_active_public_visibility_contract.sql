-- Public Merchant listings and assets must disappear when the owner is inactive.
-- Existing authorized member and Merchant Admin access remains intact.
DO $test$
DECLARE
  v_helper text;
  v_qual text;
  v_policy_name text;
  v_table_name text;
  v_required_tables text[] := ARRAY[
    'merchant_businesses',
    'merchant_locations',
    'merchant_offers'
  ];
BEGIN
  IF to_regprocedure('private.is_merchant_business_owner_active(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Merchant owner-active helper is missing';
  END IF;

  v_helper := pg_get_functiondef('private.is_merchant_business_owner_active(uuid)'::regprocedure);
  IF v_helper NOT ILIKE '%public.merchant_businesses%'
     OR v_helper NOT ILIKE '%public.users%'
     OR v_helper NOT ILIKE '%owner_user_id%'
     OR v_helper NOT ILIKE '%account_status::text = ''active''%'
     OR v_helper NOT ILIKE '%deleted_at IS NULL%'
     OR v_helper NOT ILIKE '%SECURITY DEFINER%'
     OR v_helper NOT ILIKE '%search_path%' THEN
    RAISE EXCEPTION 'Merchant owner-active helper must verify active, non-anonymized owner with a pinned SECURITY DEFINER search_path';
  END IF;

  FOREACH v_table_name IN ARRAY v_required_tables LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = v_table_name AND c.relrowsecurity
    ) THEN
      RAISE EXCEPTION 'Required Merchant table missing or RLS disabled: %', v_table_name;
    END IF;
  END LOOP;

  FOREACH v_policy_name IN ARRAY ARRAY[
    'merchant_businesses_public_or_member_read',
    'merchant_locations_public_or_member_read',
    'merchant_offers_public_or_member_read'
  ] LOOP
    SELECT qual INTO v_qual
    FROM pg_policies
    WHERE schemaname = 'public'
      AND policyname = v_policy_name;

    IF v_qual IS NULL
       OR v_qual NOT ILIKE '%private.is_merchant_business_owner_active%'
       OR v_qual NOT ILIKE '%private.has_merchant_business_access%'
       OR v_qual NOT ILIKE '%private.is_merchant_admin%' THEN
      RAISE EXCEPTION 'Merchant policy % must guard public visibility by owner status while preserving member/Admin access', v_policy_name;
    END IF;
  END LOOP;

  IF to_regclass('public.merchant_media') IS NOT NULL THEN
    SELECT qual INTO v_qual
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'merchant_media'
      AND policyname = 'merchant_media_public_or_member_read';

    IF v_qual IS NULL
       OR v_qual NOT ILIKE '%private.is_merchant_business_owner_active%'
       OR v_qual NOT ILIKE '%private.has_merchant_business_access%'
       OR v_qual NOT ILIKE '%private.is_merchant_admin%' THEN
      RAISE EXCEPTION 'Merchant media table policy must guard owner status and preserve member/Admin access';
    END IF;
  END IF;

  SELECT qual INTO v_qual
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname = 'merchant_media_storage_public_approved_read';

  IF v_qual IS NULL
     OR v_qual NOT ILIKE '%private.is_merchant_business_owner_active%'
     OR v_qual NOT ILIKE '%merchant-media%'
     OR v_qual NOT ILIKE '%merchant_media mm%'
     OR v_qual NOT ILIKE '%merchant_businesses mb%'
     OR v_qual NOT ILIKE '%storage_path%' THEN
    RAISE EXCEPTION 'Public Merchant Storage policy must enforce owner-active visibility for direct media object reads';
  END IF;

  RAISE NOTICE 'PASS: Merchant listings, media rows and public Storage reads are owner-status guarded; authorized member/Admin paths remain available';
END;
$test$;
