-- Enforce a non-empty, auditable reason for every KTP rejection.
-- The UI already asks for a reason; this trigger protects direct RPC/Data API paths too.
CREATE OR REPLACE FUNCTION public.require_ktp_rejection_reason()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.ktp_verification_status = 'rejected'::public.ktp_status_type
     AND NULLIF(BTRIM(COALESCE(NEW.ktp_rejection_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Alasan penolakan verifikasi KTP wajib diisi.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS b_require_ktp_rejection_reason
  ON public.user_identities;

CREATE TRIGGER b_require_ktp_rejection_reason
BEFORE INSERT OR UPDATE OF ktp_verification_status, ktp_rejection_reason
ON public.user_identities
FOR EACH ROW
EXECUTE FUNCTION public.require_ktp_rejection_reason();

REVOKE ALL ON FUNCTION public.require_ktp_rejection_reason()
  FROM PUBLIC, anon, authenticated;