-- New referral relationships require both participants to remain active.
-- Historical relationships and earned rewards are intentionally preserved.
DO $test$
DECLARE
  v_apply text;
  v_validate text;
  v_trigger_count integer;
BEGIN
  IF to_regprocedure('public.apply_talent_referral_code(text)') IS NULL
     OR to_regprocedure('public.validate_referral_relationship()') IS NULL THEN
    RAISE EXCEPTION 'Referral application or relationship validation function is missing';
  END IF;

  v_apply := pg_get_functiondef('public.apply_talent_referral_code(text)'::regprocedure);
  v_validate := pg_get_functiondef('public.validate_referral_relationship()'::regprocedure);

  IF v_apply NOT ILIKE '%private.is_current_user_active()%'
     OR v_apply NOT ILIKE '%u.account_status::text = ''active''%'
     OR v_apply NOT ILIKE '%u.deleted_at IS NULL%' THEN
    RAISE EXCEPTION 'Applying a referral code must require an active caller and an active, non-anonymized referrer';
  END IF;

  IF v_validate NOT ILIKE '%NEW.referee_talent_id%'
     OR v_validate NOT ILIKE '%u.account_status::text = ''active''%'
     OR v_validate NOT ILIKE '%u.deleted_at IS NULL%'
     OR v_validate NOT ILIKE '%NEW.referral_code_used%' THEN
    RAISE EXCEPTION 'Referral INSERT trigger must validate the active referee and resolve an active, non-anonymized referrer';
  END IF;

  IF v_validate NOT ILIKE '%NEW.referrer_id := v_referrer_user_id%'
     OR v_validate NOT ILIKE '%Self-referral dilarang%'
     OR v_validate NOT ILIKE '%has_admin_permission(''finance'')%' THEN
    RAISE EXCEPTION 'Referral trigger must preserve referrer identity, self-referral prevention, and finance-only UPDATE authorization';
  END IF;

  SELECT count(*) INTO v_trigger_count
  FROM pg_trigger t
  WHERE t.tgrelid = 'public.referral_relationships'::regclass
    AND t.tgfoid = 'public.validate_referral_relationship()'::regprocedure
    AND NOT t.tgisinternal;

  IF v_trigger_count = 0 THEN
    RAISE EXCEPTION 'Referral relationship validation trigger is not attached to referral_relationships';
  END IF;

  RAISE NOTICE 'PASS: new referral relationships require active, non-anonymized participants; existing relationships are not rewritten';
END;
$test$;
