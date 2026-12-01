-- The public Talent detail screen displays the single base hourly rate after a profile is opened.
-- Keep the grant column-scoped; do not restore table-level SELECT for anon.
GRANT SELECT (hourly_rate)
ON TABLE public.talent_profiles
TO anon;
