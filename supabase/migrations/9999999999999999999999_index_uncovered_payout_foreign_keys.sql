-- Cover the five foreign-key columns reported by Supabase performance advisor.
-- These indexes support joins and parent-row updates/deletes without changing data.
CREATE INDEX IF NOT EXISTS idx_payout_earnings_allocations_professional_earning_id
  ON public.payout_earnings_allocations (professional_earning_id);

CREATE INDEX IF NOT EXISTS idx_payout_requests_payout_destination_id
  ON public.payout_requests (payout_destination_id);

CREATE INDEX IF NOT EXISTS idx_payout_requests_professional_provider_user_id
  ON public.payout_requests (professional_provider_user_id);

CREATE INDEX IF NOT EXISTS idx_professional_provider_payout_destinations_reviewed_by_admin_id
  ON public.professional_provider_payout_destinations (reviewed_by_admin_id);

CREATE INDEX IF NOT EXISTS idx_professional_provider_payout_requests_destination_id
  ON public.professional_provider_payout_requests (payout_destination_id);
