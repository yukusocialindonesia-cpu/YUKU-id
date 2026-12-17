-- Reassert the QRIS legacy RPC restriction after historical migrations that
-- may restore authenticated EXECUTE on the legacy function.
--
-- The supported Finance wrapper remains executable by authenticated users and
-- performs its own has_admin_permission('finance') authorization check before
-- invoking this SECURITY DEFINER function as its owner.
REVOKE ALL ON FUNCTION public.admin_review_qris_payment(UUID, BOOLEAN, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF has_function_privilege(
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
       'public.admin_review_qris_payment_finance(uuid,boolean,text,text)',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'Supported Finance QRIS review wrapper is not executable';
  END IF;
END
$$;

COMMENT ON FUNCTION public.admin_review_qris_payment(UUID, BOOLEAN, TEXT, TEXT) IS
  'Internal legacy QRIS review implementation. Direct client execution is revoked; authenticated Finance users must call admin_review_qris_payment_finance.';
