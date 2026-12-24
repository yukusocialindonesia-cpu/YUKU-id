-- Use the existing anon-executable marketplace visibility predicate in the
-- public Talent profile RLS policy. The previous helper was intentionally
-- revoked from client EXECUTE, which caused anon SELECT to fail at RLS time.
-- This predicate additionally requires at least one approved active service.
DROP POLICY IF EXISTS talent_profiles_select_public_anon ON public.talent_profiles;
CREATE POLICY talent_profiles_select_public_anon
ON public.talent_profiles
FOR SELECT
TO anon
USING (private.is_talent_publicly_visible(id));
