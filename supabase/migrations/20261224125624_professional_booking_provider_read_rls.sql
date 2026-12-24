-- Allow the snapshotted Professional provider to read their own shared booking
-- and payment rows. This is read-only access; all mutations remain RPC-controlled.
-- Activity party checks and the restrictive active-account policy remain intact.
BEGIN;

ALTER POLICY bookings_select_parties_or_admin
ON public.bookings
USING (
  auth.uid() = customer_id
  OR auth.uid() = talent_id
  OR (
    booking_kind = 'professional_service'
    AND professional_provider_user_id_snapshot = auth.uid()
  )
  OR public.is_super_admin()
);

ALTER POLICY payments_select_parties_or_admin
ON public.payments
USING (
  EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id = payments.booking_id
      AND (
        b.customer_id = auth.uid()
        OR b.talent_id = auth.uid()
        OR (
          b.booking_kind = 'professional_service'
          AND b.professional_provider_user_id_snapshot = auth.uid()
        )
      )
  )
  OR public.has_admin_permission('finance')
);

COMMIT;
