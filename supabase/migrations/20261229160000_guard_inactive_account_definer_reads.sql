-- SECURITY DEFINER routines bypass table RLS. Keep user-scoped read RPCs
-- aligned with the restrictive account_status_active_guard policies.
-- Pending-verification accounts remain eligible for onboarding reads; suspended
-- and banned accounts are denied by private.is_current_user_active().

CREATE OR REPLACE FUNCTION public.get_my_customer_cancellation_cases()
RETURNS TABLE(
  case_id uuid,
  booking_id uuid,
  gross_amount bigint,
  automatic_refund_amount bigint,
  retained_pending_admin_amount bigint,
  policy_code text,
  case_status text,
  admin_decision text,
  admin_hold_until timestamp with time zone,
  created_at timestamp with time zone,
  resolved_at timestamp with time zone
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT c.id, c.booking_id, c.gross_amount, c.automatic_refund_amount,
         c.retained_pending_admin_amount, c.policy_code, c.status,
         c.admin_decision, c.admin_hold_until, c.created_at, c.resolved_at
  FROM public.customer_cancellation_cases c
  WHERE auth.uid() IS NOT NULL
    AND private.is_current_user_active()
    AND c.customer_id = auth.uid()
  ORDER BY c.created_at DESC;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_professional_payout_destination()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_actor IS NULL OR NOT private.is_current_user_active() THEN
    RAISE EXCEPTION 'Akun tidak aktif atau sesi login tidak tersedia.'
      USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'id', d.id,
    'bank_name', d.bank_name,
    'account_holder_name', d.bank_account_holder_name,
    'masked_account_number', CASE
      WHEN length(d.bank_account_number) <= 4 THEN d.bank_account_number
      ELSE repeat('•', length(d.bank_account_number) - 4) || right(d.bank_account_number, 4)
    END,
    'status', d.status,
    'rejection_reason', d.rejection_reason,
    'submitted_at', d.submitted_at,
    'reviewed_at', d.reviewed_at
  ) INTO v_result
  FROM public.professional_provider_payout_destinations d
  WHERE d.provider_user_id = v_actor
  ORDER BY d.submitted_at DESC
  LIMIT 1;

  RETURN coalesce(v_result, '{}'::jsonb);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_talent_payout_destination()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor uuid := auth.uid();
  result jsonb;
BEGIN
  IF actor IS NULL OR NOT private.is_current_user_active() THEN
    RAISE EXCEPTION 'Akun tidak aktif atau sesi login tidak tersedia.'
      USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'id', d.id,
    'bank_name', d.bank_name,
    'account_holder_name', d.bank_account_holder_name,
    'masked_account_number', CASE
      WHEN length(d.bank_account_number) <= 4 THEN d.bank_account_number
      ELSE repeat('•', length(d.bank_account_number) - 4) || right(d.bank_account_number, 4)
    END,
    'status', d.status,
    'rejection_reason', d.rejection_reason,
    'submitted_at', d.submitted_at,
    'reviewed_at', d.reviewed_at
  ) INTO result
  FROM public.talent_payout_destinations d
  WHERE d.talent_id = actor
  ORDER BY d.submitted_at DESC
  LIMIT 1;

  RETURN coalesce(result, '{}'::jsonb);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_booking_confirmation_deadline(p_booking_id uuid)
RETURNS timestamp with time zone
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_deadline timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_current_user_active() THEN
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

CREATE OR REPLACE FUNCTION public.get_bank_transfer_instructions(p_booking_id uuid)
RETURNS TABLE(
  bank_name text,
  account_number text,
  account_holder text,
  instructions text,
  gross_amount bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_settings public.bank_transfer_settings%ROWTYPE;
  v_snapshot public.bank_transfer_payment_instructions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_current_user_active() THEN
    RAISE EXCEPTION 'Akun tidak aktif atau sesi login tidak tersedia.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND OR v_booking.customer_id <> auth.uid() THEN
    RAISE EXCEPTION 'Booking tidak ditemukan.';
  END IF;

  IF v_booking.status <> 'pending_payment'::public.booking_status_type
     OR v_booking.payment_expires_at <= NOW() THEN
    RAISE EXCEPTION 'Booking tidak lagi dapat menerima pembayaran.';
  END IF;

  SELECT * INTO v_settings
  FROM public.bank_transfer_settings
  WHERE id = TRUE
  FOR SHARE;

  IF NOT FOUND OR NOT v_settings.is_active THEN
    -- Existing booking snapshots remain usable after Admin deactivates or changes
    -- the current account, but only for an active account owner.
    SELECT * INTO v_snapshot
    FROM public.bank_transfer_payment_instructions i
    WHERE i.booking_id = p_booking_id;

    IF FOUND THEN
      RETURN QUERY SELECT
        v_snapshot.bank_name,
        v_snapshot.account_number,
        v_snapshot.account_holder,
        v_snapshot.instructions,
        v_booking.gross_amount;
      RETURN;
    END IF;

    RAISE EXCEPTION 'Transfer bank sedang tidak aktif.';
  END IF;

  PERFORM public.claim_booking_payment_route(p_booking_id, 'manual_bank_transfer');

  INSERT INTO public.bank_transfer_payment_instructions
    (booking_id, bank_name, account_number, account_holder, instructions)
  VALUES
    (p_booking_id, v_settings.bank_name, v_settings.account_number,
     v_settings.account_holder, v_settings.instructions)
  ON CONFLICT (booking_id) DO NOTHING;

  RETURN QUERY
  SELECT i.bank_name, i.account_number, i.account_holder,
         i.instructions, v_booking.gross_amount
  FROM public.bank_transfer_payment_instructions i
  WHERE i.booking_id = p_booking_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_community_deletable_content()
RETURNS TABLE(content_type text, content_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT 'post'::text, p.id
  FROM public.community_posts p
  WHERE auth.uid() IS NOT NULL
    AND private.is_current_user_active()
    AND (p.author_id = auth.uid() OR private.community_can_moderate())
    AND p.status = 'published'
  UNION ALL
  SELECT 'comment'::text, c.id
  FROM public.community_comments c
  WHERE auth.uid() IS NOT NULL
    AND private.is_current_user_active()
    AND (c.author_id = auth.uid() OR private.community_can_moderate())
    AND c.status = 'published';
$function$;
