-- Add an isolated, provider-owned earnings ledger for Professional Services.
-- This is intentionally additive: it does not create bookings, accept payments,
-- release escrow, authorize payout, or change the existing Activity ledger.
BEGIN;

CREATE TABLE IF NOT EXISTS public.professional_provider_earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  provider_user_id uuid NOT NULL REFERENCES public.professional_provider_profiles(user_id) ON DELETE RESTRICT,
  gross_earning bigint NOT NULL CHECK (gross_earning >= 0),
  platform_fee_amount bigint NOT NULL CHECK (platform_fee_amount >= 0),
  net_earning bigint NOT NULL CHECK (net_earning >= 0),
  allocated_payout_amount bigint NOT NULL DEFAULT 0 CHECK (allocated_payout_amount >= 0),
  paid_out_amount bigint NOT NULL DEFAULT 0 CHECK (paid_out_amount >= 0),
  status text NOT NULL DEFAULT 'held_in_escrow'
    CHECK (status IN (
      'held_in_escrow',
      'available_for_payout',
      'partially_paid_out',
      'paid_out',
      'disputed',
      'refunded',
      'cancelled'
    )),
  available_at timestamptz,
  status_before_dispute text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_provider_earnings_booking_id_key UNIQUE (booking_id),
  CONSTRAINT professional_provider_earnings_financial_split_check
    CHECK (gross_earning = platform_fee_amount + net_earning),
  CONSTRAINT professional_provider_earnings_payout_bound_check
    CHECK (allocated_payout_amount + paid_out_amount <= net_earning),
  CONSTRAINT professional_provider_earnings_available_status_check
    CHECK (status <> 'available_for_payout' OR available_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_professional_provider_earnings_provider_status
  ON public.professional_provider_earnings(provider_user_id, status, available_at, created_at);

ALTER TABLE public.professional_provider_earnings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_provider_earnings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.professional_provider_earnings TO service_role;

COMMENT ON TABLE public.professional_provider_earnings IS
  'Isolated Professional Services provider earnings ledger. No booking/payment/escrow/payout workflow is activated by this table.';
COMMENT ON COLUMN public.professional_provider_earnings.provider_user_id IS
  'Immutable beneficiary identity from the approved Professional provider profile; not a Talent Activity profile id.';

COMMIT;
