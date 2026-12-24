-- Correct the Admin overview's active-booking metric for the actual booking_status_type enum.
-- The enum uses confirmed_by_talent; the legacy literal 'confirmed' raises 22P02
-- and makes the entire Super Admin dashboard RPC fail.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_admin_dashboard_overview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses Ditolak: Anda tidak memiliki akses ke metrik Admin YUKU.'
      USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'total_talents', (SELECT count(*) FROM public.talent_profiles),
    'approved_talents', (SELECT count(*) FROM public.talent_profiles WHERE is_approved IS TRUE),
    'pending_talents', (SELECT count(*) FROM public.talent_profiles WHERE is_approved IS FALSE),
    'total_customers', (SELECT count(*) FROM public.customer_profiles),
    'total_bookings', (SELECT count(*) FROM public.bookings),
    'completed_bookings', (
      SELECT count(*) FROM public.bookings WHERE status = 'completed'::public.booking_status_type
    ),
    'active_bookings', (
      SELECT count(*)
      FROM public.bookings
      WHERE status IN (
        'paid_held_in_escrow'::public.booking_status_type,
        'confirmed_by_talent'::public.booking_status_type,
        'in_progress'::public.booking_status_type
      )
    ),
    'gross_volume', coalesce((
      SELECT sum(gross_amount) FROM public.bookings
      WHERE status = 'completed'::public.booking_status_type
    ), 0),
    'platform_revenue', coalesce((
      SELECT sum(platform_fee_amount) FROM public.bookings
      WHERE status = 'completed'::public.booking_status_type
    ), 0),
    'talent_payouts_pending', coalesce((
      SELECT sum(amount) FROM public.payout_requests
      WHERE payout_status = 'requested'
    ), 0),
    'talent_payouts_paid', coalesce((
      SELECT sum(amount) FROM public.payout_requests
      WHERE payout_status = 'completed_provider_confirmed'::public.payout_status_type
    ), 0)
  ) INTO v_result;

  RETURN v_result;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_overview() TO authenticated;

COMMIT;
