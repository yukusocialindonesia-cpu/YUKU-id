-- YUKU-SEC-004 contract: authenticated users can read safe profile columns,
-- but cannot read referral_code, online_chat_rate, or updated_at directly.
do $$
declare
  v_function_is_secure boolean;
  v_function_source text;
begin
  if has_table_privilege('authenticated', 'public.talent_profiles', 'SELECT') then
    raise exception 'SEC-004: authenticated still has table-level SELECT';
  end if;

  if has_column_privilege('authenticated', 'public.talent_profiles', 'referral_code', 'SELECT')
     or has_column_privilege('authenticated', 'public.talent_profiles', 'online_chat_rate', 'SELECT')
     or has_column_privilege('authenticated', 'public.talent_profiles', 'updated_at', 'SELECT') then
    raise exception 'SEC-004: private Talent profile column remains directly readable';
  end if;

  if not has_column_privilege('authenticated', 'public.talent_profiles', 'display_name', 'SELECT')
     or not has_column_privilege('authenticated', 'public.talent_profiles', 'hourly_rate', 'SELECT')
     or not has_column_privilege('authenticated', 'public.talent_profiles', 'minimum_booking_hours', 'SELECT') then
    raise exception 'SEC-004: required safe profile column grant is missing';
  end if;

  if not has_column_privilege('authenticated', 'public.talent_profiles', 'hourly_rate', 'UPDATE')
     or not has_column_privilege('authenticated', 'public.talent_profiles', 'minimum_booking_hours', 'UPDATE') then
    raise exception 'SEC-004: existing Talent profile update grants were not preserved';
  end if;

  select p.prosecdef
           and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%',
         p.prosrc
    into v_function_is_secure, v_function_source
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'get_my_talent_referral_code'
    and pg_get_function_identity_arguments(p.oid) = '';

  if coalesce(v_function_is_secure, false) is not true then
    raise exception 'SEC-004: owner referral-code RPC is missing SECURITY DEFINER/search_path hardening';
  end if;

  if coalesce(v_function_source, '') not like '%auth.uid()%'
     or coalesce(v_function_source, '') not like '%where tp.id = v_user_id%' then
    raise exception 'SEC-004: referral-code RPC is not scoped to auth.uid()';
  end if;

  if not has_function_privilege('authenticated', 'public.get_my_talent_referral_code()', 'EXECUTE')
     or has_function_privilege('anon', 'public.get_my_talent_referral_code()', 'EXECUTE') then
    raise exception 'SEC-004: referral-code RPC EXECUTE grants are incorrect';
  end if;
end;
$$;
