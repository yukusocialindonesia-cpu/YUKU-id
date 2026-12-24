-- Record every Admin Finance change to the Affiliate commission configuration.
-- The actor is derived from auth.uid() for browser sessions; trusted backend
-- changes must explicitly set updated_by so the audit record is attributable.
CREATE OR REPLACE FUNCTION private.audit_affiliate_settings_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid;
BEGIN
  IF OLD.commission_percent IS NOT DISTINCT FROM NEW.commission_percent
     AND OLD.is_enabled IS NOT DISTINCT FROM NEW.is_enabled THEN
    RETURN NEW;
  END IF;

  v_actor := auth.uid();
  IF v_actor IS NOT NULL THEN
    -- Never trust a client-supplied actor ID for authenticated changes.
    NEW.updated_by := v_actor;
  ELSE
    -- Trusted backend/service-role changes must provide an attributable user.
    v_actor := NEW.updated_by;
  END IF;

  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Perubahan pengaturan Affiliate harus memiliki identitas Admin yang dapat diaudit.';
  END IF;

  INSERT INTO public.admin_audit_logs (
    admin_user_id,
    action_type,
    target_table,
    target_id,
    old_data,
    new_data,
    created_at
  ) VALUES (
    v_actor,
    'affiliate_settings_updated',
    'affiliate_settings',
    NEW.id::text,
    jsonb_build_object(
      'commission_percent', OLD.commission_percent,
      'is_enabled', OLD.is_enabled
    ),
    jsonb_build_object(
      'commission_percent', NEW.commission_percent,
      'is_enabled', NEW.is_enabled
    ),
    now()
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.audit_affiliate_settings_changes()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_audit_affiliate_settings_changes
  ON public.affiliate_settings;

CREATE TRIGGER trg_audit_affiliate_settings_changes
BEFORE UPDATE OF commission_percent, is_enabled
ON public.affiliate_settings
FOR EACH ROW
EXECUTE FUNCTION private.audit_affiliate_settings_changes();

COMMENT ON FUNCTION private.audit_affiliate_settings_changes() IS
'Writes old/new Affiliate configuration to admin_audit_logs. Authenticated actor is derived from auth.uid(); trusted backend updates must provide updated_by.';
