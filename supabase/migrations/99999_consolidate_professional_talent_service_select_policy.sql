-- Final replay-order consolidation: run after legacy migration 96 and final security reassertions.
-- The OR branches preserve the existing public, owner, and admin visibility rules.
BEGIN;

DROP POLICY IF EXISTS professional_talent_services_admin_read
  ON public.professional_talent_services;
DROP POLICY IF EXISTS professional_talent_services_owner_read
  ON public.professional_talent_services;
DROP POLICY IF EXISTS professional_talent_services_public_read
  ON public.professional_talent_services;

CREATE POLICY professional_talent_services_select
ON public.professional_talent_services
FOR SELECT
TO anon, authenticated
USING (
  (
    approval_status = 'approved'
    AND is_active = true
    AND private.professional_provider_has_public_listing(provider_id)
    AND EXISTS (
      SELECT 1
      FROM public.professional_service_subcategories sc
      JOIN public.professional_service_categories c
        ON c.id = sc.category_id
      WHERE sc.id = professional_talent_services.subcategory_id
        AND sc.is_active = true
        AND c.is_active = true
        AND professional_talent_services.delivery_modes <@ sc.delivery_modes
    )
  )
  OR (
    (SELECT auth.uid()) IS NOT NULL
    AND provider_id = (SELECT auth.uid())
  )
  OR (
    (SELECT auth.uid()) IS NOT NULL
    AND (
      public.is_super_admin()
      OR public.has_admin_permission('talent')
    )
  )
);

COMMIT;
