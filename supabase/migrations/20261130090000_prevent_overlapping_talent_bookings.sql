-- Prevent two active bookings from reserving the same Talent time window.
-- The old GiST index accelerated overlap lookups but did not enforce uniqueness.
ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_talent_id_tstzrange_excl;

DROP INDEX IF EXISTS public.bookings_talent_id_tstzrange_excl;

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_no_overlapping_active_talent;

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_no_overlapping_active_talent
  EXCLUDE USING gist (
    talent_id WITH =,
    tstzrange(start_time, end_time, '[)') WITH &&
  )
  WHERE (
    status IN (
      'pending_payment'::public.booking_status_type,
      'paid_held_in_escrow'::public.booking_status_type,
      'confirmed_by_talent'::public.booking_status_type,
      'in_progress'::public.booking_status_type
    )
  );

COMMENT ON CONSTRAINT bookings_no_overlapping_active_talent ON public.bookings IS
  'Prevents overlapping active reservations for the same Talent, including concurrent booking requests.';
