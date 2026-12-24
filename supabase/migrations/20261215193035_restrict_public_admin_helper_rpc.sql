-- These helper RPCs expose only the caller's own admin state. Anonymous
-- callers have no authenticated identity and do not need either endpoint.
-- Preserve authenticated access for existing admin UI and SECURITY DEFINER
-- callers (function owner remains privileged).
REVOKE EXECUTE ON FUNCTION public.has_admin_permission(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_admin_permission(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;
