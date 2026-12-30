-- Restore the Talent-owned minimum booking duration field removed by the
-- broader column-level UPDATE hardening migration.
-- RLS still limits updates to the user's own profile (or authorized Admin).
GRANT UPDATE (minimum_booking_hours)
  ON TABLE public.talent_profiles
  TO authenticated;
