REVOKE INSERT ON TABLE public.payout_requests FROM authenticated;
REVOKE INSERT (
  payout_number, talent_id, amount, bank_name, bank_account_number,
  bank_account_holder_name, payout_provider, payout_status
) ON TABLE public.payout_requests FROM authenticated;
DROP POLICY IF EXISTS "payout_requests_insert_talent" ON public.payout_requests;
REVOKE ALL ON FUNCTION public.request_talent_payout(BIGINT, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_talent_payout(BIGINT, TEXT, TEXT, TEXT, UUID) TO authenticated;
COMMENT ON FUNCTION public.request_talent_payout(BIGINT, TEXT, TEXT, TEXT, UUID) IS
'Sole authenticated entry point for Talent payout requests; validates eligibility, idempotency and balance allocation.';
