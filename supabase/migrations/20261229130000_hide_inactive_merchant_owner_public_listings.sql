-- Hide approved merchant listings and their public assets when the owning account
-- is suspended, banned, or anonymized. Existing merchant-member/admin access remains.

CREATE OR REPLACE FUNCTION private.is_merchant_business_owner_active(p_business_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.merchant_businesses mb
    JOIN public.users u ON u.id = mb.owner_user_id
    WHERE mb.id = p_business_id
      AND u.account_status::text = 'active'
      AND u.deleted_at IS NULL
  );
$function$;

REVOKE ALL ON FUNCTION private.is_merchant_business_owner_active(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_merchant_business_owner_active(uuid) TO anon, authenticated;

DROP POLICY IF EXISTS merchant_businesses_public_or_member_read ON public.merchant_businesses;
CREATE POLICY merchant_businesses_public_or_member_read
ON public.merchant_businesses
FOR SELECT
TO anon, authenticated
USING (
  (
    review_status = 'approved'
    AND private.is_merchant_business_owner_active(id)
  )
  OR private.has_merchant_business_access(id)
  OR (private.is_current_user_active() AND private.has_merchant_business_invitation(id))
  OR private.is_merchant_admin()
);

DROP POLICY IF EXISTS merchant_locations_public_or_member_read ON public.merchant_locations;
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
    AND private.is_merchant_business_owner_active(business_id)
  )
  OR private.has_merchant_business_access(business_id)
  OR private.is_merchant_admin()
);

-- merchant_media is introduced by a legacy non-timestamped baseline that is
-- intentionally excluded from clean local migration replay. Production has the
-- table, so apply the policy there while keeping clean replay compatible.
DO $merchant_media_policy$
BEGIN
  IF to_regclass('public.merchant_media') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS merchant_media_public_or_member_read ON public.merchant_media';
    EXECUTE $policy$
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
      )
    $policy$;
  END IF;
END
$merchant_media_policy$;

DROP POLICY IF EXISTS merchant_offers_public_or_member_read ON public.merchant_offers;
CREATE POLICY merchant_offers_public_or_member_read
ON public.merchant_offers
FOR SELECT
TO anon, authenticated
USING (
  (
    status = 'approved'
    AND starts_at <= now()
    AND (ends_at IS NULL OR ends_at >= now())
    AND EXISTS (
      SELECT 1
      FROM public.merchant_businesses mb
      WHERE mb.id = merchant_offers.business_id
        AND mb.review_status = 'approved'
    )
    AND private.is_merchant_business_owner_active(business_id)
  )
  OR private.has_merchant_business_access(business_id)
  OR private.is_merchant_admin()
);
