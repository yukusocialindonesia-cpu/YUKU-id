-- Read-only, provider-scoped finance summary for the Professional dashboard.
-- This does not create bookings, settle payments, release escrow, or initiate payouts.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_my_professional_provider_finance_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_available bigint := 0;
  v_held bigint := 0;
  v_disputed bigint := 0;
  v_paid bigint := 0;
  v_pending_payout bigint := 0;
  v_payouts jsonb := '[]'::jsonb;
  v_completions jsonb := '[]'::jsonb;
  v_deliverables jsonb := '[]'::jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id = p.user_id
    WHERE p.user_id = v_actor
      AND u.account_status::text = 'active'
  ) THEN
    RAISE EXCEPTION 'Akun penyedia Profesional aktif tidak ditemukan.' USING ERRCODE = '42501';
  END IF;

  SELECT
    coalesce(sum(CASE WHEN e.status IN ('available_for_payout','partially_paid_out')
      THEN e.net_earning - e.allocated_payout_amount - e.paid_out_amount ELSE 0 END),0)::bigint,
    coalesce(sum(CASE WHEN e.status = 'held_in_escrow'
      THEN e.net_earning - e.allocated_payout_amount - e.paid_out_amount ELSE 0 END),0)::bigint,
    coalesce(sum(CASE WHEN e.status = 'disputed'
      THEN e.net_earning - e.allocated_payout_amount - e.paid_out_amount ELSE 0 END),0)::bigint,
    coalesce(sum(e.paid_out_amount),0)::bigint
  INTO v_available, v_held, v_disputed, v_paid
  FROM public.professional_provider_earnings e
  WHERE e.provider_user_id = v_actor;

  SELECT coalesce(sum(r.amount),0)::bigint
  INTO v_pending_payout
  FROM public.professional_provider_payout_requests r
  WHERE r.provider_user_id = v_actor
    AND r.payout_status IN ('requested','processing');

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', x.id,
    'payout_number', x.payout_number,
    'amount', x.amount,
    'status', x.payout_status,
    'rejection_reason', x.rejection_reason,
    'created_at', x.created_at,
    'paid_at', x.paid_at
  ) ORDER BY x.created_at DESC),'[]'::jsonb)
  INTO v_payouts
  FROM (
    SELECT id,payout_number,amount,payout_status,rejection_reason,created_at,paid_at
    FROM public.professional_provider_payout_requests
    WHERE provider_user_id = v_actor
    ORDER BY created_at DESC
    LIMIT 20
  ) x;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', x.id,
    'booking_id', x.booking_id,
    'status', x.status,
    'submitted_at', x.submitted_at,
    'customer_response_deadline', x.customer_response_deadline,
    'customer_confirmed_at', x.customer_confirmed_at
  ) ORDER BY x.submitted_at DESC),'[]'::jsonb)
  INTO v_completions
  FROM (
    SELECT id,booking_id,status,submitted_at,customer_response_deadline,customer_confirmed_at
    FROM public.professional_completion_requests
    WHERE provider_user_id = v_actor
    ORDER BY submitted_at DESC
    LIMIT 20
  ) x;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', x.id,
    'booking_id', x.booking_id,
    'version', x.version,
    'status', x.status,
    'submitted_at', x.submitted_at,
    'customer_decision_at', x.customer_decision_at,
    'customer_feedback', x.customer_feedback,
    'updated_at', x.updated_at
  ) ORDER BY x.updated_at DESC),'[]'::jsonb)
  INTO v_deliverables
  FROM (
    SELECT id,booking_id,version,status,submitted_at,customer_decision_at,customer_feedback,updated_at
    FROM public.professional_project_deliverables
    WHERE provider_user_id = v_actor
    ORDER BY updated_at DESC
    LIMIT 20
  ) x;

  RETURN jsonb_build_object(
    'available_balance', v_available,
    'held_balance', v_held,
    'disputed_balance', v_disputed,
    'paid_out_total', v_paid,
    'pending_payout_total', v_pending_payout,
    'payout_requests', v_payouts,
    'completion_requests', v_completions,
    'project_deliverables', v_deliverables
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_professional_provider_finance_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_professional_provider_finance_summary() TO authenticated;

COMMENT ON FUNCTION public.get_my_professional_provider_finance_summary() IS
  'Returns only the authenticated Professional provider own balances and recent payout/completion/project status. Read-only; no payment or escrow state changes.';

COMMIT;
