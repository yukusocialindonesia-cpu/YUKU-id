-- Restrict direct execution of a trigger-only SECURITY DEFINER function.
-- PostgreSQL invokes this function through its attached trigger; application
-- roles do not need EXECUTE privilege to update bank-transfer submissions.
-- Keep the notification behavior unchanged.
REVOKE ALL ON FUNCTION public.notify_bank_transfer_proof_rejected()
  FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.notify_bank_transfer_proof_rejected() IS
  'Trigger-only notification function. Direct execution is revoked from PUBLIC, anon, and authenticated; the attached bank-transfer status trigger remains responsible for invocation.';
