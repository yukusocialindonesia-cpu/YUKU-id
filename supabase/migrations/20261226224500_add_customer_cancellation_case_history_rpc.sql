CREATE OR REPLACE FUNCTION public.get_my_customer_cancellation_cases()
RETURNS TABLE (
  case_id uuid,
  booking_id uuid,
  gross_amount bigint,
  automatic_refund_amount bigint,
  retained_pending_admin_amount bigint,
  policy_code text,
  case_status text,
  admin_decision text,
  admin_hold_until timestamptz,
  created_at timestamptz,
  resolved_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT c.id, c.booking_id, c.gross_amount, c.automatic_refund_amount,
         c.retained_pending_admin_amount, c.policy_code, c.status,
         c.admin_decision, c.admin_hold_until, c.created_at, c.resolved_at
  FROM public.customer_cancellation_cases c
  WHERE auth.uid() IS NOT NULL
    AND c.customer_id = auth.uid()
  ORDER BY c.created_at DESC;
$function$;

REVOKE ALL ON FUNCTION public.get_my_customer_cancellation_cases() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_customer_cancellation_cases() TO authenticated;
