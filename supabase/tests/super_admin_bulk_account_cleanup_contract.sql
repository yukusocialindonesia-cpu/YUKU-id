begin;

set local request.jwt.claims = '{"role":"service_role"}';

do $test$
declare
  v_admin_id uuid := gen_random_uuid();
  v_customer_id uuid := gen_random_uuid();
  v_talent_id uuid := gen_random_uuid();
  v_plan jsonb;
  v_purge jsonb;
  v_expected_ids uuid[];
begin
  insert into auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (v_admin_id, 'authenticated', 'authenticated', 'cleanup-admin-' || v_admin_id || '@example.test', '', now(), '{}'::jsonb, '{"full_name":"Cleanup Admin"}'::jsonb, now(), now()),
    (v_customer_id, 'authenticated', 'authenticated', 'cleanup-customer-' || v_customer_id || '@example.test', '', now(), '{}'::jsonb, '{"full_name":"Cleanup Customer"}'::jsonb, now(), now()),
    (v_talent_id, 'authenticated', 'authenticated', 'cleanup-talent-' || v_talent_id || '@example.test', '', now(), '{}'::jsonb, '{"full_name":"Cleanup Talent"}'::jsonb, now(), now());

  update public.users
  set role = 'admin'::public.user_role_type,
      account_status = 'active'::public.account_status_type
  where id = v_admin_id;

  insert into private.admin_accounts(user_id, admin_level, is_active)
  values (v_admin_id, 'super_admin', true);

  update public.users
  set role = 'customer'::public.user_role_type,
      account_status = 'active'::public.account_status_type
  where id = v_customer_id;

  update public.users
  set role = 'talent'::public.user_role_type,
      account_status = 'active'::public.account_status_type
  where id = v_talent_id;

  insert into public.admin_audit_logs (
    admin_user_id, action_type, target_table, target_id, created_at
  ) values (
    v_admin_id, 'cleanup_contract_fixture', 'test_fixture', v_admin_id::text, now()
  );

  insert into storage.objects(bucket_id, name, owner, owner_id)
  values ('avatars', v_customer_id::text || '/cleanup-contract.png', v_customer_id, v_customer_id::text);

  v_plan := public.get_bulk_customer_talent_cleanup_plan();
  if coalesce((v_plan->>'user_count')::integer, 0) <> 2 then
    raise exception 'Cleanup plan did not identify exactly two test accounts: %', v_plan;
  end if;
  if coalesce((v_plan->>'storage_object_count')::integer, 0) <> 1 then
    raise exception 'Cleanup plan did not identify the one user-owned test file: %', v_plan;
  end if;

  select array_agg(id order by id)
    into v_expected_ids
  from unnest(array[v_customer_id, v_talent_id]) as ids(id);

  v_purge := public.purge_bulk_customer_talent_accounts(v_admin_id, array[v_customer_id]);
  if coalesce((v_purge->>'deleted_accounts')::integer, 0) <> 1 then
    raise exception 'Single-account cleanup did not remove exactly one target account: %', v_purge;
  end if;
  if exists (select 1 from public.users where id = v_customer_id) then
    raise exception 'Selected Customer account still exists after cleanup.';
  end if;
  if not exists (select 1 from public.users where id = v_talent_id and role = 'talent') then
    raise exception 'Unselected Talent account was incorrectly removed.';
  end if;

  v_purge := public.purge_bulk_customer_talent_accounts(v_admin_id, array[v_talent_id]);
  if coalesce((v_purge->>'deleted_accounts')::integer, 0) <> 1 then
    raise exception 'Second single-account cleanup did not remove exactly one target account: %', v_purge;
  end if;
  if exists (select 1 from public.users where id in (v_customer_id, v_talent_id)) then
    raise exception 'Customer/Talent public account rows still exist after cleanup.';
  end if;
  if (select count(*) from public.users where id = v_admin_id and role = 'admin') <> 1 then
    raise exception 'Admin account was not preserved.';
  end if;
  if (select count(*) from private.admin_accounts where user_id = v_admin_id and admin_level = 'super_admin') <> 1 then
    raise exception 'Super Admin access record was not preserved.';
  end if;
  if (select count(*) from public.admin_audit_logs where admin_user_id = v_admin_id and action_type = 'cleanup_contract_fixture') <> 1 then
    raise exception 'Existing admin audit log was not preserved.';
  end if;
  if not exists (
    select 1 from public.admin_audit_logs
    where admin_user_id = v_admin_id
      and action_type = 'customer_talent_account_database_purged'
      and new_data->>'auth_cleanup_complete' = 'false'
  ) then
    raise exception 'Cleanup audit record was not created.';
  end if;

  -- The Edge Function deletes Auth users after this transactional database phase.
  if (select count(*) from auth.users where id in (v_customer_id, v_talent_id)) <> 2 then
    raise exception 'Auth users should remain until the Edge Function finalization phase.';
  end if;

  delete from auth.users where id in (v_customer_id, v_talent_id);
  if exists (select 1 from auth.users where id in (v_customer_id, v_talent_id)) then
    raise exception 'Auth finalization left a target login behind.';
  end if;
end;
$test$;

rollback;
