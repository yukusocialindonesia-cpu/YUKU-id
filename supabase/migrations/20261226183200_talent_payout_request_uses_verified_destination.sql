BEGIN;

-- Use the already-approved destination on the server. The client never needs
-- to resend or display the full bank account number when requesting payout.
CREATE OR REPLACE FUNCTION public.request_talent_payout_from_verified_destination(
  p_amount bigint,
  p_idempotency_key uuid DEFAULT gen_random_uuid()
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor uuid := auth.uid();
  d public.talent_payout_destinations%ROWTYPE;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000';
  END IF;
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Kunci idempotensi wajib tersedia.' USING ERRCODE='22023';
  END IF;

  SELECT * INTO d
  FROM public.talent_payout_destinations
  WHERE talent_id=actor AND status='verified'
  ORDER BY reviewed_at DESC,id DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rekening harus diverifikasi Finance sebelum pencairan.' USING ERRCODE='42501';
  END IF;

  RETURN public.request_talent_payout(
    p_amount,
    d.bank_name,
    d.bank_account_number,
    d.bank_account_holder_name,
    p_idempotency_key
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.request_talent_payout_from_verified_destination(bigint,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.request_talent_payout_from_verified_destination(bigint,uuid) TO authenticated;

COMMIT;
