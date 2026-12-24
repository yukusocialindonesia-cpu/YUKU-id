-- Complete the public Talent catalog column grants.
-- The marketplace loader selects these two fields from talent_profiles.
-- Keep the grant column-scoped; do not grant table-level SELECT to anon.
GRANT SELECT (
  minimum_booking_hours,
  is_accepting_bookings
)
ON TABLE public.talent_profiles
TO anon;
