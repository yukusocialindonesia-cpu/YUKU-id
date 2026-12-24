-- The public policy is replayed before the later 20261117 hardening migration
-- on clean historical installs. Define the same narrowly-scoped visibility
-- predicate here so policy creation never depends on a function created later.
CREATE OR REPLACE FUNCTION public.is_talent_publicly_visible(p_talent_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.user_identities ui ON ui.id = u.id
    JOIN public.talent_profiles tp ON tp.id = u.id
    WHERE u.id = p_talent_id
      AND u.role = 'talent'::public.user_role_type
      AND u.account_status = 'active'::public.account_status_type
      AND u.is_verified_18 IS TRUE
      AND ui.ktp_verification_status = 'verified'::public.ktp_status_type
      AND tp.is_approved IS TRUE
  );
$$;
REVOKE ALL ON FUNCTION public.is_talent_publicly_visible(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_talent_publicly_visible(UUID) TO anon, authenticated, service_role;

-- Keep public Talent discovery independent from authenticated admin helpers.
-- The anonymous policy can evaluate only the public-visibility predicate.
-- Authenticated owners and Talent Admins retain their scoped access.
drop policy if exists talent_profiles_select_public on public.talent_profiles;
drop policy if exists talent_profiles_select_public_anon on public.talent_profiles;
drop policy if exists talent_profiles_select_authenticated on public.talent_profiles;

create policy talent_profiles_select_public_anon
  on public.talent_profiles
  for select
  to anon
  using (public.is_talent_publicly_visible(id));

create policy talent_profiles_select_authenticated
  on public.talent_profiles
  for select
  to authenticated
  using (
    (select auth.uid()) = id
    or public.has_admin_permission('talent')
    or public.is_talent_publicly_visible(id)
  );
