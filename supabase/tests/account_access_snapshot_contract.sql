-- Read-only contract checks for the compatibility account-access RPC.
do $test$
declare
  v_function oid := to_regprocedure('public.get_my_account_access_snapshot()');
begin
  if v_function is null then
    raise exception 'Missing public.get_my_account_access_snapshot()';
  end if;
  if not has_function_privilege('authenticated', v_function, 'EXECUTE') then
    raise exception 'Authenticated role must execute the account snapshot RPC';
  end if;
  if has_function_privilege('anon', v_function, 'EXECUTE') then
    raise exception 'Anonymous role must not execute the account snapshot RPC';
  end if;
  if not exists (
    select 1
      from pg_proc p
     where p.oid = v_function
       and p.prosecdef is true
       and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%'
  ) then
    raise exception 'Account snapshot must be SECURITY DEFINER with a pinned search_path';
  end if;
end;
$test$;
