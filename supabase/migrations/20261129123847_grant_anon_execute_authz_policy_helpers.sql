-- These SECURITY DEFINER wrappers only evaluate the current request's auth.uid().
-- Anonymous requests resolve to false; authenticated policies already depend on them.
GRANT EXECUTE ON FUNCTION public.has_admin_permission(text) TO anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO anon;
