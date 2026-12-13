-- Trigger-only validation functions are not callable API endpoints.
-- Revoke direct execution while preserving their use by bookings triggers.
REVOKE ALL ON FUNCTION public.enforce_activity_category_booking_mode()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_talent_minimum_booking_hours()
  FROM PUBLIC, anon, authenticated;
