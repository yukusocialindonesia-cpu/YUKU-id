-- Scope site-branding writes to Super Admin after the clean-replay
-- foundation migration creates the table and baseline policies.
ALTER POLICY site_branding_admin_insert
  ON public.site_branding
  WITH CHECK (public.is_super_admin());

ALTER POLICY site_branding_admin_update
  ON public.site_branding
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());
