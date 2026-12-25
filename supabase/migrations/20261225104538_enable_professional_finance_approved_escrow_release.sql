ALTER TABLE public.professional_completion_requests
  DROP CONSTRAINT IF EXISTS professional_completion_requests_status_check;
ALTER TABLE public.professional_completion_requests
  ADD CONSTRAINT professional_completion_requests_status_check
  CHECK (status = ANY (ARRAY[
    'awaiting_customer','customer_confirmed_pending_finance','admin_review_required',
    'admin_approved_pending_finance','finance_released','admin_rejected','withdrawn'
  ]));

CREATE OR REPLACE FUNCTION public.guard_professional_booking_completion_disabled()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.booking_kind = 'professional_service'
     AND NEW.status = 'completed'::public.booking_status_type THEN
    IF TG_OP <> 'UPDATE'
       OR OLD.status <> 'in_progress'::public.booking_status_type
       OR NOT EXISTS (
         SELECT 1 FROM public.professional_completion_requests r
         WHERE r.booking_id = NEW.id
           AND r.status = 'admin_approved_pending_finance'
       ) THEN
      RAISE EXCEPTION 'Penyelesaian Profesional wajib melalui persetujuan Finance.'
        USING ERRCODE='55000';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_activity_only_booking_payment_path()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking_kind text;
BEGIN
  IF TG_TABLE_NAME = 'bookings' THEN
    IF TG_OP = 'UPDATE'
       AND NEW.booking_kind IS DISTINCT FROM OLD.booking_kind THEN
      RAISE EXCEPTION 'Jenis booking tidak dapat diubah setelah dibuat.';
    END IF;
    IF NEW.booking_kind IS DISTINCT FROM 'activity' THEN
      IF NEW.payment_route IS NOT NULL THEN
        RAISE EXCEPTION 'Pembayaran Jasa Profesional belum tersedia.';
      END IF;
      IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status
         AND NOT (
           NEW.status = 'completed'::public.booking_status_type
           AND OLD.status = 'in_progress'::public.booking_status_type
           AND EXISTS (
             SELECT 1 FROM public.professional_completion_requests r
             WHERE r.booking_id = NEW.id
               AND r.status = 'admin_approved_pending_finance'
           )
         ) THEN
        RAISE EXCEPTION 'Perubahan status Profesional hanya diizinkan setelah persetujuan Finance.'
          USING ERRCODE='55000';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  SELECT b.booking_kind INTO v_booking_kind
  FROM public.bookings b WHERE b.id = NEW.booking_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking tidak ditemukan.';
  END IF;
  IF v_booking_kind IS DISTINCT FROM 'activity' THEN
    IF TG_OP = 'UPDATE'
       AND OLD.payment_status = 'settled_held'::public.payment_status_type
       AND NEW.payment_status = 'released_to_talent'::public.payment_status_type
       AND EXISTS (
         SELECT 1 FROM public.professional_completion_requests r
         WHERE r.booking_id = NEW.booking_id
           AND r.status = 'admin_approved_pending_finance'
       ) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Jalur pembayaran Profesional hanya mengizinkan pelepasan escrow setelah persetujuan Finance.'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_professional_payment_lifecycle_disabled()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET row_security TO 'off'
AS $function$
DECLARE
  v_booking_kind text;
BEGIN
  SELECT b.booking_kind INTO v_booking_kind
  FROM public.bookings b
  WHERE b.id = NEW.booking_id
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking pembayaran tidak ditemukan.' USING ERRCODE='23503';
  END IF;

  IF v_booking_kind = 'professional_service' THEN
    IF TG_OP = 'UPDATE'
       AND OLD.payment_status = 'settled_held'::public.payment_status_type
       AND NEW.payment_status = 'released_to_talent'::public.payment_status_type
       AND NEW.amount = OLD.amount
       AND NEW.provider IS NOT DISTINCT FROM OLD.provider
       AND NEW.provider_charge_id IS NOT DISTINCT FROM OLD.provider_charge_id
       AND NEW.payment_method IS NOT DISTINCT FROM OLD.payment_method
       AND NEW.escrow_released_at IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM public.professional_completion_requests r
         WHERE r.booking_id = NEW.booking_id
           AND r.status = 'admin_approved_pending_finance'
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.reports_complaints rc
         WHERE rc.booking_id = NEW.booking_id
           AND rc.status IN ('open'::public.report_status_type,'investigating'::public.report_status_type)
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.refunds rf
         WHERE rf.booking_id = NEW.booking_id
           AND rf.status IN ('requested'::public.refund_status_type,'approved'::public.refund_status_type)
       ) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Pembayaran Profesional hanya dapat melepas escrow setelah persetujuan Finance tanpa sengketa/refund aktif.'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.process_escrow_release()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_count integer := 0;
  v_rec record;
BEGIN
  IF session_user NOT IN ('postgres', 'supabase_admin')
     AND COALESCE(auth.jwt() ->> 'role', '') <> 'service_role'
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: pelepasan escrow hanya untuk backend tepercaya.';
  END IF;

  -- Existing Activity settlement path; intentionally preserved.
  FOR v_rec IN
    SELECT b.id AS booking_id
    FROM public.bookings b
    WHERE b.booking_kind = 'activity'
      AND b.status = 'completed'::public.booking_status_type
      AND COALESCE(b.escrow_release_scheduled_at, b.completion_confirmed_at) <= NOW()
      AND NOT EXISTS (
        SELECT 1 FROM public.reports_complaints rc
        WHERE rc.booking_id = b.id
          AND rc.status IN ('open'::public.report_status_type,'investigating'::public.report_status_type)
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.refunds r
        WHERE r.booking_id = b.id
          AND r.status IN ('requested'::public.refund_status_type,'approved'::public.refund_status_type)
      )
      AND EXISTS (
        SELECT 1 FROM public.payments p
        WHERE p.booking_id = b.id
          AND p.payment_status = 'settled_held'::public.payment_status_type
      )
      AND EXISTS (
        SELECT 1 FROM public.talent_earnings te
        WHERE te.booking_id = b.id
          AND te.status = 'held_in_escrow'::public.talent_earning_status_type
      )
      AND EXISTS (SELECT 1 FROM public.commission_records cr WHERE cr.booking_id = b.id)
    FOR UPDATE OF b SKIP LOCKED
  LOOP
    UPDATE public.talent_earnings
    SET status = 'available_for_payout'::public.talent_earning_status_type,
        available_at = COALESCE(available_at, NOW())
    WHERE booking_id = v_rec.booking_id
      AND status = 'held_in_escrow'::public.talent_earning_status_type;

    UPDATE public.referral_rewards
    SET status = 'credited'::public.referral_reward_status_type,
        credited_at = COALESCE(credited_at, NOW())
    WHERE booking_id = v_rec.booking_id
      AND status = 'pending_completion'::public.referral_reward_status_type;

    UPDATE public.payments
    SET escrow_released_at = COALESCE(escrow_released_at, NOW()),
        payment_status = 'released_to_talent'::public.payment_status_type,
        updated_at = NOW()
    WHERE booking_id = v_rec.booking_id
      AND payment_status = 'settled_held'::public.payment_status_type;
    v_count := v_count + 1;
  END LOOP;

  -- Professional services are released only after Finance explicitly approves
  -- customer confirmation or the 24-hour timeout review.
  FOR v_rec IN
    SELECT b.id AS booking_id, r.id AS completion_request_id
    FROM public.bookings b
    JOIN public.professional_completion_requests r ON r.booking_id = b.id
    WHERE b.booking_kind = 'professional_service'
      AND b.status = 'in_progress'::public.booking_status_type
      AND r.status = 'admin_approved_pending_finance'
      AND r.provider_user_id = b.professional_provider_user_id_snapshot
      AND r.customer_user_id = b.customer_id
      AND NOT EXISTS (
        SELECT 1 FROM public.reports_complaints rc
        WHERE rc.booking_id = b.id
          AND rc.status IN ('open'::public.report_status_type,'investigating'::public.report_status_type)
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.refunds rf
        WHERE rf.booking_id = b.id
          AND rf.status IN ('requested'::public.refund_status_type,'approved'::public.refund_status_type)
      )
      AND EXISTS (
        SELECT 1 FROM public.payments p
        WHERE p.booking_id = b.id
          AND p.payment_status = 'settled_held'::public.payment_status_type
      )
      AND EXISTS (
        SELECT 1 FROM public.professional_provider_earnings pe
        WHERE pe.booking_id = b.id
          AND pe.provider_user_id = r.provider_user_id
          AND pe.status = 'held_in_escrow'
          AND pe.allocated_payout_amount = 0
          AND pe.paid_out_amount = 0
      )
    FOR UPDATE OF b, r SKIP LOCKED
  LOOP
    UPDATE public.payments
    SET escrow_released_at = COALESCE(escrow_released_at, NOW()),
        payment_status = 'released_to_talent'::public.payment_status_type,
        updated_at = NOW()
    WHERE booking_id = v_rec.booking_id
      AND payment_status = 'settled_held'::public.payment_status_type;

    UPDATE public.professional_provider_earnings
    SET status = 'available_for_payout',
        available_at = COALESCE(available_at, NOW())
    WHERE booking_id = v_rec.booking_id
      AND status = 'held_in_escrow';

    UPDATE public.bookings
    SET status = 'completed'::public.booking_status_type,
        updated_at = NOW()
    WHERE id = v_rec.booking_id
      AND status = 'in_progress'::public.booking_status_type;

    UPDATE public.professional_completion_requests
    SET status = 'finance_released',
        admin_note = concat_ws(E'\n', nullif(admin_note,''), 'Finance menyetujui penyelesaian dan escrow telah dilepas.')
    WHERE id = v_rec.completion_request_id
      AND status = 'admin_approved_pending_finance';

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$function$;