-- Reassert Merchant owner-status visibility after legacy migrations 97 and 98.
-- Those non-timestamped migrations sort after timestamped migrations in clean replay
-- and otherwise restore public media policies without the owner-active boundary.

DROP POLICY IF EXISTS merchant_media_public_or_member_read ON public.merchant_media;
CREATE POLICY merchant_media_public_or_member_read
ON public.merchant_media
FOR SELECT
TO anon, authenticated
USING (
  (
    EXISTS (
      SELECT 1
      FROM public.merchant_businesses mb
      WHERE mb.id = merchant_media.business_id
        AND mb.review_status = 'approved'
    )
    AND private.is_merchant_business_owner_active(business_id)
  )
  OR private.has_merchant_business_access(business_id)
  OR private.is_merchant_admin()
);

-- The Storage policy from legacy migration 98 independently grants anonymous
-- reads. Apply the same owner-active condition so direct object URLs are covered.
DROP POLICY IF EXISTS merchant_media_storage_public_approved_read ON storage.objects;
CREATE POLICY merchant_media_storage_public_approved_read
ON storage.objects
FOR SELECT
TO anon
USING (
  bucket_id = 'merchant-media'
  AND EXISTS (
    SELECT 1
    FROM public.merchant_media mm
    JOIN public.merchant_businesses mb ON mb.id = mm.business_id
    WHERE mm.storage_path = storage.objects.name
      AND mb.review_status = 'approved'
      AND private.is_merchant_business_owner_active(mm.business_id)
  )
);
