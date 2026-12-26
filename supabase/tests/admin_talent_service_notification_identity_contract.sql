DO $$
DECLARE v_def text;
BEGIN
  SELECT pg_get_functiondef('public.notify_admin_talent_service_pending()'::regprocedure) INTO v_def;
  IF v_def NOT LIKE '%talent-service-pending:%' OR v_def NOT LIKE '%NEW.id::text%'
     OR v_def NOT LIKE '%talent_service_id%'
     OR v_def NOT LIKE '%pg_advisory_xact_lock%'
     OR v_def NOT LIKE '%event_key%' THEN
    RAISE EXCEPTION 'Stable Talent service notification identity contract failed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.talent_services'::regclass AND tgname='trg_notify_admin_talent_service_pending' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'Talent service notification trigger is missing';
  END IF;
END;
$$;
SELECT 'admin_talent_service_notification_identity_contract: PASS' AS result;
