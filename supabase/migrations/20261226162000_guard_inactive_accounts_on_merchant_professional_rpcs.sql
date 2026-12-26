-- Extend inactive-account protection to Merchant, Talent service and
-- Professional workflow mutations that did not already enforce account status.
DO $migration$
DECLARE
  v record;
  v_def text;
  v_new text;
  v_names text[] := ARRAY[
    'add_merchant_location',
    'apply_talent_referral_code',
    'revoke_merchant_business_member',
    'save_merchant_offer',
    'set_my_talent_booking_availability',
    'submit_merchant_business_for_review',
    'submit_merchant_offer_for_review',
    'submit_professional_project_deliverable',
    'update_merchant_business_profile',
    'update_merchant_location',
    'update_own_talent_service',
    'withdraw_professional_quote_request'
  ];
BEGIN
  FOR v IN
    SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname=ANY(v_names)
      AND p.prosecdef AND p.prokind='f'
  LOOP
    v_def := pg_get_functiondef(v.oid);
    IF position('private.is_current_user_active()' IN v_def)>0
       OR position('account_status' IN v_def)>0 THEN CONTINUE; END IF;
    v_new := regexp_replace(v_def,'BEGIN[[:space:]]*',
      E'BEGIN\n  IF NOT private.is_current_user_active() THEN\n    RAISE EXCEPTION ''Akun tidak aktif.'' USING ERRCODE = ''42501'';\n  END IF;\n','i');
    IF v_new=v_def THEN RAISE EXCEPTION 'Guard gagal: %.%',v.proname,v.args; END IF;
    EXECUTE v_new;
  END LOOP;
END
$migration$;

DO $verify$
DECLARE v_name text;
BEGIN
  FOREACH v_name IN ARRAY ARRAY[
    'add_merchant_location','apply_talent_referral_code','revoke_merchant_business_member',
    'save_merchant_offer','set_my_talent_booking_availability','submit_merchant_business_for_review',
    'submit_merchant_offer_for_review','submit_professional_project_deliverable',
    'update_merchant_business_profile','update_merchant_location','update_own_talent_service',
    'withdraw_professional_quote_request'
  ] LOOP
    IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname=v_name AND p.prosecdef
        AND position('private.is_current_user_active()' IN pg_get_functiondef(p.oid))=0
        AND position('account_status' IN p.prosrc)=0) THEN
      RAISE EXCEPTION 'Verifikasi guard gagal untuk %',v_name;
    END IF;
  END LOOP;
END
$verify$;
