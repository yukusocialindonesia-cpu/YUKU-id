-- Keep existing row visibility while allowing PostgreSQL to evaluate
-- request identity once per statement instead of once per candidate row.
BEGIN;

DROP POLICY IF EXISTS bookings_select_parties_or_admin ON public.bookings;
CREATE POLICY bookings_select_parties_or_admin
  ON public.bookings
  FOR SELECT
  TO public
  USING (
    (SELECT auth.uid()) = customer_id
    OR (SELECT auth.uid()) = talent_id
    OR (
      booking_kind = 'professional_service'
      AND professional_provider_user_id_snapshot = (SELECT auth.uid())
    )
    OR (SELECT is_super_admin())
  );

DROP POLICY IF EXISTS payments_select_parties_or_admin ON public.payments;
CREATE POLICY payments_select_parties_or_admin
  ON public.payments
  FOR SELECT
  TO public
  USING (
    EXISTS (
      SELECT 1
      FROM public.bookings AS b
      WHERE b.id = payments.booking_id
        AND (
          b.customer_id = (SELECT auth.uid())
          OR b.talent_id = (SELECT auth.uid())
          OR (
            b.booking_kind = 'professional_service'
            AND b.professional_provider_user_id_snapshot = (SELECT auth.uid())
          )
        )
    )
    OR has_admin_permission('finance'::text)
  );

-- The owner and Talent-admin policies are both SELECT-permissive. Merge
-- their predicates into one policy without broadening either access path.
DROP POLICY IF EXISTS professional_provider_profile_pending_changes_admin_read
  ON public.professional_provider_profile_pending_changes;
DROP POLICY IF EXISTS professional_provider_profile_pending_changes_owner_read
  ON public.professional_provider_profile_pending_changes;
DROP POLICY IF EXISTS professional_provider_profile_pending_changes_owner_or_admin_read
  ON public.professional_provider_profile_pending_changes;
CREATE POLICY professional_provider_profile_pending_changes_owner_or_admin_read
  ON public.professional_provider_profile_pending_changes
  FOR SELECT
  TO authenticated
  USING (
    provider_id = (SELECT auth.uid())
    OR (SELECT is_super_admin())
    OR (SELECT has_admin_permission('talent'::text))
  );

COMMIT;
