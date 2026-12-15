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
  v_can_review boolean :=
    session_user IN ('postgres', 'supabase_admin')
    OR COALESCE(auth.jwt() ->> 'role', '') = 'service_role'
    OR public.can_admin_access_ktp(NEW.id);
  v_has_customer_profile boolean;
  v_has_required_evidence boolean;
BEGIN
  -- Selfie is required by Customer capability, not the mutable primary role.
  SELECT EXISTS (
    SELECT 1 FROM public.customer_profiles cp WHERE cp.id = NEW.id
  ) INTO v_has_customer_profile;

  v_has_required_evidence :=
    NEW.ktp_number IS NOT NULL
    AND NULLIF(TRIM(COALESCE(NEW.ktp_storage_path, '')), '') IS NOT NULL
    AND (
      NOT v_has_customer_profile
      OR NULLIF(TRIM(COALESCE(NEW.selfie_storage_path, '')), '') IS NOT NULL
    );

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


-- Keep verification evidence rules aligned with Customer profile capability.
-- Every account must provide an owned KTP document; selfie is mandatory for
-- accounts with a Customer profile and, when supplied, must always be owned.
CREATE OR REPLACE FUNCTION public.guard_ktp_verified_requires_valid_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_has_customer_profile boolean;
  v_must_validate boolean;
BEGIN
  IF NEW.ktp_verification_status <> 'verified'::public.ktp_status_type THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_must_validate := true;
  ELSE
    v_must_validate :=
      OLD.ktp_verification_status IS DISTINCT FROM 'verified'::public.ktp_status_type
      OR NEW.ktp_storage_path IS DISTINCT FROM OLD.ktp_storage_path
      OR NEW.selfie_storage_path IS DISTINCT FROM OLD.selfie_storage_path
      OR NEW.ktp_number IS DISTINCT FROM OLD.ktp_number
      OR NEW.full_legal_name IS DISTINCT FROM OLD.full_legal_name
      OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth;
  END IF;

  IF NOT v_must_validate THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.customer_profiles cp
    WHERE cp.id = NEW.id
  ) INTO v_has_customer_profile;

  IF NEW.date_of_birth IS NULL
     OR NEW.date_of_birth > (current_date - interval '18 years')::date THEN
    RAISE EXCEPTION 'KTP tidak dapat diverifikasi: pemilik harus berusia minimal 18 tahun.';
  END IF;

  IF NULLIF(TRIM(COALESCE(NEW.full_legal_name, '')), '') IS NULL
     OR NULLIF(TRIM(COALESCE(NEW.ktp_number, '')), '') IS NULL
     OR NULLIF(TRIM(COALESCE(NEW.ktp_storage_path, '')), '') IS NULL THEN
    RAISE EXCEPTION 'KTP tidak dapat diverifikasi: nama legal, nomor identitas, tanggal lahir, dan dokumen wajib tersedia.';
  END IF;

  IF LEFT(NEW.ktp_storage_path, char_length(NEW.id::text || '/')) <> NEW.id::text || '/' THEN
    RAISE EXCEPTION 'KTP tidak dapat diverifikasi: lokasi dokumen tidak sesuai dengan pemilik akun.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM storage.objects o
    WHERE o.bucket_id = 'ktp-documents'
      AND o.name = NEW.ktp_storage_path
      AND (o.owner = NEW.id OR o.owner_id = NEW.id::text)
  ) THEN
    RAISE EXCEPTION 'KTP tidak dapat diverifikasi: file tidak ditemukan atau bukan milik akun tersebut.';
  END IF;

  IF v_has_customer_profile
     AND NULLIF(TRIM(COALESCE(NEW.selfie_storage_path, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Verifikasi identitas tidak dapat diselesaikan: foto selfie wajib tersedia untuk profil Customer.';
  END IF;

  IF NULLIF(TRIM(COALESCE(NEW.selfie_storage_path, '')), '') IS NOT NULL THEN
    IF NEW.selfie_storage_path = NEW.ktp_storage_path
       OR LEFT(NEW.selfie_storage_path, char_length(NEW.id::text || '/')) <> NEW.id::text || '/' THEN
      RAISE EXCEPTION 'Verifikasi identitas tidak dapat diselesaikan: lokasi selfie tidak sesuai atau menggunakan file KTP yang sama.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM storage.objects o
      WHERE o.bucket_id = 'ktp-documents'
        AND o.name = NEW.selfie_storage_path
        AND (o.owner = NEW.id OR o.owner_id = NEW.id::text)
    ) THEN
      RAISE EXCEPTION 'Verifikasi identitas tidak dapat diselesaikan: selfie tidak ditemukan atau bukan milik akun tersebut.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
