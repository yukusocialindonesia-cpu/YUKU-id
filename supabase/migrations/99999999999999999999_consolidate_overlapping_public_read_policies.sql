-- Consolidate overlapping SELECT policies without changing row visibility.
-- Preserve anonymous Talent discovery, authenticated Talent administration,
-- Professional service listings, and Finance QRIS access.
BEGIN;

-- Professional services: anonymous visitors receive only public approved listings.
-- Signed-in users receive the same public listings plus their own rows and
-- the existing Talent/Super Admin administration scope.
DROP POLICY IF EXISTS professional_talent_services_public_read
  ON public.professional_talent_services;
CREATE POLICY professional_talent_services_public_read
  ON public.professional_talent_services
  FOR SELECT TO anon
  USING (
    approval_status = 'approved'
    AND is_active = true
    AND private.professional_provider_has_public_listing(provider_id)
    AND EXISTS (
      SELECT 1
      FROM public.professional_service_subcategories sc
      JOIN public.professional_service_categories c ON c.id = sc.category_id
      WHERE sc.id = professional_talent_services.subcategory_id
        AND sc.is_active = true
        AND c.is_active = true
        AND professional_talent_services.delivery_modes <@ sc.delivery_modes
    )
  );

DROP POLICY IF EXISTS professional_talent_services_authenticated_read
  ON public.professional_talent_services;
CREATE POLICY professional_talent_services_authenticated_read
  ON public.professional_talent_services
  FOR SELECT TO authenticated
  USING (
    (
      approval_status = 'approved'
      AND is_active = true
      AND private.professional_provider_has_public_listing(provider_id)
      AND EXISTS (
        SELECT 1
        FROM public.professional_service_subcategories sc
        JOIN public.professional_service_categories c ON c.id = sc.category_id
        WHERE sc.id = professional_talent_services.subcategory_id
          AND sc.is_active = true
          AND c.is_active = true
          AND professional_talent_services.delivery_modes <@ sc.delivery_modes
      )
    )
    OR provider_id = (SELECT auth.uid())
    OR (SELECT public.is_super_admin())
    OR (SELECT public.has_admin_permission('talent'::text))
    OR (
      approval_status = 'approved'
      AND is_active = true
      AND private.professional_provider_has_public_listing(provider_id)
      AND EXISTS (
        SELECT 1
        FROM public.professional_service_subcategories sc
        JOIN public.professional_service_categories c ON c.id = sc.category_id
        WHERE sc.id = professional_talent_services.subcategory_id
          AND sc.is_active = true
          AND c.is_active = true
          AND professional_talent_services.delivery_modes <@ sc.delivery_modes
      )
    )
  );

-- Restore the boolean-only authenticated Talent visibility helper that
-- exists in Production but was missing from the replayable migration history.
CREATE OR REPLACE FUNCTION private.can_authenticated_read_talent_profile(p_talent_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
  SELECT private.is_talent_profile_publicly_visible(p_talent_id);
$function$;

REVOKE ALL ON FUNCTION private.can_authenticated_read_talent_profile(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_authenticated_read_talent_profile(uuid)
  TO authenticated;

-- Talent profiles: preserve anonymous public Talent visibility and the
-- additional public Professional-provider visibility. Authenticated users
-- retain own-profile, Talent-admin, profile-read, Professional-public, and
-- Super Admin review access in one SELECT policy.
DROP POLICY IF EXISTS talent_profiles_select_public_anon
  ON public.talent_profiles;
CREATE POLICY talent_profiles_select_public_anon
  ON public.talent_profiles
  FOR SELECT TO anon
  USING (
    private.is_talent_publicly_visible(id)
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

DROP POLICY IF EXISTS talent_profiles_professional_service_public_read
  ON public.talent_profiles;
DROP POLICY IF EXISTS talent_profiles_select_authenticated
  ON public.talent_profiles;
DROP POLICY IF EXISTS talent_profiles_super_admin_review_read
  ON public.talent_profiles;
CREATE POLICY talent_profiles_select_authenticated
  ON public.talent_profiles
  FOR SELECT TO authenticated
  USING (
    (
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
    OR private.can_authenticated_read_talent_profile(id)
    OR (SELECT public.is_super_admin())
  );

-- QRIS: preserve customer, all-admin, and Finance visibility in one policy.
DROP POLICY IF EXISTS qris_submissions_read_owner_or_finance
  ON public.qris_payment_submissions;
DROP POLICY IF EXISTS qris_submissions_read_owner_or_admin
  ON public.qris_payment_submissions;
CREATE POLICY qris_submissions_read_owner_or_admin
  ON public.qris_payment_submissions
  FOR SELECT TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    OR (SELECT public.is_admin())
    OR (SELECT public.has_admin_permission('finance'::text))
  );

COMMIT;
