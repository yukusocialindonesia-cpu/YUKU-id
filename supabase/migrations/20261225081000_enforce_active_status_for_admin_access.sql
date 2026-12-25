CREATE OR REPLACE FUNCTION private.is_active_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT p_user_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM private.admin_accounts aa
      JOIN public.users u ON u.id = aa.user_id
      WHERE aa.user_id = p_user_id
        AND aa.is_active IS TRUE
        AND u.role = 'admin'::public.user_role_type
        AND u.account_status = 'active'
        AND u.deleted_at IS NULL
    );
$function$;

COMMENT ON FUNCTION private.is_active_admin(uuid) IS
  'Returns true only for an enabled Admin/Super Admin whose public account is active and not deleted.';
