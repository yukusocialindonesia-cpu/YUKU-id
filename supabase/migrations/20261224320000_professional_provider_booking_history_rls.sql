-- Allow Professional providers to read only their own immutable booking snapshots.
-- Preserve Customer, legacy Talent, and Super Admin visibility exactly.
-- Professional checkout remains fail-closed; this changes read access only.

BEGIN;

DROP POLICY IF EXISTS bookings_select_parties_or_admin ON public.bookings;

CREATE POLICY bookings_select_parties_or_admin
ON public.bookings
FOR SELECT
TO authenticated
USING (
  (SELECT auth.uid()) = customer_id
  OR (SELECT auth.uid()) = talent_id
  OR (
    booking_kind = 'professional_service'
    AND (SELECT auth.uid()) = professional_provider_user_id_snapshot
  )
  OR public.is_super_admin()
);

COMMENT ON POLICY bookings_select_parties_or_admin ON public.bookings IS
  'Customer, legacy Talent, immutable Professional provider snapshot, and Super Admin may read only their own booking rows.';

COMMIT;
