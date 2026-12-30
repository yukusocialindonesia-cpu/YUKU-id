-- Keep referenced Professional payment proofs immutable while allowing owners
-- to remove only objects that are not referenced by a payment row.
-- The payment table is intentionally inaccessible to client roles, so the
-- Storage policy must not query it with the caller's table privileges.
CREATE OR REPLACE FUNCTION private.can_delete_unreferenced_professional_project_payment_proof(
  p_object_name text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND p_object_name IS NOT NULL
    AND split_part(p_object_name, '/', 1) = auth.uid()::text
    AND NOT EXISTS (
      SELECT 1
      FROM public.professional_project_order_payments p
      WHERE p.customer_user_id = auth.uid()
        AND p.proof_storage_path = p_object_name
    );
$function$;

REVOKE ALL ON FUNCTION private.can_delete_unreferenced_professional_project_payment_proof(text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_delete_unreferenced_professional_project_payment_proof(text)
  TO authenticated;

DROP POLICY IF EXISTS professional_project_payment_proof_owner_delete_unreferenced
  ON storage.objects;
CREATE POLICY professional_project_payment_proof_owner_delete_unreferenced
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'professional-project-payment-proofs'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND private.can_delete_unreferenced_professional_project_payment_proof(name)
  );
