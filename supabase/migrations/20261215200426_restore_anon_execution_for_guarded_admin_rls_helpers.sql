-- Restore public RLS evaluation without granting any admin capability to anonymous users.
--
-- Several SELECT policies that intentionally apply to PUBLIC/anon evaluate these
-- boolean authorization predicates as part of their row filters. Revoking EXECUTE
-- on the predicates makes otherwise-public SELECTs fail with SQLSTATE 42501
-- before the RLS expression can return false for an anonymous caller.
--
-- Both wrappers delegate to private SECURITY DEFINER predicates. The private
-- implementation requires a non-NULL auth.uid() and an active admin account,
-- so anon callers receive false and cannot gain an admin permission.
GRANT EXECUTE ON FUNCTION public.has_admin_permission(text) TO anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO anon;
