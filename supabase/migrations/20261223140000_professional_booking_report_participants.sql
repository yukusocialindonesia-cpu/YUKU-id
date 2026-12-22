-- Provider-aware booking report participants and Professional Provider escrow holds.
-- Feature branch only. Checkout remains blocked by the release gate migration.
-- Existing activity-booking report behavior is retained in the legacy branch.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS professional_provider_id_snapshot uuid
    REFERENCES public.professional_provider_profiles(user_id) ON DELETE RESTRICT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'bookings_professional_provider_snapshot_required'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_professional_provider_snapshot_required
      CHECK (
        booking_kind <> 'professional_service'
        OR professional_provider_id_snapshot IS NOT NULL
      ) NOT VALID;
  END IF;
END
$$;

COMMENT ON COLUMN public.bookings.professional_provider_id_snapshot IS
  'Immutable provider participant for a Professional Services booking; populated by the future trusted booking RPC.';

ALTER TABLE public.professional_provider_earnings
  ADD COLUMN IF NOT EXISTS status_before_dispute text,
  ADD COLUMN IF NOT EXISTS disputed_available_amount bigint NOT NULL DEFAULT 0;

ALTER TABLE public.professional_provider_earnings
  DROP CONSTRAINT IF EXISTS professional_provider_earnings_status_check;
ALTER TABLE public.professional_provider_earnings
  ADD CONSTRAINT professional_provider_earnings_status_check
  CHECK (status IN (
    'held','available','allocated','partially_allocated',
    'partially_paid','paid','disputed_hold','voided'
  ));

ALTER TABLE public.professional_provider_earnings
  DROP CONSTRAINT IF EXISTS professional_provider_earnings_disputed_amount_check;
ALTER TABLE public.professional_provider_earnings
  ADD CONSTRAINT professional_provider_earnings_disputed_amount_check
  CHECK (
    disputed_available_amount >= 0
    AND disputed_available_amount <= held_amount
  );

CREATE OR REPLACE FUNCTION public.validate_booking_report_and_hold()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking public.bookings%ROWTYPE;
BEGIN
  IF NEW.booking_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = NEW.booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking laporan tidak ditemukan.';
  END IF;

  IF v_booking.booking_kind = 'professional_service' THEN
    IF v_booking.professional_provider_id_snapshot IS NULL
       OR v_booking.professional_talent_service_id IS NULL THEN
      RAISE EXCEPTION 'Peserta penyedia Jasa Profesional pada booking tidak valid.';
    END IF;

    IF NEW.reporter_id = v_booking.customer_id THEN
      IF NEW.reported_user_id <> v_booking.professional_provider_id_snapshot THEN
        RAISE EXCEPTION 'Reported user tidak sesuai dengan penyedia Jasa Profesional pada booking.';
      END IF;
    ELSIF NEW.reporter_id = v_booking.professional_provider_id_snapshot THEN
      IF NEW.reported_user_id <> v_booking.customer_id THEN
        RAISE EXCEPTION 'Reported user tidak sesuai dengan pelanggan pada booking.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Hanya pelanggan dan penyedia pada booking Jasa Profesional yang dapat membuat laporan.';
    END IF;
  ELSE
    IF NEW.reporter_id = v_booking.customer_id THEN
      IF NEW.reported_user_id <> v_booking.talent_id THEN
        RAISE EXCEPTION 'Reported user tidak sesuai dengan peserta booking.';
      END IF;
    ELSIF NEW.reporter_id = v_booking.talent_id THEN
      IF NEW.reported_user_id <> v_booking.customer_id THEN
        RAISE EXCEPTION 'Reported user tidak sesuai dengan peserta booking.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Hanya peserta booking yang dapat membuat laporan terkait booking ini.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.hold_professional_provider_earnings_when_reported()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking_kind text;
BEGIN
  IF NEW.booking_id IS NULL
     OR NEW.status NOT IN (
       'open'::public.report_status_type,
       'investigating'::public.report_status_type
     ) THEN
    RETURN NEW;
  END IF;

  SELECT booking_kind INTO v_booking_kind
  FROM public.bookings
  WHERE id = NEW.booking_id;

  IF v_booking_kind = 'professional_service' THEN
    UPDATE public.professional_provider_earnings
    SET status_before_dispute = COALESCE(status_before_dispute, status),
        disputed_available_amount = disputed_available_amount + available_amount,
        held_amount = held_amount + available_amount,
        available_amount = 0,
        status = 'disputed_hold',
        updated_at = NOW()
    WHERE booking_id = NEW.booking_id
      AND status <> 'voided';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.hold_professional_provider_earnings_when_reported()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_hold_professional_provider_earnings_when_reported
  ON public.reports_complaints;
CREATE TRIGGER trg_hold_professional_provider_earnings_when_reported
AFTER INSERT OR UPDATE OF status ON public.reports_complaints
FOR EACH ROW
EXECUTE FUNCTION public.hold_professional_provider_earnings_when_reported();

CREATE OR REPLACE FUNCTION public.admin_resolve_report(
  p_report_id uuid,
  p_new_status public.report_status_type,
  p_admin_notes text DEFAULT NULL,
  p_hold_booking boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_report public.reports_complaints%ROWTYPE;
  v_booking_kind text;
BEGIN
  IF NOT public.has_admin_permission('support') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin YUKU yang dapat memproses laporan.';
  END IF;

  SELECT * INTO v_report
  FROM public.reports_complaints
  WHERE id = p_report_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Laporan insiden tidak ditemukan.';
  END IF;

  UPDATE public.reports_complaints
  SET status = p_new_status,
      admin_notes = NULLIF(trim(COALESCE(p_admin_notes, '')), ''),
      resolved_by_admin_id = auth.uid()
  WHERE id = p_report_id;

  IF v_report.booking_id IS NOT NULL THEN
    SELECT booking_kind INTO v_booking_kind
    FROM public.bookings
    WHERE id = v_report.booking_id
    FOR UPDATE;

    IF p_hold_booking THEN
      UPDATE public.bookings
      SET status_before_dispute = COALESCE(status_before_dispute, status),
          status = 'disputed_hold'::public.booking_status_type,
          updated_at = NOW()
      WHERE id = v_report.booking_id
        AND status IN (
          'paid_held_in_escrow'::public.booking_status_type,
          'confirmed_by_talent'::public.booking_status_type,
          'in_progress'::public.booking_status_type,
          'completed'::public.booking_status_type
        );

      IF v_booking_kind = 'professional_service' THEN
        UPDATE public.professional_provider_earnings
        SET status_before_dispute = COALESCE(status_before_dispute, status),
            disputed_available_amount = disputed_available_amount + available_amount,
            held_amount = held_amount + available_amount,
            available_amount = 0,
            status = 'disputed_hold',
            updated_at = NOW()
        WHERE booking_id = v_report.booking_id
          AND status <> 'voided';
      END IF;
    ELSIF NOT EXISTS (
      SELECT 1 FROM public.reports_complaints rc
      WHERE rc.booking_id = v_report.booking_id
        AND rc.status IN (
          'open'::public.report_status_type,
          'investigating'::public.report_status_type
        )
    ) THEN
      UPDATE public.bookings
      SET status = status_before_dispute,
          status_before_dispute = NULL,
          updated_at = NOW()
      WHERE id = v_report.booking_id
        AND status = 'disputed_hold'::public.booking_status_type
        AND status_before_dispute IS NOT NULL;

      UPDATE public.talent_earnings
      SET status = COALESCE(status_before_dispute, 'held_in_escrow'::public.talent_earning_status_type),
          status_before_dispute = NULL
      WHERE booking_id = v_report.booking_id
        AND status = 'disputed_hold'::public.talent_earning_status_type;

      UPDATE public.referral_rewards
      SET status = COALESCE(status_before_dispute, 'pending_completion'::public.referral_reward_status_type),
          status_before_dispute = NULL
      WHERE booking_id = v_report.booking_id
        AND status_before_dispute IS NOT NULL;

      IF v_booking_kind = 'professional_service' THEN
        UPDATE public.professional_provider_earnings
        SET available_amount = available_amount + disputed_available_amount,
            held_amount = held_amount - disputed_available_amount,
            disputed_available_amount = 0,
            status = CASE
              WHEN held_amount - disputed_available_amount > 0 THEN 'held'
              WHEN available_amount + disputed_available_amount > 0
                   AND allocated_amount > 0 THEN 'partially_allocated'
              WHEN available_amount + disputed_available_amount > 0
                   AND paid_amount > 0 THEN 'partially_paid'
              WHEN available_amount + disputed_available_amount > 0 THEN 'available'
              WHEN allocated_amount > 0 THEN 'allocated'
              WHEN paid_amount > 0 THEN 'paid'
              ELSE 'held'
            END,
            status_before_dispute = NULL,
            updated_at = NOW()
        WHERE booking_id = v_report.booking_id
          AND status = 'disputed_hold';
      END IF;
    END IF;
  END IF;

  INSERT INTO public.admin_audit_logs (
    admin_user_id, action_type, target_table, target_id, old_data, new_data
  ) VALUES (
    auth.uid(),
    'admin_resolve_report',
    'reports_complaints',
    p_report_id::TEXT,
    jsonb_build_object('status', v_report.status, 'admin_notes', v_report.admin_notes),
    jsonb_build_object('status', p_new_status, 'admin_notes', p_admin_notes, 'hold_booking', p_hold_booking)
  );

  RETURN TRUE;
END;
$function$;
