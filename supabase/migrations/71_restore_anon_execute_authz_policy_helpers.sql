-- Keep public RLS policies usable for anonymous read requests.
-- Both wrappers are SECURITY DEFINER and derive authorization only from auth.uid().
-- For anon requests auth.uid() is NULL, so both helpers return false.
GRANT EXECUTE ON FUNCTION public.has_admin_permission(text) TO anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO anon;
