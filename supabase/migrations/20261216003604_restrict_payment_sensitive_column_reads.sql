-- Keep payment row visibility scoped by the existing RLS policy while
-- preventing authenticated clients from reading provider callback internals.
-- Client code must request the explicit safe column allowlist; SELECT * is
-- intentionally unavailable to authenticated users.
REVOKE SELECT ON TABLE public.payments FROM authenticated;

GRANT SELECT (
  id,
  booking_id,
  provider,
  payment_method,
  amount,
  payment_status,
  paid_at,
  escrow_released_at,
  created_at,
  updated_at
) ON TABLE public.payments TO authenticated;
