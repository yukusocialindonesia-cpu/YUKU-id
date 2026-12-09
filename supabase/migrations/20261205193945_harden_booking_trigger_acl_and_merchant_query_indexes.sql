-- A trigger function is invoked by its trigger; it is not a public RPC.
-- This helper exists in production, but older clean migration histories may not
-- define it. Keep replay deterministic while hardening it wherever it exists.
DO $$
BEGIN
  IF to_regprocedure('public.assign_booking_talent_snapshot()') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.assign_booking_talent_snapshot() FROM PUBLIC, anon, authenticated';
  END IF;
END
$$;

-- Cover foreign keys introduced with Merchant Partner and provider review.
CREATE INDEX IF NOT EXISTS merchant_business_review_history_actor_user_id_idx
  ON public.merchant_business_review_history (actor_user_id);
CREATE INDEX IF NOT EXISTS merchant_businesses_owner_user_id_idx
  ON public.merchant_businesses (owner_user_id);
CREATE INDEX IF NOT EXISTS merchant_membership_history_actor_user_id_idx
  ON public.merchant_membership_history (actor_user_id);
CREATE INDEX IF NOT EXISTS merchant_membership_history_membership_id_idx
  ON public.merchant_membership_history (membership_id);
CREATE INDEX IF NOT EXISTS merchant_membership_history_target_user_id_idx
  ON public.merchant_membership_history (target_user_id);
CREATE INDEX IF NOT EXISTS merchant_memberships_invited_by_idx
  ON public.merchant_memberships (invited_by);
CREATE INDEX IF NOT EXISTS merchant_offer_history_actor_user_id_idx
  ON public.merchant_offer_history (actor_user_id);
CREATE INDEX IF NOT EXISTS merchant_offer_history_business_id_idx
  ON public.merchant_offer_history (business_id);
CREATE INDEX IF NOT EXISTS merchant_offers_created_by_idx
  ON public.merchant_offers (created_by);
CREATE INDEX IF NOT EXISTS merchant_offers_reviewed_by_idx
  ON public.merchant_offers (reviewed_by);
CREATE INDEX IF NOT EXISTS professional_provider_profiles_reviewed_by_idx
  ON public.professional_provider_profiles (reviewed_by);

-- Evaluate auth.uid() once per statement rather than once per row.
ALTER POLICY merchant_memberships_self_or_admin_read
  ON public.merchant_memberships
  USING ((user_id = (SELECT auth.uid())) OR private.is_merchant_admin());

ALTER POLICY merchant_locations_public_or_member_read
  ON public.merchant_locations
  USING (
    ((is_active IS TRUE) AND EXISTS (
      SELECT 1
      FROM public.merchant_businesses mb
      WHERE mb.id = merchant_locations.business_id
        AND mb.review_status = 'approved'
    ))
    OR private.has_merchant_business_access(business_id)
    OR ((SELECT auth.uid()) IS NOT NULL AND is_admin())
  );
