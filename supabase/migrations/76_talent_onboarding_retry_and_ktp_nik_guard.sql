-- Make Talent onboarding service submission retry-safe and enforce NIK format
-- in the database verification guard. No existing service is reactivated unless
-- its prior application was explicitly rejected and the Talent reapplies.

CREATE OR REPLACE FUNCTION public.request_talent_services(
  p_activity_category_ids VARCHAR(50)[],
  p_custom_rate_override BIGINT DEFAULT NULL
) RETURNS UUID[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_category_id VARCHAR(50);
  v_existing public.talent_services%ROWTYPE;
  v_ids UUID[] := ARRAY[]::UUID[];
  v_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.role = 'talent'::public.user_role_type
  ) THEN
    RAISE EXCEPTION 'Hanya akun Talent yang dapat mengajukan layanan';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.talent_profiles tp WHERE tp.id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Profil Talent belum tersedia';
  END IF;

  IF p_activity_category_ids IS NULL
     OR cardinality(p_activity_category_ids) = 0 THEN
    RAISE EXCEPTION 'Pilih minimal satu layanan';
  END IF;

  IF cardinality(p_activity_category_ids) > 30 THEN
    RAISE EXCEPTION 'Jumlah layanan melebihi batas';
  END IF;

  IF (
    SELECT count(*) FROM unnest(p_activity_category_ids)
  ) <> (
    SELECT count(DISTINCT category_id)
    FROM unnest(p_activity_category_ids) AS x(category_id)
  ) THEN
    RAISE EXCEPTION 'Daftar layanan mengandung kategori duplikat';
  END IF;

  IF p_custom_rate_override IS NOT NULL
     AND p_custom_rate_override < 50000 THEN
    RAISE EXCEPTION 'Tarif khusus minimal Rp50.000';
  END IF;

  -- Serialize retries for this Talent so simultaneous requests cannot create
  -- duplicate service rows when a category has not been submitted yet.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(auth.uid()::text || ':talent_services', 0)
  );

  FOREACH v_category_id IN ARRAY p_activity_category_ids LOOP
    IF v_category_id IS NULL OR trim(v_category_id) = '' THEN
      RAISE EXCEPTION 'Kategori layanan wajib dipilih';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.activity_categories ac
      WHERE ac.id = v_category_id
        AND ac.is_active IS TRUE
    ) THEN
      RAISE EXCEPTION 'Kategori layanan tidak tersedia';
    END IF;

    SELECT ts.*
      INTO v_existing
    FROM public.talent_services ts
    WHERE ts.talent_id = auth.uid()
      AND ts.activity_category_id = v_category_id
    FOR UPDATE;

    IF FOUND THEN
      IF v_existing.approval_status = 'rejected' THEN
        -- Explicit reapplication after rejection uses the existing audited RPC.
        v_id := public.request_talent_service(
          v_category_id,
          p_custom_rate_override
        );
      ELSE
        -- Pending/approved/Admin-disabled rows are already submitted.
        -- Return their IDs without changing approval or active state.
        v_id := v_existing.id;
      END IF;
    ELSE
      v_id := public.request_talent_service(
        v_category_id,
        p_custom_rate_override
      );
    END IF;

    v_ids := array_append(v_ids, v_id);
  END LOOP;

  RETURN v_ids;
END;
$function$;

REVOKE ALL ON FUNCTION public.request_talent_services(VARCHAR[], BIGINT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_talent_services(VARCHAR[], BIGINT)
  TO authenticated;


-- The identity verification trigger is the server-side enforcement point for
-- every path that changes an identity to verified (Talent and Customer).
-- Revalidate if the NIK changes after verification as well as on first approval.
CREATE OR REPLACE FUNCTION public.guard_ktp_verified_requires_valid_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_must_validate boolean;
BEGIN
  IF NEW.ktp_verification_status <> 'verified'::public.ktp_status_type THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_must_validate := TRUE;
  ELSE
    v_must_validate :=
      OLD.ktp_verification_status IS DISTINCT FROM 'verified'::public.ktp_status_type
      OR NEW.full_legal_name IS DISTINCT FROM OLD.full_legal_name
      OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
      OR NEW.ktp_number IS DISTINCT FROM OLD.ktp_number
      OR NEW.ktp_storage_path IS DISTINCT FROM OLD.ktp_storage_path
      OR NEW.selfie_storage_path IS DISTINCT FROM OLD.selfie_storage_path;
  END IF;

  IF NOT v_must_validate THEN
    RETURN NEW;
  END IF;

  IF NEW.date_of_birth IS NULL
     OR NEW.date_of_birth > (CURRENT_DATE - INTERVAL '18 years')::date THEN
    RAISE EXCEPTION 'KTP tidak dapat diverifikasi: pemilik harus berusia minimal 18 tahun.';
  END IF;

  IF NULLIF(TRIM(COALESCE(NEW.full_legal_name, '')), '') IS NULL
     OR NEW.ktp_number IS NULL
     OR NEW.ktp_number !~ '^[0-9]{16}$'
     OR NULLIF(TRIM(COALESCE(NEW.ktp_storage_path, '')), '') IS NULL THEN
    RAISE EXCEPTION 'KTP tidak dapat diverifikasi: nama legal, NIK 16 digit, tanggal lahir, dan dokumen wajib tersedia.';
  END IF;

  IF LEFT(NEW.ktp_storage_path, CHAR_LENGTH(NEW.id::text || '/'))
       <> NEW.id::text || '/' THEN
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

  IF NULLIF(TRIM(COALESCE(NEW.selfie_storage_path, '')), '') IS NULL
     OR NEW.selfie_storage_path = NEW.ktp_storage_path THEN
    RAISE EXCEPTION 'Verifikasi identitas tidak dapat diselesaikan: foto selfie wajib tersedia sebagai dokumen terpisah.';
  END IF;

  IF LEFT(NEW.selfie_storage_path, CHAR_LENGTH(NEW.id::text || '/'))
       <> NEW.id::text || '/' THEN
    RAISE EXCEPTION 'Verifikasi identitas tidak dapat diselesaikan: lokasi selfie tidak sesuai dengan pemilik akun.';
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

  RETURN NEW;
END;
$function$;

-- Keep the production identity guard represented in migration history too.
-- It complements the review-transition trigger with revalidation of already
-- verified identity data when legal fields or evidence paths are changed.
DROP TRIGGER IF EXISTS a_guard_ktp_verified_requires_valid_identity
  ON public.user_identities;
CREATE TRIGGER a_guard_ktp_verified_requires_valid_identity
BEFORE INSERT OR UPDATE ON public.user_identities
FOR EACH ROW
EXECUTE FUNCTION public.guard_ktp_verified_requires_valid_identity();
