-- Reconcile the Professional provider ledger already present in Production
-- with canonical migration history. Additive schema only; no workflow is enabled.

CREATE TABLE IF NOT EXISTS public.professional_provider_earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE RESTRICT,
  provider_user_id uuid NOT NULL REFERENCES public.professional_provider_profiles(user_id) ON DELETE RESTRICT,
  gross_earning bigint NOT NULL CHECK (gross_earning >= 0),
  platform_fee_amount bigint NOT NULL CHECK (platform_fee_amount >= 0),
  net_earning bigint NOT NULL CHECK (net_earning >= 0),
  allocated_payout_amount bigint NOT NULL DEFAULT 0 CHECK (allocated_payout_amount >= 0),
  paid_out_amount bigint NOT NULL DEFAULT 0 CHECK (paid_out_amount >= 0),
  status text NOT NULL DEFAULT 'held_in_escrow'
    CHECK (status IN ('held_in_escrow','available_for_payout','partially_paid_out','paid_out','disputed','refunded','cancelled')),
  available_at timestamptz,
  status_before_dispute text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_provider_earnings_financial_split_check CHECK (gross_earning = platform_fee_amount + net_earning),
  CONSTRAINT professional_provider_earnings_payout_bound_check CHECK (allocated_payout_amount + paid_out_amount <= net_earning),
  CONSTRAINT professional_provider_earnings_available_status_check CHECK (status <> 'available_for_payout' OR available_at IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS public.professional_provider_payout_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_number varchar NOT NULL UNIQUE,
  provider_user_id uuid NOT NULL REFERENCES public.professional_provider_profiles(user_id) ON DELETE RESTRICT,
  amount bigint NOT NULL CHECK (amount >= 100000),
  bank_name varchar NOT NULL,
  bank_account_number varchar NOT NULL,
  bank_account_holder_name varchar NOT NULL,
  idempotency_key uuid NOT NULL UNIQUE,
  payout_status text NOT NULL DEFAULT 'requested' CHECK (payout_status IN ('requested','processing','rejected','paid')),
  rejection_reason text,
  processed_by_admin_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  payout_provider_ref varchar UNIQUE,
  processed_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_provider_payout_paid_reference_check CHECK (payout_status <> 'paid' OR (payout_provider_ref IS NOT NULL AND paid_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS public.professional_provider_payout_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_request_id uuid NOT NULL REFERENCES public.professional_provider_payout_requests(id) ON DELETE RESTRICT,
  earning_id uuid NOT NULL REFERENCES public.professional_provider_earnings(id) ON DELETE RESTRICT,
  allocated_amount bigint NOT NULL CHECK (allocated_amount > 0),
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','paid','released')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_provider_payout_allocation_unique UNIQUE (payout_request_id, earning_id)
);

CREATE INDEX IF NOT EXISTS idx_professional_provider_earnings_provider_status
  ON public.professional_provider_earnings(provider_user_id, status, available_at, created_at);
CREATE INDEX IF NOT EXISTS idx_professional_provider_payout_owner
  ON public.professional_provider_payout_requests(provider_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_professional_provider_payout_queue
  ON public.professional_provider_payout_requests(payout_status, created_at);
CREATE INDEX IF NOT EXISTS idx_professional_provider_payout_alloc_earning
  ON public.professional_provider_payout_allocations(earning_id, status);

CREATE OR REPLACE FUNCTION public.guard_professional_provider_earning_source()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $function$
DECLARE v_booking record;
BEGIN
  IF TG_OP = 'UPDATE'
     AND (NEW.booking_id IS DISTINCT FROM OLD.booking_id
       OR NEW.provider_user_id IS DISTINCT FROM OLD.provider_user_id) THEN
    RAISE EXCEPTION 'Identitas booking dan penyedia pada ledger Profesional tidak dapat diubah.' USING ERRCODE = '55000';
  END IF;
  SELECT booking_kind, professional_provider_user_id_snapshot,
         gross_amount, platform_fee_amount, talent_gross_share
    INTO v_booking FROM public.bookings WHERE id = NEW.booking_id FOR KEY SHARE;
  IF NOT FOUND OR v_booking.booking_kind <> 'professional_service'
     OR v_booking.professional_provider_user_id_snapshot IS DISTINCT FROM NEW.provider_user_id THEN
    RAISE EXCEPTION 'Ledger hanya boleh terhubung ke booking Profesional dan penyedia yang tercatat pada snapshot booking.' USING ERRCODE = '23514';
  END IF;
  IF NEW.gross_earning <> v_booking.gross_amount
     OR NEW.platform_fee_amount <> v_booking.platform_fee_amount
     OR NEW.net_earning <> v_booking.talent_gross_share
     OR NEW.platform_fee_amount <> round(NEW.gross_earning * 0.20)::bigint
     OR NEW.net_earning <> NEW.gross_earning - round(NEW.gross_earning * 0.20)::bigint THEN
    RAISE EXCEPTION 'Ledger Profesional harus sama dengan snapshot booking dan pembagian 20%% YUKU / 80%% penyedia.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$;

DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.professional_provider_earnings'::regclass
      AND tgname = 'trg_guard_professional_provider_earning_source' AND NOT tgisinternal) THEN
    CREATE TRIGGER trg_guard_professional_provider_earning_source
      BEFORE INSERT OR UPDATE OF booking_id, provider_user_id, gross_earning, platform_fee_amount, net_earning
      ON public.professional_provider_earnings
      FOR EACH ROW EXECUTE FUNCTION public.guard_professional_provider_earning_source();
  END IF;
END;
$migration$;

ALTER TABLE public.professional_provider_earnings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional_provider_payout_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional_provider_payout_allocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_provider_earnings, public.professional_provider_payout_requests,
  public.professional_provider_payout_allocations FROM anon, authenticated;
GRANT ALL ON public.professional_provider_earnings, public.professional_provider_payout_requests,
  public.professional_provider_payout_allocations TO service_role;
