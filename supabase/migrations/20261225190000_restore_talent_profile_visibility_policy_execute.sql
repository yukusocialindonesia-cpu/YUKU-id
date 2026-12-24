-- Restore the profile-only visibility gate after the legacy service-listing
-- helper was reintroduced into the anonymous profile policy.
-- An approved Talent profile must be discoverable even before a service is
-- published. Service and availability rows retain their stricter own policies.
GRANT USAGE ON SCHEMA private TO anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_talent_profile_publicly_visible(uuid)
  TO anon, authenticated;

DROP POLICY IF EXISTS talent_profiles_select_public_anon
  ON public.talent_profiles;
CREATE POLICY talent_profiles_select_public_anon
  ON public.talent_profiles
  FOR SELECT TO anon
  USING (private.is_talent_profile_publicly_visible(id));

DROP POLICY IF EXISTS talent_profiles_select_authenticated
  ON public.talent_profiles;
CREATE POLICY talent_profiles_select_authenticated
  ON public.talent_profiles
  FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = id
    OR public.has_admin_permission('talent'::text)
    OR private.is_talent_profile_publicly_visible(id)
  );

DO $verify$
BEGIN
  IF NOT has_function_privilege(
    'anon',
    'private.is_talent_profile_publicly_visible(uuid)',
    'EXECUTE'
  ) OR NOT has_function_privilege(
    'authenticated',
    'private.is_talent_profile_publicly_visible(uuid)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Talent profile discovery roles cannot evaluate the public visibility policy';
  END IF;
END;
$verify$;

COMMENT ON FUNCTION private.is_talent_profile_publicly_visible(uuid) IS
  'RLS gate for public Talent profile discovery. Requires Talent role, active account, verified age and KTP, and approved profile; does not require a service listing.';
