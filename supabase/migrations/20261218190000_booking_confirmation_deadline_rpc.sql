-- Expose the confirmation deadline only to the Customer or Talent who owns the booking.
-- The policy activation timestamp preserves the rollout grace period for pre-existing paid bookings.
CREATE OR REPLACE FUNCTION public.get_booking_confirmation_deadline(p_booking_id uuid)
RETURNS timestamptz
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_deadline timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT GREATEST(pay.paid_at, policy.activated_at) + interval '30 minutes'
    INTO v_deadline
  FROM public.bookings AS booking
  JOIN public.payments AS pay
    ON pay.booking_id = booking.id
  CROSS JOIN public.booking_confirmation_policy AS policy
  WHERE booking.id = p_booking_id
    AND (booking.customer_id = auth.uid() OR booking.talent_id = auth.uid())
    AND booking.status = 'paid_held_in_escrow'::public.booking_status_type
    AND pay.payment_status = 'settled_held'::public.payment_status_type
    AND pay.paid_at IS NOT NULL
    AND policy.singleton = true
  ORDER BY pay.paid_at DESC
  LIMIT 1;

  RETURN v_deadline;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_booking_confirmation_deadline(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_booking_confirmation_deadline(uuid) TO authenticated;
