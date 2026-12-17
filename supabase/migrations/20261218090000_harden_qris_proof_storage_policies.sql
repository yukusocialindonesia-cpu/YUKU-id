-- Harden QRIS proof Storage lifecycle without granting broad object deletion.
-- Customers may remove only unsubmitted proof objects inside their own pending
-- manual-QRIS booking folder. Any object referenced by a QRIS submission is retained.

DROP POLICY IF EXISTS qris_proof_upload_own_booking ON storage.objects;
CREATE POLICY qris_proof_upload_own_booking ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'qris-payment-proofs'
    AND EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id::text = (storage.foldername(name))[1]
        AND b.customer_id = auth.uid()
        AND b.status = 'pending_payment'::public.booking_status_type
        AND b.payment_route = 'manual_qris'
        AND b.payment_expires_at > NOW()
        AND NOT EXISTS (
          SELECT 1
          FROM public.qris_payment_submissions s
          WHERE s.booking_id = b.id
            AND s.status = 'pending_review'
        )
    )
  );

DROP POLICY IF EXISTS qris_proof_delete_own_booking_unreferenced ON storage.objects;
CREATE POLICY qris_proof_delete_own_booking_unreferenced ON storage.objects
  FOR DELETE TO authenticated USING (
    bucket_id = 'qris-payment-proofs'
    AND EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id::text = (storage.foldername(name))[1]
        AND b.customer_id = auth.uid()
        AND b.status = 'pending_payment'::public.booking_status_type
        AND b.payment_route = 'manual_qris'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.qris_payment_submissions s
      WHERE s.proof_storage_path = name
    )
  );
