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
