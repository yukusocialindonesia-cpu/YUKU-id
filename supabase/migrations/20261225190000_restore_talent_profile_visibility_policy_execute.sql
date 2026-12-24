-- Restore the privilege required for PostgreSQL to evaluate public
-- Talent-profile RLS policies. The policy invokes this SECURITY DEFINER
-- helper directly for anon and authenticated discovery reads.
-- The helper returns only a boolean eligibility result; profile columns
-- remain protected by the talent_profiles SELECT policy and column grants.
GRANT USAGE ON SCHEMA private TO anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_talent_profile_publicly_visible(uuid)
  TO anon, authenticated;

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
