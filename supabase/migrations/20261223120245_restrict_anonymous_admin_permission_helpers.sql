-- Restrict admin authorization helper RPCs to signed-in clients.
-- Keep authenticated access for the Admin UI; anonymous access is unnecessary.
-- The public talent-visibility and media-read RPCs are intentionally unchanged.
REVOKE EXECUTE ON FUNCTION public.has_admin_permission(text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_super_admin() FROM anon;
