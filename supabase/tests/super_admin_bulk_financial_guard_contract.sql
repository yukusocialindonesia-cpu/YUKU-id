-- Verify that account cleanup cannot erase a referral/financial relationship.
-- Runs in a disposable local Supabase transaction and always rolls back.
BEGIN;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';

DO $test$
DECLARE
  v_admin_id uuid := gen_random_uuid();
  v_customer_id uuid := gen_random_uuid();
  v_talent_id uuid := gen_random_uuid();
  v_blocked boolean := false;
BEGIN
  INSERT INTO auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES
    (v_admin_id, 'authenticated', 'authenticated', 'bulk-guard-admin-' || v_admin_id || '@example.test', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
    (v_customer_id, 'authenticated', 'authenticated', 'bulk-guard-customer-' || v_customer_id || '@example.test', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
    (v_talent_id, 'authenticated', 'authenticated', 'bulk-guard-talent-' || v_talent_id || '@example.test', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now());

  UPDATE public.users
  SET role = 'admin'::public.user_role_type, account_status = 'active'::public.account_status_type
  WHERE id = v_admin_id;
  INSERT INTO private.admin_accounts(user_id, admin_level, is_active)
  VALUES (v_admin_id, 'super_admin', true);

  UPDATE public.users
  SET role = 'customer'::public.user_role_type, account_status = 'active'::public.account_status_type
  WHERE id = v_customer_id;
  UPDATE public.users
  SET role = 'talent'::public.user_role_type, account_status = 'active'::public.account_status_type
  WHERE id = v_talent_id;

  INSERT INTO public.customer_profiles(id, display_name, city, gender)
  VALUES (v_customer_id, 'Cleanup Guard Customer', 'Bogor', 'Pria'::public.gender_type)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.talent_profiles(
    id, display_name, avatar_url, city, gender, headline, bio,
    hourly_rate, referral_code
  ) VALUES (
    v_talent_id, 'Cleanup Guard Talent', 'https://example.test/avatar.png',
    'Bogor', 'Pria'::public.gender_type, 'Test Talent', 'Disposable test profile',
    100000, 'CG' || substr(replace(v_talent_id::text, '-', ''), 1, 12)
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.referral_relationships(
    referrer_id, referee_talent_id, referral_code_used, is_active
  ) VALUES (
    v_customer_id, v_talent_id,
    'CG' || substr(replace(v_talent_id::text, '-', ''), 1, 12),
    true
  );

  BEGIN
    PERFORM public.purge_bulk_customer_talent_accounts(v_admin_id, ARRAY[v_customer_id]);
  EXCEPTION WHEN check_violation THEN
    v_blocked := position('Pembersihan diblokir:' IN SQLERRM) > 0;
  END;

  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL: cleanup did not block an account with referral history';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = v_customer_id AND role = 'customer') THEN
    RAISE EXCEPTION 'FAIL: Customer account was removed despite referral history';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.referral_relationships WHERE referrer_id = v_customer_id) THEN
    RAISE EXCEPTION 'FAIL: referral relationship was removed despite cleanup being blocked';
  END IF;

  RAISE NOTICE 'PASS: account cleanup preserves accounts with referral history';
END;
$test$;

ROLLBACK;
