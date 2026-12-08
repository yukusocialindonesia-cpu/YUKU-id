-- Account deletion is one-at-a-time. Keep only a minimal recovery guard for interrupted single-account cleanup.
CREATE OR REPLACE FUNCTION public.has_pending_customer_talent_account_cleanup()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_audit_logs l
    WHERE l.action_type = 'customer_talent_account_database_purged'
      AND COALESCE((l.new_data->>'auth_cleanup_complete')::boolean, false) = false
  );
$function$;

REVOKE ALL ON FUNCTION public.has_pending_customer_talent_account_cleanup() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_pending_customer_talent_account_cleanup() TO service_role;

DROP FUNCTION IF EXISTS public.purge_bulk_customer_talent_accounts(uuid, uuid[]);
DROP FUNCTION IF EXISTS public.get_bulk_customer_talent_cleanup_plan();
