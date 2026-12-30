-- Verify the public Data API surface for Talent profiles and reviews.
-- Run after a clean migration replay.

do $$
declare
  v_function regprocedure := to_regprocedure('public.get_public_talent_reviews(uuid)');
  v_result text;
  v_definition text;
begin
  if has_table_privilege('anon', 'public.talent_profiles', 'select') then
    raise exception 'anon must not have table-level SELECT on talent_profiles';
  end if;
  if has_column_privilege('anon', 'public.talent_profiles', 'display_name', 'select') is not true then
    raise exception 'anon must retain the public Talent display_name column';
  end if;
  if has_column_privilege('anon', 'public.talent_profiles', 'referral_code', 'select') then
    raise exception 'anon must not read Talent referral_code';
  end if;
  if has_column_privilege('anon', 'public.talent_profiles', 'online_chat_rate', 'select') then
    raise exception 'anon must not read Talent online_chat_rate';
  end if;
  if has_column_privilege('anon', 'public.talent_profiles', 'updated_at', 'select') then
    raise exception 'anon must not read Talent updated_at';
  end if;

  if has_table_privilege('anon', 'public.reviews', 'select') then
    raise exception 'anon must not have direct table SELECT on reviews';
  end if;
  if has_column_privilege('anon', 'public.reviews', 'customer_id', 'select') then
    raise exception 'anon must not read review customer_id';
  end if;
  if has_column_privilege('anon', 'public.reviews', 'booking_id', 'select') then
    raise exception 'anon must not read review booking_id';
  end if;

  if v_function is null then
    raise exception 'get_public_talent_reviews(uuid) must exist';
  end if;
  if has_function_privilege('anon', v_function, 'execute') is not true then
    raise exception 'anon must be able to call the safe public reviews RPC';
  end if;
  if has_function_privilege('authenticated', v_function, 'execute') is not true then
    raise exception 'authenticated must be able to call the safe public reviews RPC';
  end if;

  select pg_get_function_result(v_function), pg_get_functiondef(v_function)
    into v_result, v_definition;

  if v_result ilike '%booking_id%' or v_result ilike '%customer_id%' then
    raise exception 'public review RPC must not return raw booking/customer identifiers';
  end if;
  if v_definition not ilike '%r.is_visible is true%'
     or v_definition not ilike '%private.is_talent_profile_publicly_visible%'
     or v_definition not ilike '%public.talent_services%'
     or v_definition not ilike '%ts.approval_status = ''approved''%'
     or v_definition not ilike '%ts.is_active is true%' then
    raise exception 'public review RPC must enforce visible reviews, approved profile, and approved active Talent service';
  end if;

  -- Preserve authenticated Booking History access and owner/Admin Talent profile reads.
  if has_column_privilege('authenticated', 'public.reviews', 'booking_id', 'select') is not true then
    raise exception 'authenticated Booking History must retain review booking_id read access';
  end if;
  if has_column_privilege('authenticated', 'public.reviews', 'customer_id', 'insert') is not true then
    raise exception 'authenticated review submission must retain customer_id insert access';
  end if;
  if has_column_privilege('authenticated', 'public.talent_profiles', 'display_name', 'select') is not true
     or has_column_privilege('authenticated', 'public.talent_profiles', 'hourly_rate', 'select') is not true then
    raise exception 'authenticated owner/Admin safe Talent profile columns must remain available';
  end if;
  if has_table_privilege('authenticated', 'public.talent_profiles', 'select') then
    raise exception 'authenticated must not retain table-level SELECT on Talent profiles';
  end if;
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'talent_profiles'
      and policyname = 'talent_profiles_select_authenticated'
      and cmd = 'SELECT'
  ) or not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'talent_profiles'
      and policyname = 'talent_profiles_select_public_anon'
      and cmd = 'SELECT'
  ) then
    raise exception 'authenticated and public Talent row visibility policies must remain available';
  end if;
end;
$$;
