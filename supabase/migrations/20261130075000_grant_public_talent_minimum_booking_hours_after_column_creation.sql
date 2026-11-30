-- The public Talent catalog selects this display-safe field. The prior
-- column allowlist omitted it, causing PostgREST to reject the entire query.
GRANT SELECT (minimum_booking_hours)
ON TABLE public.talent_profiles
TO anon;
