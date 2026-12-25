-- Remove the duplicate public read policy on site_branding.
-- site_branding_select_public remains the single SELECT policy for anon and authenticated.
-- Its predicate and role scope were verified identical to site_branding_read_all.
DROP POLICY IF EXISTS site_branding_read_all ON public.site_branding;
