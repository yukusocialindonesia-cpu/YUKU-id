DO $$
DECLARE
  v_def text;
BEGIN
  SELECT pg_get_functiondef(
    'public.notify_all_admins(character varying,text,public.notification_type,jsonb)'::regprocedure
  )
  INTO v_def;

  IF v_def NOT LIKE '%WHEN ''Kasus Pembatalan Menunggu Keputusan'' THEN ''finance''%' THEN
    RAISE EXCEPTION 'Cancellation case notification is not mapped to Finance permission';
  END IF;

  IF v_def NOT LIKE '%No Admin permission mapping for notification title:%' THEN
    RAISE EXCEPTION 'Unknown notification titles must continue to fail closed';
  END IF;

  IF v_def NOT LIKE '%private.is_super_admin(u.id)%'
     OR v_def NOT LIKE '%ap.permission_key = v_permission_key%' THEN
    RAISE EXCEPTION 'Scoped Admin and Super Admin recipient checks changed unexpectedly';
  END IF;
END;
$$;

SELECT 'admin_cancellation_notification_finance_contract: PASS' AS result;
