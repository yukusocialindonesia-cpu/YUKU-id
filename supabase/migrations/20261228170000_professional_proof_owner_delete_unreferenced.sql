-- Allow owners to remove only unreferenced Professional proof uploads.
-- Referenced payout/payment evidence remains immutable to client roles.
BEGIN;

DROP POLICY IF EXISTS professional_payout_proof_owner_delete_unreferenced
  ON storage.objects;
CREATE POLICY professional_payout_proof_owner_delete_unreferenced
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'professional-payout-verification-documents'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND (storage.foldername(name))[2] = 'ownership'
    AND NOT EXISTS (
      SELECT 1
      FROM public.professional_provider_payout_destinations d
      WHERE d.provider_user_id = (SELECT auth.uid())
        AND d.ownership_proof_path = objects.name
    )
  );

DROP POLICY IF EXISTS professional_project_payment_proof_owner_delete_unreferenced
  ON storage.objects;
CREATE POLICY professional_project_payment_proof_owner_delete_unreferenced
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'professional-project-payment-proofs'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND NOT EXISTS (
      SELECT 1
      FROM public.professional_project_order_payments p
      WHERE p.customer_user_id = (SELECT auth.uid())
        AND p.proof_storage_path = objects.name
    )
  );

COMMIT;
