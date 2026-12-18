-- YUKU: persist the Customer's activity brief on the booking and expose it
-- through the existing RLS-protected bookings row to the assigned Talent.
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS activity_note TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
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
  'Optional Customer-provided description of the requested activity, visible only through authorized booking access.';

-- Keep the established six-argument RPC untouched for existing clients.
-- This overload delegates all booking eligibility, schedule, price, and
-- financial logic to the existing RPC, then stores the optional note atomically.
CREATE OR REPLACE FUNCTION public.create_booking_for_service(
  p_service_id UUID,
  p_booking_mode public.booking_mode_type,
  p_start_time TIMESTAMPTZ,
  p_duration_hours NUMERIC,
  p_meeting_location_name TEXT,
  p_meeting_location_address TEXT,
  p_activity_note TEXT
)
RETURNS SETOF public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_service public.talent_services%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_activity_note TEXT := NULLIF(BTRIM(p_activity_note), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_activity_note IS NOT NULL AND char_length(p_activity_note) > 1000 THEN
    RAISE EXCEPTION 'Catatan kegiatan maksimal 1.000 karakter';
  END IF;

  IF p_service_id IS NULL THEN
    RAISE EXCEPTION 'A specific Social Experience service is required';
  END IF;

  SELECT ts.* INTO v_service
  FROM public.talent_services ts
  WHERE ts.id = p_service_id
  FOR SHARE;

  IF NOT FOUND
     OR v_service.approval_status IS DISTINCT FROM 'approved'
     OR v_service.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Selected Social Experience service is not available';
  END IF;

  PERFORM pg_catalog.set_config('yuku.booking_service_id', p_service_id::TEXT, TRUE);

  SELECT *
  INTO v_booking
  FROM public.create_booking(
    v_service.talent_id,
    v_service.activity_category_id,
    p_booking_mode,
    p_start_time,
    p_duration_hours,
    p_meeting_location_name,
    p_meeting_location_address
  );

  UPDATE public.bookings
  SET activity_note = v_activity_note
  WHERE id = v_booking.id
    AND customer_id = auth.uid()
    AND talent_id = v_service.talent_id
  RETURNING * INTO v_booking;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking activity note could not be saved';
  END IF;

  RETURN NEXT v_booking;
END;
$$;

REVOKE ALL ON FUNCTION public.create_booking_for_service(
  UUID, public.booking_mode_type, TIMESTAMPTZ, NUMERIC, TEXT, TEXT, TEXT
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_booking_for_service(
  UUID, public.booking_mode_type, TIMESTAMPTZ, NUMERIC, TEXT, TEXT, TEXT
) TO authenticated;

COMMENT ON FUNCTION public.create_booking_for_service(
  UUID, public.booking_mode_type, TIMESTAMPTZ, NUMERIC, TEXT, TEXT, TEXT
) IS
'Creates a booking from an exact approved Social Experience offer, delegates established eligibility/schedule/pricing/financial checks, and atomically stores the optional Customer activity note.';
