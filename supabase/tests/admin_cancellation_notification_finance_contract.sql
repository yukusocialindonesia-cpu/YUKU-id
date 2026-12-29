DO $$
DECLARE
  v_def text;
  v_trigger_def text;
BEGIN
  SELECT pg_get_functiondef(
    'public.notify_all_admins(character varying,text,public.notification_type,jsonb)'::regprocedure
  )
  INTO v_def;

  IF v_def !~ 'WHEN ''Kasus Pembatalan Menunggu Keputusan''(::character varying)?[[:space:]]+THEN[[:space:]]+''finance''(::text)?' THEN
    RAISE EXCEPTION 'Cancellation case notification is not mapped to Finance permission';
  END IF;

  IF v_def NOT LIKE '%No Admin permission mapping for notification title:%' THEN
    RAISE EXCEPTION 'Unknown notification titles must continue to fail closed';
  END IF;

  IF v_def NOT LIKE '%private.is_super_admin(u.id)%'
     OR v_def NOT LIKE '%ap.permission_key = v_permission_key%' THEN
    RAISE EXCEPTION 'Scoped Admin and Super Admin recipient checks changed unexpectedly';
  END IF;

  SELECT pg_get_functiondef(
    'public.notify_customer_cancellation_case()'::regprocedure
  )
  INTO v_trigger_def;

  IF v_trigger_def NOT LIKE '%Kasus Pembatalan Menunggu Keputusan%'
     OR v_trigger_def NOT LIKE '%public.notify_all_admins%' THEN
    RAISE EXCEPTION 'Cancellation case trigger no longer routes the expected Admin notification';
  END IF;
END;
$$;

SELECT 'admin_cancellation_notification_finance_contract: PASS' AS result;
