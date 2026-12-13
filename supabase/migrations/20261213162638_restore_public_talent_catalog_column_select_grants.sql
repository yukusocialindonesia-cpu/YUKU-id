-- Restore public marketplace reads without exposing private Talent profile columns.
-- RLS policies remain the row-level gate; grants below are column-scoped.
-- Do not replace these with table-level SELECT grants for anon.

GRANT SELECT (
  id,
  display_name,
  avatar_url,
  city,
  gender,
  headline,
  bio,
  hourly_rate,
  minimum_booking_hours,
  service_mode,
  rating_average,
  review_count,
  completed_hours,
  languages,
  interests,
  is_approved,
  is_accepting_bookings,
  created_at
)
ON TABLE public.talent_profiles
TO anon;

GRANT SELECT (
  id,
  talent_id,
  activity_category_id,
  approval_status,
  is_active,
  custom_title,
  custom_description
)
ON TABLE public.talent_services
TO anon;
