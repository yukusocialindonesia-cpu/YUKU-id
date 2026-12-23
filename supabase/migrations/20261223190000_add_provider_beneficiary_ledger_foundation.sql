-- Additive beneficiary-aware payout foundation.
-- This migration does NOT enable professional checkout or payout.
-- Legacy Talent payout columns and semantics remain intact.

CREATE TABLE IF NOT EXISTS public.professional_provider_earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_provider_user_id uuid NOT NULL
    REFERENCES public.professional_provider_profiles(user_id) ON DELETE RESTRICT,
  booking_id uuid NOT NULL UNIQUE
    REFERENCES public.bookings(id) ON DELETE RESTRICT,
  gross_earning bigint NOT NULL CHECK (gross_earning > 0),
  allocated_payout_amount bigint NOT NULL DEFAULT 0 CHECK (allocated_payout_amount >= 0),
  paid_out_amount bigint NOT NULL DEFAULT 0 CHECK (paid_out_amount >= 0),
  status text NOT NULL DEFAULT 'held_in_escrow'
    CHECK (status IN ('held_in_escrow','available_for_payout','partially_paid_out','fully_paid_out','disputed','refunded','cancelled')),
  available_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_provider_earnings_payout_sum
    CHECK (allocated_payout_amount + paid_out_amount <= gross_earning)
);

CREATE INDEX IF NOT EXISTS idx_professional_provider_earnings_available
  ON public.professional_provider_earnings
  (professional_provider_user_id, available_at, created_at)
  WHERE status IN ('available_for_payout','partially_paid_out');

-- No direct client access to financial ledger rows. Future SECURITY DEFINER
-- RPCs will expose only owner-scoped, audited operations.
ALTER TABLE public.professional_provider_earnings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.professional_provider_earnings FROM PUBLIC, anon, authenticated;

-- Explicit beneficiary identity; this foundation deliberately permits Talent
-- requests only. Provider payout remains blocked at the database constraint,
-- in addition to the fail-closed trigger, until every consumer is upgraded.
ALTER TABLE public.payout_requests
  ADD COLUMN IF NOT EXISTS beneficiary_kind text,
  ADD COLUMN IF NOT EXISTS beneficiary_user_id uuid
    REFERENCES public.users(id) ON DELETE RESTRICT;

UPDATE public.payout_requests
SET beneficiary_kind = 'talent',
    beneficiary_user_id = talent_id
WHERE beneficiary_kind IS NULL OR beneficiary_user_id IS NULL;

ALTER TABLE public.payout_requests
  ALTER COLUMN beneficiary_kind SET DEFAULT 'talent',
  ALTER COLUMN beneficiary_kind SET NOT NULL,
  ALTER COLUMN beneficiary_user_id SET NOT NULL;

ALTER TABLE public.payout_earnings_allocations
  ADD COLUMN IF NOT EXISTS professional_provider_earning_id uuid;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.payout_requests'::regclass
      AND conname = 'payout_requests_beneficiary_kind_check'
  ) THEN
    ALTER TABLE public.payout_requests
      ADD CONSTRAINT payout_requests_beneficiary_kind_check
      CHECK (beneficiary_kind IN ('talent','professional_provider'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.payout_requests'::regclass
      AND conname = 'payout_requests_beneficiary_identity_check'
  ) THEN
    ALTER TABLE public.payout_requests
      ADD CONSTRAINT payout_requests_beneficiary_identity_check
      CHECK (
        beneficiary_kind = 'talent'
        AND beneficiary_user_id = talent_id
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.payout_earnings_allocations'::regclass
      AND conname = 'payout_allocations_professional_earning_fkey'
  ) THEN
    ALTER TABLE public.payout_earnings_allocations
      ADD CONSTRAINT payout_allocations_professional_earning_fkey
      FOREIGN KEY (professional_provider_earning_id)
      REFERENCES public.professional_provider_earnings(id) ON DELETE RESTRICT;
  END IF;
END;
$migration$;

ALTER TABLE public.payout_earnings_allocations
  DROP CONSTRAINT IF EXISTS payout_earnings_allocations_exactly_one_source;

ALTER TABLE public.payout_earnings_allocations
  ADD CONSTRAINT payout_earnings_allocations_exactly_one_source
  CHECK (
    num_nonnulls(talent_earning_id, affiliate_earning_id, professional_provider_earning_id) = 1
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_payout_professional_earning_alloc
  ON public.payout_earnings_allocations (payout_request_id, professional_provider_earning_id)
  WHERE professional_provider_earning_id IS NOT NULL;

-- Keep allocation writes aligned with the Talent-only payout foundation.
-- Cross-table beneficiary checks cannot be expressed as ordinary CHECK
-- constraints; this trigger locks the request and source row before accepting
-- an allocation. Professional source allocations remain explicitly blocked.
CREATE OR REPLACE FUNCTION public.guard_payout_allocation_beneficiary_foundation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_beneficiary_kind text;
  v_beneficiary_user_id uuid;
  v_talent_id uuid;
  v_source_owner_id uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.payout_request_id IS DISTINCT FROM OLD.payout_request_id
    OR NEW.talent_earning_id IS DISTINCT FROM OLD.talent_earning_id
    OR NEW.affiliate_earning_id IS DISTINCT FROM OLD.affiliate_earning_id
    OR NEW.professional_provider_earning_id IS DISTINCT FROM OLD.professional_provider_earning_id
    OR NEW.allocated_amount IS DISTINCT FROM OLD.allocated_amount
  ) THEN
    RAISE EXCEPTION 'Identitas sumber dan nilai alokasi payout tidak boleh diubah.';
  END IF;

  IF NEW.professional_provider_earning_id IS NOT NULL THEN
    RAISE EXCEPTION 'Alokasi payout provider profesional belum tersedia.';
  END IF;

  SELECT pr.beneficiary_kind, pr.beneficiary_user_id, pr.talent_id
    INTO v_beneficiary_kind, v_beneficiary_user_id, v_talent_id
  FROM public.payout_requests pr
  WHERE pr.id = NEW.payout_request_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_beneficiary_kind IS DISTINCT FROM 'talent'
     OR v_beneficiary_user_id IS DISTINCT FROM v_talent_id THEN
    RAISE EXCEPTION 'Penerima payout tidak sesuai dengan fondasi payout Talent.';
  END IF;

  IF NEW.talent_earning_id IS NOT NULL THEN
    SELECT te.talent_id INTO v_source_owner_id
    FROM public.talent_earnings te
    WHERE te.id = NEW.talent_earning_id
    FOR UPDATE;
  ELSIF NEW.affiliate_earning_id IS NOT NULL THEN
    SELECT tae.talent_id INTO v_source_owner_id
    FROM public.talent_affiliate_earnings tae
    WHERE tae.id = NEW.affiliate_earning_id
    FOR UPDATE;
  ELSE
    RAISE EXCEPTION 'Sumber alokasi payout tidak valid.';
  END IF;

  IF v_source_owner_id IS NULL OR v_source_owner_id IS DISTINCT FROM v_talent_id THEN
    RAISE EXCEPTION 'Sumber saldo payout bukan milik penerima yang sama.';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_payout_allocation_beneficiary_foundation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_payout_allocation_beneficiary_foundation
  ON public.payout_earnings_allocations;
CREATE TRIGGER trg_guard_payout_allocation_beneficiary_foundation
BEFORE INSERT OR UPDATE ON public.payout_earnings_allocations
FOR EACH ROW
EXECUTE FUNCTION public.guard_payout_allocation_beneficiary_foundation();


COMMENT ON TABLE public.professional_provider_earnings IS
  'Professional provider earning subledger. Not yet connected to booking settlement or payout RPC; checkout remains disabled.';
COMMENT ON COLUMN public.payout_requests.beneficiary_kind IS
  'Foundation phase permits Talent only. Provider requests require a later reviewed migration after all consumers are beneficiary-aware.';
COMMENT ON COLUMN public.payout_requests.beneficiary_user_id IS
  'Authenticated account identity of the payout beneficiary; not interchangeable with legacy talent_id.';
COMMENT ON COLUMN public.payout_earnings_allocations.professional_provider_earning_id IS
  'Optional professional provider earning source; allocator and status triggers must be upgraded before any professional allocation is inserted.';
