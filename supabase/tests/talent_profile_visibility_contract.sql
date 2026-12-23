-- Contract checks for approved Talent profile visibility.
-- Run after the full migration replay on a disposable/staging database.
-- Confirms profile visibility is independent of service publication while
-- service and availability reads retain their stricter eligibility gate.

do $talent_profile_visibility$
declare
  v_helper text;
  v_legacy_helper text;
  v_anon_policy text;
  v_authenticated_policy text;
  v_services_anon_policy text;
  v_services_authenticated_policy text;
  v_availability_policy text;
begin
  v_helper := pg_get_functiondef(
    'private.is_talent_profile_publicly_visible(uuid)'::regprocedure
  );

  if position('public.users' in lower(v_helper)) = 0
     or position('public.user_identities' in lower(v_helper)) = 0
     or position('public.talent_profiles' in lower(v_helper)) = 0
     or position('is_approved' in lower(v_helper)) = 0
     or position('is_verified_18' in lower(v_helper)) = 0
     or position('ktp_verification_status' in lower(v_helper)) = 0
     or position('account_status' in lower(v_helper)) = 0
     or position('public.talent_services' in lower(v_helper)) > 0
     or position('professional_talent_services' in lower(v_helper)) > 0 then
    raise exception 'FAIL: profile visibility helper must enforce account/identity/profile approval without requiring a service listing';
  end if;

  if not has_function_privilege(
    'anon', 'private.is_talent_profile_publicly_visible(uuid)', 'EXECUTE'
  ) or not has_function_privilege(
    'authenticated', 'private.is_talent_profile_publicly_visible(uuid)', 'EXECUTE'
  ) then
    raise exception 'FAIL: profile visibility helper is not executable by public discovery roles';
  end if;

  select qual into v_anon_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'talent_profiles'
    and policyname = 'talent_profiles_select_public_anon';

  select qual into v_authenticated_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'talent_profiles'
    and policyname = 'talent_profiles_select_authenticated';

  if v_anon_policy is null
     or position('private.is_talent_profile_publicly_visible' in lower(v_anon_policy)) = 0 then
    raise exception 'FAIL: anonymous Talent profile policy does not use the profile-only visibility gate';
  end if;

  if v_authenticated_policy is null
     or position('private.is_talent_profile_publicly_visible' in lower(v_authenticated_policy)) = 0
     or position('auth.uid' in lower(v_authenticated_policy)) = 0
     or position('has_admin_permission' in lower(v_authenticated_policy)) = 0 then
    raise exception 'FAIL: authenticated Talent profile policy must preserve owner and Admin access';
  end if;

  -- The service table intentionally uses separate anon and authenticated
  -- policies. Check both; the authenticated policy also retains owner/Admin
  -- access while public rows still require approved + active + visible Talent.
  select qual into v_services_anon_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'talent_services'
    and policyname = 'talent_services_select_public_anon';

  select qual into v_services_authenticated_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'talent_services'
    and policyname = 'talent_services_select_authenticated';

  if v_services_anon_policy is null
     or position('approval_status' in lower(v_services_anon_policy)) = 0
     or position('is_active' in lower(v_services_anon_policy)) = 0
     or position('is_talent_publicly_visible' in lower(v_services_anon_policy)) = 0 then
    raise exception 'FAIL: anonymous Talent service rows lost their approved/active visibility gate';
  end if;

  if v_services_authenticated_policy is null
     or position('approval_status' in lower(v_services_authenticated_policy)) = 0
     or position('is_active' in lower(v_services_authenticated_policy)) = 0
     or position('is_talent_publicly_visible' in lower(v_services_authenticated_policy)) = 0
     or position('auth.uid' in lower(v_services_authenticated_policy)) = 0
     or position('has_admin_permission' in lower(v_services_authenticated_policy)) = 0 then
    raise exception 'FAIL: authenticated Talent service policy must preserve public visibility, owner, and Admin access';
  end if;

  select qual into v_availability_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'talent_availability'
    and policyname = 'talent_availability_select_visible';

  if v_availability_policy is null
     or position('is_talent_publicly_visible' in lower(v_availability_policy)) = 0 then
    raise exception 'FAIL: Talent availability no longer uses the stricter service visibility gate';
  end if;

  v_legacy_helper := pg_get_functiondef(
    'public.is_talent_publicly_visible(uuid)'::regprocedure
  );
  if v_legacy_helper is null
     or length(trim(v_legacy_helper)) = 0 then
    raise exception 'FAIL: legacy service/availability visibility helper is missing';
  end if;

  raise notice 'PASS: approved Talent profiles are independently discoverable; service and availability visibility remain scoped';
end;
$talent_profile_visibility$;
