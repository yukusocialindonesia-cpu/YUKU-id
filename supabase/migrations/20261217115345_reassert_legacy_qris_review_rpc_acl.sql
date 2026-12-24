-- Reassert least-privilege for both legacy QRIS Admin RPCs after historical
-- migrations that may restore authenticated EXECUTE grants.
-- Clean timestamped migration replay does not include the retired numeric
-- 999_final_replay_security_policy_scope.sql. Recreate the supported Finance
-- wrappers here so a clean database has the same callable API as Production.
CREATE OR REPLACE FUNCTION public.admin_update_qris_settings_finance(
  p_is_active BOOLEAN,
  p_image_path TEXT,
  p_merchant_name TEXT DEFAULT NULL,
  p_merchant_identifier TEXT DEFAULT NULL,
  p_instructions TEXT DEFAULT NULL
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: izin Finance diperlukan.';
  END IF;
  RETURN public.admin_update_qris_settings(
    p_is_active, p_image_path, p_merchant_name, p_merchant_identifier, p_instructions
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_review_qris_payment_finance(
  p_submission_id UUID,
  p_approve BOOLEAN,
  p_admin_notes TEXT,
  p_transfer_reference TEXT DEFAULT NULL,
  p_customer_message TEXT DEFAULT NULL
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: izin Finance diperlukan.';
  END IF;
  RETURN public.admin_review_qris_payment(
    p_submission_id, p_approve, p_admin_notes, p_transfer_reference, p_customer_message
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_qris_settings_finance(BOOLEAN, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_qris_settings_finance(BOOLEAN, TEXT, TEXT, TEXT, TEXT)
  TO authenticated;
REVOKE ALL ON FUNCTION public.admin_review_qris_payment_finance(UUID, BOOLEAN, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_qris_payment_finance(UUID, BOOLEAN, TEXT, TEXT, TEXT)
  TO authenticated;

-- The wrappers above are the only supported authenticated QRIS Admin entry
-- points. Legacy SECURITY DEFINER implementations remain internal.
REVOKE ALL ON FUNCTION public.admin_update_qris_settings(BOOLEAN, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_review_qris_payment(UUID, BOOLEAN, TEXT, TEXT, TEXT)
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
       'public.admin_review_qris_payment(uuid,boolean,text,text,text)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'authenticated',
       'public.admin_review_qris_payment(uuid,boolean,text,text,text)',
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
       'public.admin_review_qris_payment_finance(uuid,boolean,text,text,text)',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'Supported Finance QRIS RPC wrapper is not executable';
  END IF;
END
$$;

COMMENT ON FUNCTION public.admin_update_qris_settings(BOOLEAN, TEXT, TEXT, TEXT, TEXT) IS
  'Internal legacy QRIS settings implementation. Direct client execution is revoked; authenticated Finance users must call admin_update_qris_settings_finance.';
COMMENT ON FUNCTION public.admin_review_qris_payment(UUID, BOOLEAN, TEXT, TEXT, TEXT) IS
  'Internal legacy QRIS review implementation. Direct client execution is revoked; authenticated Finance users must call admin_review_qris_payment_finance.';
