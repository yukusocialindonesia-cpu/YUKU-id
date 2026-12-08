-- Preserve the latest role-aware identity validation rules while closing
-- the remaining path that allowed a verified/pending selfie to be replaced.
-- Rejected submissions may replace both evidence files and are re-queued only
-- when the complete required evidence is present.
CREATE OR REPLACE FUNCTION public.protect_and_verify_user_identities()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_is_customer boolean := false;
  v_can_review boolean :=
    session_user IN ('postgres', 'supabase_admin')
    OR COALESCE(auth.jwt() ->> 'role', '') = 'service_role'
    OR public.can_admin_access_ktp(NEW.id);
  v_has_required_evidence boolean;
BEGIN
  SELECT (u.role = 'customer'::public.user_role_type)
    INTO v_is_customer
    FROM public.users u
   WHERE u.id = NEW.id;

  -- The current identity policy requires a KTP and a separate selfie for
  -- every account role; keep this rule when replacing the trigger function.
  v_has_required_evidence :=
    NEW.ktp_number IS NOT NULL
    AND NULLIF(TRIM(COALESCE(NEW.ktp_storage_path, '')), '') IS NOT NULL
    AND NULLIF(TRIM(COALESCE(NEW.selfie_storage_path, '')), '') IS NOT NULL;

  IF TG_OP = 'INSERT' THEN
    IF NOT v_can_review THEN
      IF v_has_required_evidence THEN
        NEW.ktp_verification_status := 'pending_review'::public.ktp_status_type;
      ELSE
        NEW.ktp_verification_status := 'unsubmitted'::public.ktp_status_type;
      END IF;
      NEW.ktp_rejection_reason := NULL;
      NEW.verified_at := NULL;
      NEW.verified_by_admin_id := NULL;
    END IF;

  ELSIF TG_OP = 'UPDATE' THEN
    IF (
      NEW.ktp_verification_status IS DISTINCT FROM OLD.ktp_verification_status
      OR NEW.ktp_rejection_reason IS DISTINCT FROM OLD.ktp_rejection_reason
      OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
      OR NEW.verified_by_admin_id IS DISTINCT FROM OLD.verified_by_admin_id
    ) AND NOT v_can_review THEN
      RAISE EXCEPTION 'Akses Ditolak: Keputusan verifikasi KTP memerlukan izin Talent atau Support sesuai jenis akun.';
    END IF;

    -- Legal identity and both evidence paths are immutable while pending
    -- or verified. Admin/service-role review paths remain authorized.
    IF NOT v_can_review
       AND OLD.ktp_verification_status IN (
         'pending_review'::public.ktp_status_type,
         'verified'::public.ktp_status_type
       ) THEN
      IF NEW.full_legal_name IS DISTINCT FROM OLD.full_legal_name
         OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
         OR NEW.ktp_number IS DISTINCT FROM OLD.ktp_number
         OR NEW.ktp_storage_path IS DISTINCT FROM OLD.ktp_storage_path
         OR NEW.selfie_storage_path IS DISTINCT FROM OLD.selfie_storage_path THEN
        RAISE EXCEPTION 'Akses Ditolak: Data identitas legal dan bukti selfie yang sedang diproses atau sudah terverifikasi tidak dapat diubah sepihak.';
      END IF;
    END IF;

    -- A rejected owner may replace evidence. Re-queue only when the full
    -- required evidence set is present, and clear the previous decision.
    IF NOT v_can_review
       AND OLD.ktp_verification_status = 'rejected'::public.ktp_status_type
       AND (
         NEW.ktp_number IS DISTINCT FROM OLD.ktp_number
         OR NEW.ktp_storage_path IS DISTINCT FROM OLD.ktp_storage_path
         OR NEW.selfie_storage_path IS DISTINCT FROM OLD.selfie_storage_path
       )
       AND v_has_required_evidence THEN
      NEW.ktp_verification_status := 'pending_review'::public.ktp_status_type;
      NEW.ktp_rejection_reason := NULL;
      NEW.verified_at := NULL;
      NEW.verified_by_admin_id := NULL;
    END IF;

    -- Preserve the backend-created unsubmitted-row recovery behavior.
    IF OLD.ktp_verification_status = 'unsubmitted'::public.ktp_status_type
       AND NEW.ktp_verification_status = OLD.ktp_verification_status
       AND v_has_required_evidence THEN
      NEW.ktp_verification_status := 'pending_review'::public.ktp_status_type;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.protect_and_verify_user_identities() IS
  'Preserves role-aware complete KTP/selfie evidence validation; locks legal identity and both evidence paths while pending/verified; rejected owners may replace complete evidence to restart review.';
