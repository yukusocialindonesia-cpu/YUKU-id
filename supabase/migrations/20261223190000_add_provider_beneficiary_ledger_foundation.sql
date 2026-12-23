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

-- Explicit beneficiary identity; legacy requests are backfilled to their
-- existing Talent account identity. The legacy talent_id FK remains required.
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
        (beneficiary_kind = 'talent' AND beneficiary_user_id = talent_id)
        OR
        (beneficiary_kind = 'professional_provider' AND beneficiary_user_id IS NOT NULL)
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

COMMENT ON TABLE public.professional_provider_earnings IS
  'Professional provider earning subledger. Not yet connected to booking settlement or payout RPC; checkout remains disabled.';
COMMENT ON COLUMN public.payout_requests.beneficiary_kind IS
  'Explicit payout beneficiary type. Existing rows are Talent; professional requests remain disabled pending verified destination and shared allocator.';
COMMENT ON COLUMN public.payout_requests.beneficiary_user_id IS
  'Authenticated account identity of the payout beneficiary; not interchangeable with legacy talent_id.';
COMMENT ON COLUMN public.payout_earnings_allocations.professional_provider_earning_id IS
  'Optional professional provider earning source; allocator and status triggers must be upgraded before any professional allocation is inserted.';
