-- Consolidate public and authenticated Talent profile SELECT policies.
-- Public profiles are visible after identity/profile approval even when the
-- Talent has not published an active service. Professional providers retain
-- their separate approved-listing visibility.
BEGIN;

GRANT EXECUTE ON FUNCTION private.is_talent_profile_publicly_visible(uuid)
  TO anon, authenticated;

DROP POLICY IF EXISTS talent_profiles_select_public_anon
  ON public.talent_profiles;
DROP POLICY IF EXISTS talent_profiles_professional_service_public_read
  ON public.talent_profiles;
CREATE POLICY talent_profiles_select_public_anon
  ON public.talent_profiles
  FOR SELECT TO anon
  USING (
    private.is_talent_profile_publicly_visible(id)
    OR (
      private.is_professional_talent_publicly_visible(id)
      AND EXISTS (
        SELECT 1
        FROM public.professional_talent_services pts
        WHERE pts.provider_id = talent_profiles.id
          AND pts.approval_status = 'approved'
          AND pts.is_active = true
      )
    )
  );

DROP POLICY IF EXISTS talent_profiles_select_authenticated
  ON public.talent_profiles;
DROP POLICY IF EXISTS talent_profiles_super_admin_review_read
  ON public.talent_profiles;
CREATE POLICY talent_profiles_select_authenticated
  ON public.talent_profiles
  FOR SELECT TO authenticated
  USING (
    private.is_talent_profile_publicly_visible(id)
    OR (
      private.is_professional_talent_publicly_visible(id)
      AND EXISTS (
        SELECT 1
        FROM public.professional_talent_services pts
        WHERE pts.provider_id = talent_profiles.id
          AND pts.approval_status = 'approved'
          AND pts.is_active = true
      )
    )
    OR (SELECT auth.uid()) = id
    OR (SELECT public.has_admin_permission('talent'::text))
    OR (SELECT public.is_super_admin())
  );

COMMIT;
