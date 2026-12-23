-- Keep professional-provider payout requests disabled until every legacy
-- payout trigger/RPC/notification consumer is beneficiary-aware.
-- This guard is deliberately fail-closed; it prevents a provider UUID from
-- entering the legacy talent_id-based payout allocator.
CREATE OR REPLACE FUNCTION public.guard_professional_provider_payout_disabled()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  -- Backward compatibility: legacy Talent payout callers only submit talent_id.
  -- Populate the new beneficiary snapshot before NOT NULL/check constraints run.
  IF TG_OP = 'INSERT' THEN
    IF NEW.beneficiary_kind IS NULL THEN
      NEW.beneficiary_kind := 'talent';
    END IF;
    IF NEW.beneficiary_kind = 'talent'
       AND NEW.beneficiary_user_id IS NULL THEN
      NEW.beneficiary_user_id := NEW.talent_id;
    END IF;
  END IF;

  IF NEW.beneficiary_kind = 'professional_provider' THEN
    RAISE EXCEPTION
      'Payout profesional belum tersedia: jalur payout bersama belum diaktifkan.'
      USING ERRCODE = '55000';
  END IF;

  IF NEW.beneficiary_kind = 'talent'
     AND NEW.beneficiary_user_id IS DISTINCT FROM NEW.talent_id THEN
    RAISE EXCEPTION
      'Identitas penerima payout Talent tidak sesuai dengan profil Talent.'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'UPDATE'
     AND (
       NEW.beneficiary_kind IS DISTINCT FROM OLD.beneficiary_kind
       OR NEW.beneficiary_user_id IS DISTINCT FROM OLD.beneficiary_user_id
       OR NEW.talent_id IS DISTINCT FROM OLD.talent_id
     ) THEN
    RAISE EXCEPTION
      'Identitas penerima payout tidak boleh diubah setelah permintaan dibuat.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_professional_provider_payout_disabled() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_professional_provider_payout_disabled
  ON public.payout_requests;

CREATE TRIGGER trg_guard_professional_provider_payout_disabled
BEFORE INSERT OR UPDATE OF beneficiary_kind, beneficiary_user_id, talent_id
ON public.payout_requests
FOR EACH ROW
EXECUTE FUNCTION public.guard_professional_provider_payout_disabled();

COMMENT ON FUNCTION public.guard_professional_provider_payout_disabled() IS
  'Fail-closed guard: professional payout remains disabled until legacy payout allocation, validation, status, notification and RLS paths are beneficiary-aware; payout beneficiary identity is immutable.';
