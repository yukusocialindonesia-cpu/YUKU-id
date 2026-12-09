-- Merge public listing visibility and owner/admin visibility into one
-- SELECT policy. The OR expression preserves the union of the previous
-- permissive policies for anon and authenticated callers.
DROP POLICY IF EXISTS professional_provider_profiles_public_read ON public.professional_provider_profiles;
DROP POLICY IF EXISTS professional_provider_profiles_owner_read ON public.professional_provider_profiles;
CREATE POLICY professional_provider_profiles_public_read
ON public.professional_provider_profiles
FOR SELECT
TO anon, authenticated
USING (
  private.professional_provider_has_public_listing(user_id)
  OR user_id = (SELECT auth.uid())
  OR public.is_super_admin()
  OR public.has_admin_permission('talent')
);
