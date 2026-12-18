-- Persist the optional Customer activity note without bypassing the established
-- six-argument booking RPC (including category/mode, availability, pricing and guards).
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS activity_note text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_activity_note_length_check'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_activity_note_length_check
      CHECK (activity_note IS NULL OR char_length(activity_note) <= 1000);
  END IF;
END;
$$;

COMMENT ON COLUMN public.bookings.activity_note IS
  'Optional Customer-provided activity brief, visible to the booking Customer and assigned Talent through existing booking access policies.';

-- This overload requires all seven arguments, so existing six-argument calls
-- continue resolving unambiguously to the established RPC.
CREATE OR REPLACE FUNCTION public.create_booking_for_service(
  p_service_id uuid,
  p_booking_mode public.booking_mode_type,
  p_start_time timestamptz,
  p_duration_hours numeric,
  p_meeting_location_name text,
  p_meeting_location_address text,
  p_activity_note text
)
RETURNS SETOF public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_activity_note text := NULLIF(BTRIM(p_activity_note), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_activity_note IS NOT NULL AND char_length(p_activity_note) > 1000 THEN
    RAISE EXCEPTION 'Catatan aktivitas maksimal 1.000 karakter';
  END IF;

  -- Delegate to the production six-argument RPC. Do not duplicate or bypass
  -- its approved-service, category/mode, schedule, price and booking guards.
  SELECT b.*
  INTO v_booking
  FROM public.create_booking_for_service(
    p_service_id,
    p_booking_mode,
    p_start_time,
    p_duration_hours,
    p_meeting_location_name,
    p_meeting_location_address
  ) AS b;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking tidak berhasil dibuat';
  END IF;

  UPDATE public.bookings
  SET activity_note = v_activity_note
  WHERE id = v_booking.id
    AND customer_id = auth.uid()
  RETURNING * INTO v_booking;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Catatan aktivitas booking tidak berhasil disimpan';
  END IF;

  RETURN NEXT v_booking;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_booking_for_service(
  uuid, public.booking_mode_type, timestamptz, numeric, text, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_booking_for_service(
  uuid, public.booking_mode_type, timestamptz, numeric, text, text, text
) TO authenticated;

COMMENT ON FUNCTION public.create_booking_for_service(
  uuid, public.booking_mode_type, timestamptz, numeric, text, text, text
) IS
'Creates a booking through the established validated six-argument RPC, then atomically stores the optional Customer activity note (max 1,000 characters).';
