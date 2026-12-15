-- Reassert least-privilege after numeric legacy migrations are replayed.
-- Numeric migration 28 recreates/grants these legacy Admin RPCs after the
-- timestamped QRIS foundation on clean timestamp-first replay. The supported
-- Finance wrappers remain the only authenticated entry points.
REVOKE ALL ON FUNCTION public.admin_update_qris_settings(BOOLEAN, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_review_qris_payment(UUID, BOOLEAN, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF has_function_privilege('authenticated',
       'public.admin_update_qris_settings(boolean,text,text,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.admin_review_qris_payment(uuid,boolean,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Legacy QRIS Admin RPC execution remains granted';
  END IF;
END
$$;
