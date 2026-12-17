-- Reassert least-privilege for both legacy QRIS Admin RPCs after historical
-- migrations that may restore authenticated EXECUTE grants.
--
-- Finance must use the supported wrappers, which check has_admin_permission
-- before invoking the legacy SECURITY DEFINER implementations as their owner.
REVOKE ALL ON FUNCTION public.admin_update_qris_settings(BOOLEAN, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_review_qris_payment(UUID, BOOLEAN, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF has_function_privilege(
       'anon',
       'public.admin_update_qris_settings(boolean,text,text,text,text)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'authenticated',
       'public.admin_update_qris_settings(boolean,text,text,text,text)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'anon',
       'public.admin_review_qris_payment(uuid,boolean,text,text)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'authenticated',
       'public.admin_review_qris_payment(uuid,boolean,text,text)',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'Legacy QRIS Admin RPC remains directly executable';
  END IF;

  IF NOT has_function_privilege(
       'authenticated',
       'public.admin_update_qris_settings_finance(boolean,text,text,text,text)',
       'EXECUTE'
     )
     OR NOT has_function_privilege(
       'authenticated',
       'public.admin_review_qris_payment_finance(uuid,boolean,text,text)',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'Supported Finance QRIS RPC wrapper is not executable';
  END IF;
END
$$;

COMMENT ON FUNCTION public.admin_update_qris_settings(BOOLEAN, TEXT, TEXT, TEXT, TEXT) IS
  'Internal legacy QRIS settings implementation. Direct client execution is revoked; authenticated Finance users must call admin_update_qris_settings_finance.';
COMMENT ON FUNCTION public.admin_review_qris_payment(UUID, BOOLEAN, TEXT, TEXT) IS
  'Internal legacy QRIS review implementation. Direct client execution is revoked; authenticated Finance users must call admin_review_qris_payment_finance.';
