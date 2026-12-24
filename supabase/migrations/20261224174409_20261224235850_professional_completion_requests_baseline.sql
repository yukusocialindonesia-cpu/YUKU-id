-- Reconstruct the pre-existing Production table so a blank local replay has the same
-- Professional completion-request contract. Production already has this table;
-- this migration is intentionally idempotent and does not expose direct client writes.

CREATE TABLE IF NOT EXISTS public.professional_completion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  provider_user_id uuid NOT NULL REFERENCES public.professional_provider_profiles(user_id) ON DELETE RESTRICT,
  customer_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  provider_note text,
  evidence_urls text[] NOT NULL DEFAULT ARRAY[]::text[],
  submitted_at timestamptz NOT NULL DEFAULT now(),
  customer_response_deadline timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  customer_confirmed_at timestamptz,
  status text NOT NULL DEFAULT 'awaiting_customer',
  admin_reviewed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  admin_reviewed_at timestamptz,
  admin_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_completion_deadline_check
    CHECK (customer_response_deadline > submitted_at),
  CONSTRAINT professional_completion_customer_confirm_check
    CHECK (
      status NOT IN ('customer_confirmed_pending_finance','admin_approved_pending_finance')
      OR customer_confirmed_at IS NOT NULL
    ),
  CONSTRAINT professional_completion_requests_status_check
    CHECK (status IN (
      'awaiting_customer',
      'customer_confirmed_pending_finance',
      'admin_review_required',
      'admin_approved_pending_finance',
      'admin_rejected',
      'withdrawn'
    ))
);

CREATE UNIQUE INDEX IF NOT EXISTS professional_completion_requests_pkey
  ON public.professional_completion_requests(id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_professional_completion_one_active_booking
  ON public.professional_completion_requests(booking_id)
  WHERE status NOT IN ('admin_rejected','withdrawn');
CREATE INDEX IF NOT EXISTS idx_professional_completion_admin_queue
  ON public.professional_completion_requests(status, customer_response_deadline);
CREATE INDEX IF NOT EXISTS idx_professional_completion_requests_admin_reviewed_by
  ON public.professional_completion_requests(admin_reviewed_by);
CREATE INDEX IF NOT EXISTS idx_professional_completion_requests_customer_user_id
  ON public.professional_completion_requests(customer_user_id);
CREATE INDEX IF NOT EXISTS idx_professional_completion_requests_provider_user_id
  ON public.professional_completion_requests(provider_user_id);

ALTER TABLE public.professional_completion_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.professional_completion_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.professional_completion_requests TO service_role;

COMMENT ON TABLE public.professional_completion_requests
  IS 'Private Professional completion submissions; accessed through SECURITY DEFINER RPCs and trusted service role only.';
