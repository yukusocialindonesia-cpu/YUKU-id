-- Temporary fail-closed RPC signature required by the historical ACL migration.
-- The complete Production implementation is restored after QRIS tables exist.
CREATE OR REPLACE FUNCTION public.submit_qris_payment_proof(
  p_booking_id uuid, p_proof_storage_path text, p_claimed_amount bigint,
  p_transfer_reference text DEFAULT NULL::text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  RAISE EXCEPTION 'QRIS proof submission is unavailable until the QRIS schema is initialized.';
END;
$function$;
