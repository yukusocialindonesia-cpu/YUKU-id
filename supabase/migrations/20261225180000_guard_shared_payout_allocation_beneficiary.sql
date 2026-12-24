-- Enforce beneficiary ownership across shared payout requests and allocations.
-- This closes a cross-provider allocation gap that independent FKs and the
-- exactly-one-source CHECK cannot prevent. Activity/Talent allocations remain unchanged.

BEGIN;

CREATE OR REPLACE FUNCTION public.guard_payout_allocation_beneficiary()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_request public.payout_requests%ROWTYPE;
  v_source_owner uuid;
BEGIN
  SELECT *
    INTO v_request
  FROM public.payout_requests
  WHERE id = NEW.payout_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permintaan payout tidak ditemukan.'
      USING ERRCODE = '23503';
  END IF;

  IF NEW.professional_earning_id IS NOT NULL THEN
    IF v_request.beneficiary_kind IS DISTINCT FROM 'professional'
       OR v_request.professional_provider_user_id IS NULL
       OR NEW.talent_earning_id IS NOT NULL
       OR NEW.affiliate_earning_id IS NOT NULL THEN
      RAISE EXCEPTION 'Alokasi pendapatan Profesional tidak cocok dengan jenis penerima payout.'
        USING ERRCODE = '23514';
    END IF;

    SELECT provider_user_id
      INTO v_source_owner
    FROM public.professional_provider_earnings
    WHERE id = NEW.professional_earning_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_source_owner IS DISTINCT FROM v_request.professional_provider_user_id THEN
      RAISE EXCEPTION 'Pendapatan Profesional bukan milik penerima payout ini.'
        USING ERRCODE = '23514';
    END IF;

  ELSIF NEW.talent_earning_id IS NOT NULL THEN
    IF v_request.beneficiary_kind IS DISTINCT FROM 'talent'
       OR v_request.talent_id IS NULL
       OR NEW.affiliate_earning_id IS NOT NULL THEN
      RAISE EXCEPTION 'Alokasi pendapatan Talent tidak cocok dengan jenis penerima payout.'
        USING ERRCODE = '23514';
    END IF;

    SELECT talent_id
      INTO v_source_owner
    FROM public.talent_earnings
    WHERE id = NEW.talent_earning_id
    FOR UPDATE;

    IF NOT FOUND OR v_source_owner IS DISTINCT FROM v_request.talent_id THEN
      RAISE EXCEPTION 'Pendapatan Talent bukan milik penerima payout ini.'
        USING ERRCODE = '23514';
    END IF;

  ELSIF NEW.affiliate_earning_id IS NOT NULL THEN
    IF v_request.beneficiary_kind IS DISTINCT FROM 'talent'
       OR v_request.talent_id IS NULL
       OR NEW.professional_earning_id IS NOT NULL THEN
      RAISE EXCEPTION 'Alokasi referral tidak cocok dengan jenis penerima payout.'
        USING ERRCODE = '23514';
    END IF;

    SELECT talent_id
      INTO v_source_owner
    FROM public.talent_affiliate_earnings
    WHERE id = NEW.affiliate_earning_id
    FOR UPDATE;

    IF NOT FOUND OR v_source_owner IS DISTINCT FROM v_request.talent_id THEN
      RAISE EXCEPTION 'Pendapatan referral bukan milik penerima payout ini.'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    RAISE EXCEPTION 'Sumber alokasi payout wajib ditentukan.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.allocated_amount IS NULL OR NEW.allocated_amount <= 0 THEN
    RAISE EXCEPTION 'Nilai alokasi payout harus lebih besar dari nol.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_payout_allocation_beneficiary
  ON public.payout_earnings_allocations;

CREATE TRIGGER trg_guard_payout_allocation_beneficiary
BEFORE INSERT OR UPDATE OF
  payout_request_id,
  talent_earning_id,
  affiliate_earning_id,
  professional_earning_id,
  allocated_amount
ON public.payout_earnings_allocations
FOR EACH ROW
EXECUTE FUNCTION public.guard_payout_allocation_beneficiary();

CREATE OR REPLACE FUNCTION public.guard_payout_request_beneficiary_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF (
    NEW.beneficiary_kind IS DISTINCT FROM OLD.beneficiary_kind
    OR NEW.talent_id IS DISTINCT FROM OLD.talent_id
    OR NEW.professional_provider_user_id IS DISTINCT FROM OLD.professional_provider_user_id
  ) AND EXISTS (
    SELECT 1
    FROM public.payout_earnings_allocations a
    WHERE a.payout_request_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'Penerima payout tidak dapat diubah setelah alokasi pendapatan dibuat.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_payout_request_beneficiary_immutable
  ON public.payout_requests;

CREATE TRIGGER trg_guard_payout_request_beneficiary_immutable
BEFORE UPDATE OF beneficiary_kind, talent_id, professional_provider_user_id
ON public.payout_requests
FOR EACH ROW
EXECUTE FUNCTION public.guard_payout_request_beneficiary_immutable();

COMMENT ON FUNCTION public.guard_payout_allocation_beneficiary()
IS 'Enforces that every shared payout allocation source belongs to the payout request beneficiary and beneficiary kind.';

COMMENT ON FUNCTION public.guard_payout_request_beneficiary_immutable()
IS 'Prevents changing a payout beneficiary after any earning allocation has been reserved.';

COMMIT;
