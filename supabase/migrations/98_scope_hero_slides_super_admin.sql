-- Apply Super Admin-only hero slide policy scope after legacy migration 38
-- creates the table and baseline policies. Numeric legacy migrations replay
-- after timestamped migrations in a clean local database.
ALTER POLICY hero_slides_admin_delete
  ON public.hero_slides
  USING (public.is_super_admin());

ALTER POLICY hero_slides_admin_insert
  ON public.hero_slides
  WITH CHECK (public.is_super_admin());

ALTER POLICY hero_slides_admin_update
  ON public.hero_slides
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

ALTER POLICY hero_slides_select_public
  ON public.hero_slides
  USING (is_active OR public.is_super_admin());
