create or replace function public.get_bulk_customer_talent_cleanup_plan()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_ids uuid[];
  v_objects jsonb;
  v_pending_ids uuid[];
  v_pending_log_id uuid;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'Akses ditolak.';
  end if;

  select coalesce(array_agg(u.id order by u.id), array[]::uuid[])
    into v_ids
  from public.users u
  where u.role in ('customer'::public.user_role_type, 'talent'::public.user_role_type);

  select l.id,
         array(select jsonb_array_elements_text(l.old_data->'account_ids')::uuid)
    into v_pending_log_id, v_pending_ids
  from public.admin_audit_logs l
  where l.action_type in ('bulk_customer_talent_database_purged', 'customer_talent_account_database_purged')
    and coalesce((l.new_data->>'auth_cleanup_complete')::boolean, false) = false
  order by l.created_at desc
  limit 1;

  select coalesce(
    jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'path', o.name) order by o.bucket_id, o.name),
    '[]'::jsonb
  )
  into v_objects
  from storage.objects o
  where o.owner_id = any(array(
    select ids.id::text
    from unnest(
      case
        when cardinality(coalesce(v_pending_ids, array[]::uuid[])) > 0
          then v_pending_ids
        else coalesce(v_ids, array[]::uuid[])
      end
    ) as ids(id)
  ))
    and o.bucket_id in ('avatars', 'ktp-documents', 'talent-media', 'qris-payment-proofs');

  return jsonb_build_object(
    'user_ids', to_jsonb(v_ids),
    'pending_auth_user_ids', to_jsonb(coalesce(v_pending_ids, array[]::uuid[])),
    'pending_log_id', v_pending_log_id,
    'user_count', cardinality(v_ids),
    'storage_objects', v_objects,
    'storage_object_count', jsonb_array_length(v_objects)
  );
end;
$function$;

revoke all on function public.get_bulk_customer_talent_cleanup_plan() from public, anon, authenticated;
grant execute on function public.get_bulk_customer_talent_cleanup_plan() to service_role;

create or replace function public.get_customer_talent_account_storage_plan(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_objects jsonb;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'Akses ditolak.';
  end if;
  if not exists (
    select 1 from public.users
    where id = p_user_id
      and role in ('customer'::public.user_role_type, 'talent'::public.user_role_type)
  ) then
    raise exception 'Akun Member/Talent tidak ditemukan.';
  end if;

  select coalesce(
    jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'path', o.name) order by o.bucket_id, o.name),
    '[]'::jsonb
  )
  into v_objects
  from storage.objects o
  where o.owner_id = p_user_id::text
    and o.bucket_id in ('avatars', 'ktp-documents', 'talent-media', 'qris-payment-proofs');

  return jsonb_build_object(
    'user_id', p_user_id,
    'storage_objects', v_objects,
    'storage_object_count', jsonb_array_length(v_objects)
  );
end;
$function$;

revoke all on function public.get_customer_talent_account_storage_plan(uuid) from public, anon, authenticated;
grant execute on function public.get_customer_talent_account_storage_plan(uuid) to service_role;

-- Allow the same guarded cleanup transaction to target exactly one selected account.
-- The existing bulk action still passes the complete audited ID set.
create or replace function public.purge_bulk_customer_talent_accounts(
  p_actor_id uuid,
  p_expected_user_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_current_ids uuid[];
  v_fk record;
  v_table record;
  v_added integer;
  v_round_added integer;
  v_deleted integer := 0;
  v_total_deleted integer := 0;
  v_table_deleted integer;
  v_target_count integer;
  v_log_id uuid;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'Akses ditolak.';
  end if;

  if not private.is_super_admin(p_actor_id) or not exists (
    select 1 from public.users u
    where u.id = p_actor_id
      and u.role = 'admin'::public.user_role_type
      and u.account_status = 'active'
  ) then
    raise exception 'Hanya Super Admin aktif yang dapat menjalankan pembersihan massal.';
  end if;

  -- Block concurrent signup/role changes while the audited target set is purged.
  lock table auth.users in share row exclusive mode;
  lock table public.users in share row exclusive mode;

  perform 1
  from public.users u
  where u.role in ('customer'::public.user_role_type, 'talent'::public.user_role_type)
  for update;

  perform 1
  from auth.users a
  where a.id in (
    select u.id from public.users u
    where u.role in ('customer'::public.user_role_type, 'talent'::public.user_role_type)
  )
  for update;

  select coalesce(array_agg(u.id order by u.id), array[]::uuid[])
    into v_current_ids
  from public.users u
  where u.id = any(coalesce(p_expected_user_ids, array[]::uuid[]))
    and u.role in ('customer'::public.user_role_type, 'talent'::public.user_role_type);

  if coalesce(p_expected_user_ids, array[]::uuid[]) is distinct from v_current_ids
     or cardinality(coalesce(p_expected_user_ids, array[]::uuid[])) <> cardinality(v_current_ids) then
    raise exception 'Daftar akun berubah sejak audit. Jalankan audit ulang sebelum menghapus.';
  end if;

  v_target_count := cardinality(v_current_ids);
  if v_target_count = 0 then
    return jsonb_build_object('success', true, 'deleted_accounts', 0, 'deleted_rows', 0, 'message', 'Tidak ada akun Member/Talent yang perlu dihapus.');
  end if;

  if exists (
    select 1 from public.admin_audit_logs l
    where l.admin_user_id = any(v_current_ids)
  ) then
    raise exception 'Ada referensi akun target pada admin audit log. Pembersihan dibatalkan agar riwayat keamanan tetap utuh.';
  end if;

  -- Keep global configuration rows and clear only their optional editor reference.
  update public.affiliate_settings set updated_by = null where updated_by = any(v_current_ids);
  update public.bank_transfer_settings set updated_by = null where updated_by = any(v_current_ids);
  update public.qris_payment_settings set updated_by = null where updated_by = any(v_current_ids);
  update public.site_branding set updated_by = null where updated_by = any(v_current_ids);

  drop table if exists pg_temp._yuku_bulk_purge_rows;
  create temporary table _yuku_bulk_purge_rows (
    table_oid oid not null,
    row_ctid tid not null,
    depth integer not null,
    primary key (table_oid, row_ctid)
  ) on commit drop;

  insert into pg_temp._yuku_bulk_purge_rows(table_oid, row_ctid, depth)
  select 'public.users'::regclass::oid, u.ctid, 0
  from public.users u
  where u.id = any(v_current_ids);

  insert into pg_temp._yuku_bulk_purge_rows(table_oid, row_ctid, depth)
  select 'auth.users'::regclass::oid, a.ctid, 0
  from auth.users a
  where a.id = any(v_current_ids);

  -- Build the complete dependent-row closure from actual single-column FK metadata.
  -- Global configuration/content and admin audit history are deliberately excluded.
  loop
    v_round_added := 0;
    for v_fk in
      select
        child_ns.nspname as child_schema,
        child.relname as child_table,
        child.oid as child_oid,
        child_att.attname as child_column,
        parent_ns.nspname as parent_schema,
        parent.relname as parent_table,
        parent.oid as parent_oid,
        parent_att.attname as parent_column
      from pg_constraint c
      join pg_class child on child.oid = c.conrelid
      join pg_namespace child_ns on child_ns.oid = child.relnamespace
      join pg_class parent on parent.oid = c.confrelid
      join pg_namespace parent_ns on parent_ns.oid = parent.relnamespace
      join pg_attribute child_att on child_att.attrelid = child.oid and child_att.attnum = c.conkey[1]
      join pg_attribute parent_att on parent_att.attrelid = parent.oid and parent_att.attnum = c.confkey[1]
      where c.contype = 'f'
        -- Preserve SET NULL history/actor rows; only collect rows that block parent deletion.
        and c.confdeltype in ('a', 'r')
        and array_length(c.conkey, 1) = 1
        and array_length(c.confkey, 1) = 1
        and child_ns.nspname = 'public'
        and (parent_ns.nspname = 'public' or (parent_ns.nspname = 'auth' and parent.relname = 'users'))
        and child.relkind in ('r','p')
        and parent.relkind in ('r','p')
        and child.relname not in (
          'users',
          'admin_audit_logs',
          'affiliate_settings',
          'bank_transfer_settings',
          'qris_payment_settings',
          'hero_slides',
          'promotions',
          'site_branding'
        )
    loop
      execute format(
        'insert into pg_temp._yuku_bulk_purge_rows(table_oid,row_ctid,depth)
         select %L::oid, child_row.ctid, max(parent_rows.depth) + 1
         from %I.%I child_row
         join %I.%I parent_row on child_row.%I = parent_row.%I
         join pg_temp._yuku_bulk_purge_rows parent_rows
           on parent_rows.table_oid = %L::oid
          and parent_rows.row_ctid = parent_row.ctid
         group by child_row.ctid
         on conflict (table_oid,row_ctid) do nothing',
        v_fk.child_oid,
        v_fk.child_schema, v_fk.child_table,
        v_fk.parent_schema, v_fk.parent_table,
        v_fk.child_column, v_fk.parent_column,
        v_fk.parent_oid
      );
      get diagnostics v_added = row_count;
      v_round_added := v_round_added + v_added;
    end loop;

    -- Repeat the full FK scan until an entire pass discovers no new rows.
    exit when v_round_added = 0;
  end loop;

  -- Delete deepest dependants first, then the selected Customer/Talent user rows.
  for v_table in
    select table_oid, max(depth) as max_depth
    from pg_temp._yuku_bulk_purge_rows
    where table_oid not in ('public.users'::regclass::oid, 'auth.users'::regclass::oid)
    group by table_oid
    order by max(depth) desc, table_oid
  loop
    execute format(
      'delete from %s target_row using pg_temp._yuku_bulk_purge_rows purge_row
       where purge_row.table_oid = %L::oid and purge_row.row_ctid = target_row.ctid',
      v_table.table_oid::regclass,
      v_table.table_oid
    );
    get diagnostics v_table_deleted = row_count;
    v_total_deleted := v_total_deleted + v_table_deleted;
  end loop;

  with deleted_users as (
    delete from public.users
    where id = any(v_current_ids)
      and role in ('customer'::public.user_role_type, 'talent'::public.user_role_type)
    returning id
  )
  select count(*)::integer into v_deleted from deleted_users;

  if v_deleted <> v_target_count then
    raise exception 'Jumlah akun yang terhapus tidak sesuai dengan hasil audit. Transaksi dibatalkan.';
  end if;

  insert into public.admin_audit_logs (
    admin_user_id, action_type, target_table, target_id, old_data, new_data, created_at
  ) values (
    p_actor_id,
    case when v_target_count = 1 then 'customer_talent_account_database_purged' else 'bulk_customer_talent_database_purged' end,
    'public.users',
    case when v_target_count = 1 then v_current_ids[1]::text else 'bulk_customer_talent_cleanup' end,
    jsonb_build_object('account_count', v_target_count, 'account_ids', to_jsonb(v_current_ids)),
    jsonb_build_object('deleted_accounts', v_deleted, 'deleted_dependent_rows', v_total_deleted, 'auth_cleanup_complete', false),
    now()
  ) returning id into v_log_id;

  return jsonb_build_object(
    'cleanup_log_id', v_log_id,
    'success', true,
    'deleted_accounts', v_deleted,
    'deleted_dependent_rows', v_total_deleted,
    'preserved_admin_accounts', true,
    'preserved_admin_audit_logs', true,
    'preserved_global_settings', true
  );
end;
$function$;
