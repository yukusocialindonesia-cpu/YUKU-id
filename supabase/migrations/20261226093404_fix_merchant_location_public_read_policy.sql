-- Keep public access limited to active locations of approved businesses.
-- Admin checks stay inside the private helper so anonymous visitors do not need
-- EXECUTE permission on public.is_admin().
DROP POLICY IF EXISTS merchant_locations_public_or_member_read
  ON public.merchant_locations;

CREATE POLICY merchant_locations_public_or_member_read
  ON public.merchant_locations
  FOR SELECT
  TO anon, authenticated
  USING (
    (
      is_active IS TRUE
      AND EXISTS (
        SELECT 1
        FROM public.merchant_businesses mb
        WHERE mb.id = merchant_locations.business_id
          AND mb.review_status = 'approved'
      )
    )
    OR private.has_merchant_business_access(business_id)
    OR private.is_merchant_admin()
  );
