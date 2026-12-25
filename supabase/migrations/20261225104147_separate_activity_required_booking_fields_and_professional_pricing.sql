ALTER TABLE public.bookings
  ALTER COLUMN activity_category_id DROP NOT NULL,
  ALTER COLUMN booking_mode DROP NOT NULL,
  ALTER COLUMN start_time DROP NOT NULL,
  ALTER COLUMN end_time DROP NOT NULL,
  ALTER COLUMN duration_hours DROP NOT NULL,
  ALTER COLUMN meeting_location_name DROP NOT NULL,
  ALTER COLUMN hourly_rate_snapshot DROP NOT NULL;

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_duration_hours_check,
  DROP CONSTRAINT IF EXISTS bookings_hourly_rate_snapshot_check,
  DROP CONSTRAINT IF EXISTS check_booking_times;

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_activity_fields_required_check CHECK (
    booking_kind <> 'activity' OR (
      activity_category_id IS NOT NULL
      AND booking_mode IS NOT NULL
      AND start_time IS NOT NULL
      AND end_time IS NOT NULL
      AND end_time > start_time
      AND duration_hours IS NOT NULL
      AND duration_hours > 0
      AND meeting_location_name IS NOT NULL
      AND length(btrim(meeting_location_name)) > 0
      AND hourly_rate_snapshot IS NOT NULL
      AND hourly_rate_snapshot > 0
    )
  ),
  ADD CONSTRAINT bookings_professional_fields_exclude_activity_check CHECK (
    booking_kind <> 'professional_service' OR (
      activity_category_id IS NULL
      AND booking_mode IS NULL
      AND start_time IS NULL
      AND end_time IS NULL
      AND duration_hours IS NULL
      AND meeting_location_name IS NULL
      AND hourly_rate_snapshot IS NULL
    )
  );

CREATE OR REPLACE FUNCTION public.calculate_booking_financials()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_hourly_rate BIGINT;
  v_custom_rate BIGINT;
  v_online_chat_rate BIGINT;
BEGIN
  PERFORM public.expire_stale_booking_reservations();

  IF NEW.booking_kind = 'professional_service' THEN
    IF NEW.professional_pricing_unit_snapshot = 'per_project' THEN
      RAISE EXCEPTION 'Jasa berbasis proyek wajib melalui persetujuan penawaran dan kontrak proyek.'
        USING ERRCODE = '55000';
    END IF;

    IF NEW.professional_quantity_snapshot IS NULL OR NEW.professional_quantity_snapshot <= 0
       OR NEW.professional_unit_rate_snapshot IS NULL OR NEW.professional_unit_rate_snapshot <= 0 THEN
      RAISE EXCEPTION 'Snapshot harga dan kuantitas Jasa Profesional tidak valid.'
        USING ERRCODE = '23514';
    END IF;

    NEW.gross_amount := ROUND(
      NEW.professional_unit_rate_snapshot::NUMERIC * NEW.professional_quantity_snapshot
    )::BIGINT;
    IF NEW.gross_amount <= 0 THEN
      RAISE EXCEPTION 'Nilai booking Profesional harus lebih besar dari nol.'
        USING ERRCODE = '23514';
    END IF;
    NEW.platform_fee_amount := ROUND(NEW.gross_amount::NUMERIC * 0.20)::BIGINT;
    NEW.talent_gross_share := NEW.gross_amount - NEW.platform_fee_amount;
    NEW.hourly_rate_snapshot := NULL;
  ELSE
    SELECT custom_rate_override INTO v_custom_rate
    FROM public.talent_services
    WHERE talent_id = NEW.talent_id AND activity_category_id = NEW.activity_category_id;

    SELECT online_chat_rate INTO v_online_chat_rate
    FROM public.talent_profiles
    WHERE id = NEW.talent_id;

    IF v_custom_rate IS NOT NULL AND v_custom_rate > 0 THEN
      v_hourly_rate := v_custom_rate;
    ELSIF NEW.booking_mode = 'online' AND v_online_chat_rate IS NOT NULL AND v_online_chat_rate > 0 THEN
      v_hourly_rate := v_online_chat_rate;
    ELSE
      SELECT hourly_rate INTO v_hourly_rate
      FROM public.talent_profiles
      WHERE id = NEW.talent_id;
    END IF;

    IF v_hourly_rate IS NULL OR v_hourly_rate <= 0 THEN
      RAISE EXCEPTION 'Tarif Talent tidak valid atau tidak ditemukan.';
    END IF;

    NEW.hourly_rate_snapshot := v_hourly_rate;
    NEW.gross_amount := ROUND(v_hourly_rate * NEW.duration_hours);
    NEW.platform_fee_amount := ROUND(NEW.gross_amount * 0.20);
    NEW.talent_gross_share := NEW.gross_amount - NEW.platform_fee_amount;
  END IF;

  IF NEW.status = 'pending_payment'::public.booking_status_type AND NEW.payment_expires_at IS NULL THEN
    NEW.payment_expires_at := NOW() + INTERVAL '15 MINUTES';
  END IF;
  RETURN NEW;
END;
$function$;