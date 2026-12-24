-- Production state audit found that the historical revision-lock migration
-- was not reflected in the live trigger catalog. Recreate the guard as a
-- forward-only, idempotent repair. This does not change existing application
-- rows and does not run until this migration is explicitly applied.
CREATE OR REPLACE FUNCTION public.guard_professional_application_revision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF OLD.status = 'needs_revision'
     AND auth.uid() = OLD.applicant_id THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.applicant_id IS DISTINCT FROM OLD.applicant_id
       OR NEW.subcategory_id IS DISTINCT FROM OLD.subcategory_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.verification_note IS DISTINCT FROM OLD.verification_note
       OR NEW.verification_checked_by IS DISTINCT FROM OLD.verification_checked_by
       OR NEW.verification_checked_at IS DISTINCT FROM OLD.verification_checked_at THEN
      RAISE EXCEPTION 'Identitas, jenis layanan, dan metadata verifikasi admin tidak dapat diubah pemohon.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.status IS DISTINCT FROM 'pending'
       OR NEW.reviewed_by IS NOT NULL
       OR NEW.reviewed_at IS NOT NULL
       OR NEW.admin_note IS NOT NULL THEN
      RAISE EXCEPTION 'Pengajuan revisi hanya boleh dikirim ulang ke status pending.'
        USING ERRCODE = '42501';
    END IF;

    NEW.updated_at := NOW();
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_professional_application_revision
  ON public.professional_service_applications;

CREATE TRIGGER trg_guard_professional_application_revision
BEFORE UPDATE ON public.professional_service_applications
FOR EACH ROW
EXECUTE FUNCTION public.guard_professional_application_revision();

REVOKE ALL ON FUNCTION public.guard_professional_application_revision()
  FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.guard_professional_application_revision() IS
  'Locks applicant identity, service subcategory, creation timestamp, and Admin verification attestation while the applicant resubmits a needs_revision application.';
