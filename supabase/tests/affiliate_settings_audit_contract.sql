-- Contract for auditability of Affiliate commission configuration changes.
DO $$
DECLARE
  v_function oid;
  v_def text;
BEGIN
  SELECT p.oid INTO v_function
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'private'
    AND p.proname = 'audit_affiliate_settings_changes'
    AND p.prorettype = 'pg_catalog.trigger'::regtype;

  IF v_function IS NULL THEN
    RAISE EXCEPTION 'Affiliate settings audit trigger function is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    WHERE t.tgrelid = 'public.affiliate_settings'::regclass
      AND t.tgname = 'trg_audit_affiliate_settings_changes'
      AND NOT t.tgisinternal
  ) THEN
    RAISE EXCEPTION 'Affiliate settings audit trigger is missing';
  END IF;

  SELECT pg_get_functiondef(v_function) INTO v_def;
  IF position('admin_audit_logs' IN v_def) = 0
     OR position('commission_percent' IN v_def) = 0
     OR position('is_enabled' IN v_def) = 0
     OR position('auth.uid()' IN v_def) = 0
     OR position('SECURITY DEFINER' IN upper(v_def)) = 0 THEN
    RAISE EXCEPTION 'Affiliate settings audit function does not meet the audit contract';
  END IF;

  IF has_function_privilege(
       'authenticated',
       'private.audit_affiliate_settings_changes()',
       'EXECUTE'
     )
     OR has_function_privilege(
       'anon',
       'private.audit_affiliate_settings_changes()',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'Affiliate audit trigger function must not be directly executable by client roles';
  END IF;
END
$$;

SELECT 'affiliate_settings_audit_contract: PASS' AS result;
