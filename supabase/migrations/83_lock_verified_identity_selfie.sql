-- Production audit found that a verified/pending identity owner could replace
-- selfie_storage_path without changing KTP status. Lock the selfie evidence
-- alongside the legal identity fields while review is pending or verified.
-- Rejected submissions may replace the selfie and are returned to review.
CREATE OR REPLACE FUNCTION public.protect_and_verify_user_identities()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_can_review boolean :=
    COALESCE(auth.jwt() ->> 'role', '') = 'service_role'
    OR public.can_admin_access_ktp(NEW.id);
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT v_can_review THEN
      IF NEW.ktp_number IS NOT NULL AND NEW.ktp_storage_path IS NOT NULL THEN
        NEW.ktp_verification_status := 'pending_review'::public.ktp_status_type;
      ELSE
        NEW.ktp_verification_status := 'unsubmitted'::public.ktp_status_type;
      END IF;
      NEW.ktp_rejection_reason := NULL;
      NEW.verified_at := NULL;
      NEW.verified_by_admin_id := NULL;
    END IF;

  ELSIF TG_OP = 'UPDATE' THEN
    IF (NEW.ktp_verification_status IS DISTINCT FROM OLD.ktp_verification_status
        OR NEW.ktp_rejection_reason IS DISTINCT FROM OLD.ktp_rejection_reason
        OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
        OR NEW.verified_by_admin_id IS DISTINCT FROM OLD.verified_by_admin_id)
       AND NOT v_can_review THEN
      RAISE EXCEPTION 'Akses Ditolak: Keputusan verifikasi KTP memerlukan izin Talent atau Support sesuai jenis akun.';
    END IF;

    IF NOT v_can_review
       AND OLD.ktp_verification_status IN ('pending_review'::public.ktp_status_type, 'verified'::public.ktp_status_type) THEN
      IF NEW.full_legal_name IS DISTINCT FROM OLD.full_legal_name
         OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
         OR NEW.ktp_number IS DISTINCT FROM OLD.ktp_number
         OR NEW.ktp_storage_path IS DISTINCT FROM OLD.ktp_storage_path
         OR NEW.selfie_storage_path IS DISTINCT FROM OLD.selfie_storage_path THEN
        RAISE EXCEPTION 'Akses Ditolak: Data identitas dan selfie yang sedang diproses atau sudah terverifikasi tidak dapat diubah sepihak.';
      END IF;
    END IF;

    IF NOT v_can_review AND OLD.ktp_verification_status = 'rejected'::public.ktp_status_type THEN
      IF NEW.ktp_number IS DISTINCT FROM OLD.ktp_number
         OR NEW.ktp_storage_path IS DISTINCT FROM OLD.ktp_storage_path
         OR NEW.selfie_storage_path IS DISTINCT FROM OLD.selfie_storage_path THEN
        NEW.ktp_verification_status := 'pending_review'::public.ktp_status_type;
        NEW.ktp_rejection_reason := NULL;
        NEW.verified_at := NULL;
        NEW.verified_by_admin_id := NULL;
      END IF;
    END IF;

    IF NOT v_can_review AND OLD.ktp_verification_status = 'unsubmitted'::public.ktp_status_type THEN
      IF NEW.ktp_number IS NOT NULL AND NEW.ktp_storage_path IS NOT NULL THEN
        NEW.ktp_verification_status := 'pending_review'::public.ktp_status_type;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.protect_and_verify_user_identities() IS
  'Protects legal identity and selfie evidence during pending/verified KTP review; a rejected owner may replace evidence to resubmit, which resets review metadata.';
