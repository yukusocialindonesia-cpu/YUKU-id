-- Keep the paginated Super Admin activity feed ordered efficiently as the audit log grows.
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at_id
  ON public.admin_audit_logs (created_at DESC, id DESC);

-- Forward-only hardening for Customer cancellation, bulk account cleanup and KTP audit trail.
-- No existing migration is edited; these guards apply to new requests only.

CREATE OR REPLACE FUNCTION public.guard_booking_status_actor()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    IF NEW.status_before_dispute IS DISTINCT FROM OLD.status_before_dispute
       AND pg_trigger_depth() <= 1
       AND session_user NOT IN ('postgres', 'supabase_admin')
       AND COALESCE(auth.jwt() ->> 'role', '') <> 'service_role' THEN
      RAISE EXCEPTION 'Akses Ditolak: snapshot status sengketa hanya dapat diubah melalui alur moderasi laporan.';
    END IF;
    RETURN NEW;
  END IF;

  -- Support can place a booking on hold only while a related report is active.
  IF public.has_admin_permission('support')
     AND NEW.status = 'disputed_hold'::public.booking_status_type
     AND OLD.status IN (
       'paid_held_in_escrow'::public.booking_status_type,
       'confirmed_by_talent'::public.booking_status_type,
       'in_progress'::public.booking_status_type,
       'completed'::public.booking_status_type
     )
     AND NEW.status_before_dispute = COALESCE(OLD.status_before_dispute, OLD.status)
     AND EXISTS (
       SELECT 1 FROM public.reports_complaints rc
       WHERE rc.booking_id = OLD.id
         AND rc.status IN ('open'::public.report_status_type, 'investigating'::public.report_status_type)
     ) THEN
    RETURN NEW;
  END IF;

  -- Support can restore the exact pre-dispute state only after every related
  -- report is no longer open/investigating, and must clear the snapshot.
  IF public.has_admin_permission('support')
     AND OLD.status = 'disputed_hold'::public.booking_status_type
     AND OLD.status_before_dispute IS NOT NULL
     AND NEW.status = OLD.status_before_dispute
     AND NEW.status_before_dispute IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.reports_complaints rc
       WHERE rc.booking_id = OLD.id
         AND rc.status IN ('open'::public.report_status_type, 'investigating'::public.report_status_type)
     ) THEN
    RETURN NEW;
  END IF;

  -- Finance may confirm manual QRIS/bank transfer only after the
  -- matching provider payment is already settled and matches the booking snapshot.
  IF public.has_admin_permission('finance')
     AND NEW.status = 'paid_held_in_escrow'::public.booking_status_type
     AND OLD.status = 'pending_payment'::public.booking_status_type
     AND EXISTS (
       SELECT 1
       FROM public.payments p
       WHERE p.booking_id = OLD.id
         AND p.payment_status = 'settled_held'::public.payment_status_type
         AND p.provider::text = OLD.payment_route
         AND p.amount = OLD.gross_amount
         AND NULLIF(trim(COALESCE(p.provider_charge_id, '')), '') IS NOT NULL
     ) THEN
    RETURN NEW;
  END IF;

  -- Finance may mark a booking refunded only after a full provider refund
  -- has been recorded and the payment ledger confirms the full amount.
  IF public.has_admin_permission('finance')
     AND NEW.status = 'refunded'::public.booking_status_type
     AND OLD.status IN (
       'paid_held_in_escrow'::public.booking_status_type,
       'confirmed_by_talent'::public.booking_status_type,
       'in_progress'::public.booking_status_type,
       'completed'::public.booking_status_type,
       'disputed_hold'::public.booking_status_type
     )
     AND EXISTS (
       SELECT 1
       FROM public.payments p
       WHERE p.booking_id = OLD.id
         AND p.payment_status = 'refunded'::public.payment_status_type
           AND p.amount = OLD.gross_amount
         AND (
           SELECT COALESCE(SUM(r.refund_amount), 0)
           FROM public.refunds r
           WHERE r.payment_id = p.id
             AND r.status = 'processed'::public.refund_status_type
         ) >= p.amount
     ) THEN
    RETURN NEW;
  END IF;

  -- Internal trigger cascades and trusted backend callbacks are the only
  -- generic bypasses. Scoped Admin permissions are not a trigger bypass.
  IF session_user IN ('postgres', 'supabase_admin')
     OR COALESCE(auth.jwt() ->> 'role', '') = 'service_role'
     OR pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'cancelled_by_customer'::public.booking_status_type THEN
    IF v_actor IS NULL OR v_actor <> OLD.customer_id THEN
      RAISE EXCEPTION 'Hanya Customer pemesan yang dapat membatalkan booking sebagai cancelled_by_customer.';
    END IF;

    -- The supported Customer cancellation RPC creates this case before changing
    -- booking status. Direct status updates cannot bypass the refund policy.
    IF NOT EXISTS (
      SELECT 1
      FROM public.customer_cancellation_cases c
      WHERE c.booking_id = OLD.id
        AND c.customer_id = OLD.customer_id
        AND c.policy_code IN ('unpaid_cancel', 'more_than_24h', '6_to_24h', 'under_6h')
    ) THEN
      RAISE EXCEPTION 'Pembatalan Customer wajib melalui proses permintaan pembatalan resmi.';
    END IF;

  ELSIF NEW.status = 'cancelled_by_talent'::public.booking_status_type THEN
    IF v_actor IS NULL OR v_actor <> OLD.talent_id THEN
      RAISE EXCEPTION 'Hanya Talent pemilik booking yang dapat membatalkan booking sebagai cancelled_by_talent.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.refunds rf
      WHERE rf.booking_id = OLD.id
        AND rf.customer_id = OLD.customer_id
        AND rf.refund_amount >= OLD.gross_amount
        AND rf.status = 'requested'::public.refund_status_type
    ) THEN
      RAISE EXCEPTION 'Pembatalan Talent harus membuat permintaan refund penuh terlebih dahulu.';
    END IF;

  ELSIF NEW.status IN (
    'confirmed_by_talent'::public.booking_status_type,
    'in_progress'::public.booking_status_type
  ) THEN
    IF v_actor IS NULL OR v_actor <> OLD.talent_id THEN
      RAISE EXCEPTION 'Hanya Talent pemilik booking yang dapat mengubah status sesi ini.';
    END IF;

  ELSIF NEW.status = 'completed'::public.booking_status_type THEN
    IF NEW.customer_completed_at IS NULL OR NEW.talent_completed_at IS NULL THEN
      RAISE EXCEPTION 'Booking hanya dapat selesai setelah Customer dan Talent sama-sama mengonfirmasi sesi.';
    END IF;

  ELSIF NEW.status = 'disputed_hold'::public.booking_status_type THEN
    IF v_actor IS NULL OR v_actor NOT IN (OLD.customer_id, OLD.talent_id) THEN
      RAISE EXCEPTION 'Hanya peserta booking atau Admin Support melalui alur laporan yang dapat menahan booking.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.reports_complaints rc
      WHERE rc.booking_id = OLD.id
        AND rc.status IN ('open'::public.report_status_type, 'investigating'::public.report_status_type)
    ) THEN
      RAISE EXCEPTION 'Booking hanya dapat ditahan jika ada laporan sengketa aktif.';
    END IF;

  ELSIF NEW.status IN (
    'paid_held_in_escrow'::public.booking_status_type,
    'refunded'::public.booking_status_type,
    'expired'::public.booking_status_type
  ) THEN
    RAISE EXCEPTION 'Perubahan status ini hanya boleh dilakukan backend pembayaran atau alur Admin yang berwenang.';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.purge_bulk_customer_talent_accounts(p_actor_id uuid, p_expected_user_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  -- Never purge Member/Talent accounts while money, bookings, disputes,
  -- refunds, referral liabilities, or payout allocations remain outstanding.
  IF EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE (b.customer_id = ANY(v_current_ids) OR b.talent_id = ANY(v_current_ids))
      AND b.status IN (
        'pending_payment'::public.booking_status_type,
        'paid_held_in_escrow'::public.booking_status_type,
        'confirmed_by_talent'::public.booking_status_type,
        'in_progress'::public.booking_status_type,
        'disputed_hold'::public.booking_status_type
      )
  ) THEN
    RAISE EXCEPTION 'Pembersihan dibatalkan: masih ada booking aktif atau sengketa.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.payments p
    JOIN public.bookings b ON b.id = p.booking_id
    WHERE (b.customer_id = ANY(v_current_ids) OR b.talent_id = ANY(v_current_ids))
      AND p.payment_status IN (
        'pending'::public.payment_status_type,
        'settled_held'::public.payment_status_type,
        'disputed_hold'::public.payment_status_type
      )
  ) THEN
    RAISE EXCEPTION 'Pembersihan dibatalkan: masih ada pembayaran yang belum diselesaikan.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payout_requests pr
    WHERE pr.talent_id = ANY(v_current_ids)
      AND pr.payout_status IN (
        'requested'::public.payout_status_type,
        'processing'::public.payout_status_type
      )
  ) THEN
    RAISE EXCEPTION 'Pembersihan dibatalkan: masih ada pencairan Talent yang belum selesai.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.refunds rf
    LEFT JOIN public.bookings b ON b.id = rf.booking_id
    WHERE (rf.customer_id = ANY(v_current_ids) OR b.talent_id = ANY(v_current_ids))
      AND rf.status IN (
        'requested'::public.refund_status_type,
        'approved'::public.refund_status_type
      )
  ) THEN
    RAISE EXCEPTION 'Pembersihan dibatalkan: masih ada refund yang belum selesai.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.reports_complaints rc
    WHERE (rc.reporter_id = ANY(v_current_ids) OR rc.reported_user_id = ANY(v_current_ids))
      AND rc.status IN ('open'::public.report_status_type, 'investigating'::public.report_status_type)
  ) THEN
    RAISE EXCEPTION 'Pembersihan dibatalkan: masih ada laporan atau sengketa aktif.';
  END IF;

  -- Preserve the complete cancellation/refund decision trail for both Customer and Talent.
  -- Any linked case requires manual retention review before account cleanup.
  IF EXISTS (
    SELECT 1
    FROM public.customer_cancellation_cases cc
    LEFT JOIN public.bookings b ON b.id = cc.booking_id
    WHERE cc.customer_id = ANY(v_current_ids)
       OR b.talent_id = ANY(v_current_ids)
  ) THEN
    RAISE EXCEPTION 'Pembersihan dibatalkan: masih ada riwayat kasus pembatalan yang harus dipertahankan dan ditinjau manual.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.referral_rewards rr
    WHERE rr.referrer_id = ANY(v_current_ids)
      AND rr.status = 'pending_completion'::public.referral_reward_status_type
  ) OR EXISTS (
    SELECT 1
    FROM public.referral_rewards rr
    JOIN public.referral_relationships rel ON rel.id = rr.referral_relationship_id
    WHERE rel.referee_talent_id = ANY(v_current_ids)
      AND rr.status = 'pending_completion'::public.referral_reward_status_type
  ) THEN
    RAISE EXCEPTION 'Pembersihan dibatalkan: masih ada reward referral yang belum diselesaikan.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.talent_earnings te
    WHERE te.talent_id = ANY(v_current_ids)
      AND te.status IN (
        'held_in_escrow'::public.talent_earning_status_type,
        'disputed_hold'::public.talent_earning_status_type,
        'available_for_payout'::public.talent_earning_status_type,
        'partially_paid_out'::public.talent_earning_status_type
      )
  ) OR EXISTS (
    SELECT 1 FROM public.talent_affiliate_earnings tae
    WHERE tae.talent_id = ANY(v_current_ids)
      AND tae.status IN (
        'held_in_escrow'::public.talent_earning_status_type,
        'disputed_hold'::public.talent_earning_status_type,
        'available_for_payout'::public.talent_earning_status_type,
        'partially_paid_out'::public.talent_earning_status_type
      )
  ) THEN
    RAISE EXCEPTION 'Pembersihan dibatalkan: masih ada saldo atau pendapatan Talent yang belum diselesaikan.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.payout_earnings_allocations pa
    LEFT JOIN public.talent_earnings te ON te.id = pa.talent_earning_id
    LEFT JOIN public.talent_affiliate_earnings tae ON tae.id = pa.affiliate_earning_id
    WHERE (te.talent_id = ANY(v_current_ids) OR tae.talent_id = ANY(v_current_ids))
      AND pa.status = 'reserved'::public.payout_allocation_status_type
  ) THEN
    RAISE EXCEPTION 'Pembersihan dibatalkan: masih ada alokasi payout yang sedang dicadangkan.';
  END IF;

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
        and c.confdeltype in ('a', 'r', 'c')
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

CREATE OR REPLACE FUNCTION public.validate_booking_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  -- Only database-owned cascades and trusted backend callbacks skip this
  -- validator. Booking/Finance/Support permissions never disable invariants.
  IF session_user IN ('postgres', 'supabase_admin')
     OR COALESCE(auth.jwt() ->> 'role', '') = 'service_role'
     OR pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NEW.hourly_rate_snapshot IS DISTINCT FROM OLD.hourly_rate_snapshot
     OR NEW.gross_amount IS DISTINCT FROM OLD.gross_amount
     OR NEW.platform_fee_amount IS DISTINCT FROM OLD.platform_fee_amount
     OR NEW.talent_gross_share IS DISTINCT FROM OLD.talent_gross_share
     OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
     OR NEW.talent_id IS DISTINCT FROM OLD.talent_id
     OR NEW.activity_category_id IS DISTINCT FROM OLD.activity_category_id THEN
    RAISE EXCEPTION 'Akses Ditolak: Rincian finansial dan relasi booking tidak dapat diubah.';
  END IF;

  IF OLD.status IN (
    'paid_held_in_escrow'::public.booking_status_type,
    'confirmed_by_talent'::public.booking_status_type,
    'in_progress'::public.booking_status_type,
    'completed'::public.booking_status_type,
    'disputed_hold'::public.booking_status_type
  ) THEN
    IF NEW.start_time IS DISTINCT FROM OLD.start_time
       OR NEW.end_time IS DISTINCT FROM OLD.end_time
       OR NEW.duration_hours IS DISTINCT FROM OLD.duration_hours
       OR NEW.meeting_location_name IS DISTINCT FROM OLD.meeting_location_name
       OR NEW.meeting_location_address IS DISTINCT FROM OLD.meeting_location_address THEN
      RAISE EXCEPTION 'Akses Ditolak: Jadwal dan lokasi booking yang telah dibayar tidak dapat diubah sepihak.';
    END IF;
  END IF;

  -- The dispute snapshot can only be set/cleared by the tightly scoped
  -- Support transition accepted by guard_booking_status_actor().
  IF NEW.status_before_dispute IS DISTINCT FROM OLD.status_before_dispute
     AND NOT (
       (public.has_admin_permission('finance')
       AND NEW.status = 'refunded'::public.booking_status_type
       AND OLD.status IN (
         'paid_held_in_escrow'::public.booking_status_type,
         'confirmed_by_talent'::public.booking_status_type,
         'in_progress'::public.booking_status_type,
         'completed'::public.booking_status_type,
         'disputed_hold'::public.booking_status_type
       )
       AND EXISTS (
         SELECT 1
         FROM public.payments p
         WHERE p.booking_id = OLD.id
           AND p.payment_status = 'refunded'::public.payment_status_type
           AND p.amount = OLD.gross_amount
           AND (
             SELECT COALESCE(SUM(r.refund_amount), 0)
             FROM public.refunds r
             WHERE r.payment_id = p.id
               AND r.status = 'processed'::public.refund_status_type
           ) >= p.amount
       ))
       OR (
       public.has_admin_permission('support')
       AND (
         (
           NEW.status = 'disputed_hold'::public.booking_status_type
           AND NEW.status_before_dispute = COALESCE(OLD.status_before_dispute, OLD.status)
         )
         OR (
           OLD.status = 'disputed_hold'::public.booking_status_type
           AND OLD.status_before_dispute IS NOT NULL
           AND NEW.status = OLD.status_before_dispute
           AND NEW.status_before_dispute IS NULL
         )
       )
       )
     ) THEN
    RAISE EXCEPTION 'Akses Ditolak: snapshot status sengketa hanya dapat dikelola melalui alur moderasi Support atau refund penuh oleh Finance.';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF public.has_admin_permission('finance')
       AND NEW.status = 'refunded'::public.booking_status_type
       AND OLD.status IN (
         'paid_held_in_escrow'::public.booking_status_type,
         'confirmed_by_talent'::public.booking_status_type,
         'in_progress'::public.booking_status_type,
         'completed'::public.booking_status_type,
         'disputed_hold'::public.booking_status_type
       )
       AND EXISTS (
         SELECT 1
         FROM public.payments p
         WHERE p.booking_id = OLD.id
           AND p.payment_status = 'refunded'::public.payment_status_type
           AND p.amount = OLD.gross_amount
           AND (
             SELECT COALESCE(SUM(r.refund_amount), 0)
             FROM public.refunds r
             WHERE r.payment_id = p.id
               AND r.status = 'processed'::public.refund_status_type
           ) >= p.amount
       ) THEN
      NULL;
    ELSE
    IF OLD.status = 'pending_payment'::public.booking_status_type
       AND NEW.status NOT IN (
         'paid_held_in_escrow'::public.booking_status_type,
         'cancelled_by_customer'::public.booking_status_type,
         'expired'::public.booking_status_type
       ) THEN
      RAISE EXCEPTION 'Transisi status tidak valid dari % ke %', OLD.status, NEW.status;
    ELSIF OLD.status = 'paid_held_in_escrow'::public.booking_status_type
       AND NEW.status NOT IN (
         'confirmed_by_talent'::public.booking_status_type,
         'cancelled_by_talent'::public.booking_status_type,
         'cancelled_by_customer'::public.booking_status_type,
         'disputed_hold'::public.booking_status_type,
         'refunded'::public.booking_status_type
       ) THEN
      RAISE EXCEPTION 'Transisi status tidak valid dari % ke %', OLD.status, NEW.status;
    ELSIF OLD.status = 'confirmed_by_talent'::public.booking_status_type
       AND NEW.status NOT IN (
         'in_progress'::public.booking_status_type,
         'cancelled_by_talent'::public.booking_status_type,
         'cancelled_by_customer'::public.booking_status_type,
         'disputed_hold'::public.booking_status_type,
         'refunded'::public.booking_status_type
       ) THEN
      RAISE EXCEPTION 'Transisi status tidak valid dari % ke %', OLD.status, NEW.status;
    ELSIF OLD.status = 'in_progress'::public.booking_status_type
       AND NEW.status NOT IN (
         'completed'::public.booking_status_type,
         'disputed_hold'::public.booking_status_type
       ) THEN
      RAISE EXCEPTION 'Transisi status tidak valid dari % ke %', OLD.status, NEW.status;
    ELSIF OLD.status = 'completed'::public.booking_status_type
       AND NEW.status NOT IN ('disputed_hold'::public.booking_status_type) THEN
      RAISE EXCEPTION 'Transisi status tidak valid dari % ke %', OLD.status, NEW.status;
    ELSIF OLD.status = 'disputed_hold'::public.booking_status_type
       AND (
         OLD.status_before_dispute IS NULL
         OR NEW.status IS DISTINCT FROM OLD.status_before_dispute
         OR NEW.status_before_dispute IS NOT NULL
         OR NOT public.has_admin_permission('support')
       ) THEN
      RAISE EXCEPTION 'Booking sengketa hanya dapat dipulihkan Support ke status sebelum sengketa setelah laporan selesai.';
    ELSIF OLD.status IN (
      'refunded'::public.booking_status_type,
      'cancelled_by_customer'::public.booking_status_type,
      'cancelled_by_talent'::public.booking_status_type,
      'expired'::public.booking_status_type
    ) THEN
      RAISE EXCEPTION 'Booking yang sudah selesai/batal tidak dapat diubah statusnya.';
    END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_process_refund(p_refund_id uuid, p_new_status refund_status_type, p_provider_refund_id text DEFAULT NULL::text, p_admin_notes text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_refund public.refunds%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_case public.customer_cancellation_cases%ROWTYPE;
  v_already_processed bigint := 0;
  v_full_refund boolean := false;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin/Finance YUKU yang dapat memproses refund.';
  END IF;

  IF p_new_status <> 'processed'::public.refund_status_type THEN
    RAISE EXCEPTION 'Refund hanya dapat ditandai selesai setelah pengembalian dana benar-benar dilakukan.';
  END IF;

  IF NULLIF(trim(COALESCE(p_provider_refund_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Referensi refund dari bank/provider wajib diisi.';
  END IF;

  SELECT * INTO v_refund
  FROM public.refunds
  WHERE id = p_refund_id
  FOR UPDATE;

  IF NOT FOUND OR v_refund.status NOT IN (
    'requested'::public.refund_status_type,
    'approved'::public.refund_status_type
  ) THEN
    RAISE EXCEPTION 'Permintaan refund tidak ditemukan atau sudah diproses.';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = v_refund.payment_id
  FOR UPDATE;

  IF NOT FOUND OR v_payment.payment_status NOT IN (
    'settled_held'::public.payment_status_type,
    'refunded'::public.payment_status_type
  ) THEN
    RAISE EXCEPTION 'Pembayaran asal tidak berada dalam status yang dapat direfund.';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = v_refund.booking_id
  FOR UPDATE;

  IF NOT FOUND OR v_booking.id <> v_payment.booking_id THEN
    RAISE EXCEPTION 'Booking tidak cocok dengan pembayaran asal.';
  END IF;

  IF v_payment.amount IS DISTINCT FROM v_booking.gross_amount THEN
    RAISE EXCEPTION 'Nominal pembayaran tidak cocok dengan total booking. Refund dihentikan untuk rekonsiliasi Finance.';
  END IF;

  SELECT COALESCE(SUM(refund_amount), 0)::bigint
  INTO v_already_processed
  FROM public.refunds
  WHERE payment_id = v_refund.payment_id
    AND status = 'processed'::public.refund_status_type
    AND id <> p_refund_id;

  IF v_already_processed + v_refund.refund_amount > v_payment.amount THEN
    RAISE EXCEPTION 'Total refund melebihi jumlah pembayaran.';
  END IF;

  -- Partial refunds are only permitted for the automatic portion of a
  -- customer cancellation policy. Any retained amount requires the
  -- dedicated Admin case-resolution RPC.
  SELECT * INTO v_case
  FROM public.customer_cancellation_cases
  WHERE booking_id = v_booking.id
    AND payment_id = v_payment.id
  FOR UPDATE;

  IF FOUND THEN
    IF v_already_processed + v_refund.refund_amount > v_case.automatic_refund_amount THEN
      RAISE EXCEPTION 'Refund ini melebihi bagian otomatis sesuai kebijakan pembatalan. Dana tertahan harus diputuskan melalui kasus Admin.';
    END IF;
  ELSIF v_already_processed + v_refund.refund_amount < v_payment.amount THEN
    RAISE EXCEPTION 'Refund parsial di luar kebijakan pembatalan memerlukan proses kasus Admin khusus.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.refunds
    WHERE provider_refund_id = trim(p_provider_refund_id)
      AND id <> p_refund_id
  ) THEN
    RAISE EXCEPTION 'Referensi refund provider sudah pernah digunakan.';
  END IF;

  v_full_refund := (v_already_processed + v_refund.refund_amount = v_payment.amount);

  UPDATE public.refunds
  SET status = 'processed'::public.refund_status_type,
      provider_refund_id = trim(p_provider_refund_id),
      processed_by_admin_id = auth.uid(),
      processed_at = NOW()
  WHERE id = p_refund_id;

  IF v_full_refund THEN
    UPDATE public.payments
    SET payment_status = 'refunded'::public.payment_status_type,
        updated_at = NOW()
    WHERE id = v_refund.payment_id;

    UPDATE public.commission_records
    SET platform_commission_amount = 0,
        talent_gross_share = 0,
        referral_payout_reserved = 0,
        net_platform_revenue = 0
    WHERE booking_id = v_refund.booking_id;

    UPDATE public.referral_rewards
    SET status = 'cancelled_disputed'::public.referral_reward_status_type,
        status_before_dispute = NULL
    WHERE booking_id = v_refund.booking_id;

    -- Trigger performs an idempotent Talent earning reversal. Existing
    -- customer/talent cancellation statuses have already invoked it.
    IF v_booking.status NOT IN (
      'cancelled_by_customer'::public.booking_status_type,
      'cancelled_by_talent'::public.booking_status_type,
      'refunded'::public.booking_status_type
    ) THEN
      UPDATE public.bookings
      SET status = 'refunded'::public.booking_status_type,
          status_before_dispute = NULL,
          updated_at = NOW()
      WHERE id = v_booking.id;
    END IF;
  END IF;

  INSERT INTO public.admin_audit_logs (
    admin_user_id, action_type, target_table, target_id, old_data, new_data
  )
  VALUES (
    auth.uid(), 'admin_process_refund', 'refunds', p_refund_id::text,
    jsonb_build_object(
      'status', v_refund.status,
      'refund_amount', v_refund.refund_amount,
      'payment_id', v_refund.payment_id
    ),
    jsonb_build_object(
      'status', p_new_status,
      'provider_refund_id', trim(p_provider_refund_id),
      'admin_notes', p_admin_notes,
      'payment_marked_refunded', v_full_refund,
      'booking_status_after_full_refund', CASE WHEN v_full_refund THEN
        CASE WHEN v_booking.status IN (
          'cancelled_by_customer'::public.booking_status_type,
          'cancelled_by_talent'::public.booking_status_type
        ) THEN v_booking.status::text ELSE 'refunded' END
        ELSE v_booking.status::text END
    )
  );

  RETURN TRUE;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_ktp(
  p_user_id uuid,
  p_decision public.ktp_status_type,
  p_reason text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_current_status public.ktp_status_type;
  v_target_role public.user_role_type;
  v_old_account_status public.account_status_type;
  v_new_account_status public.account_status_type;
  v_old_is_verified_18 boolean;
  v_new_is_verified_18 boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT u.role, u.account_status, u.is_verified_18
  INTO v_target_role, v_old_account_status, v_old_is_verified_18
  FROM public.users u
  WHERE u.id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengguna tidak ditemukan.';
  END IF;

  IF v_target_role = 'talent'::public.user_role_type THEN
    IF NOT public.has_admin_permission('talent') THEN
      RAISE EXCEPTION 'Akses ditolak: pemeriksaan KTP Talent memerlukan izin Talent.';
    END IF;
  ELSIF v_target_role = 'customer'::public.user_role_type THEN
    IF NOT public.has_admin_permission('support') THEN
      RAISE EXCEPTION 'Akses ditolak: pemeriksaan KTP Customer memerlukan izin Support.';
    END IF;
  ELSE
    RAISE EXCEPTION 'Jenis akun ini tidak dapat diproses melalui verifikasi KTP.';
  END IF;

  IF p_decision IS NULL OR p_decision NOT IN (
    'verified'::public.ktp_status_type,
    'rejected'::public.ktp_status_type
  ) THEN
    RAISE EXCEPTION 'Keputusan verifikasi KTP hanya boleh verified atau rejected.';
  END IF;

  SELECT ui.ktp_verification_status
  INTO v_current_status
  FROM public.user_identities ui
  WHERE ui.id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permohonan ditolak: data identitas pengguna tidak ditemukan.';
  END IF;

  IF v_current_status <> 'pending_review'::public.ktp_status_type THEN
    RAISE EXCEPTION 'Permohonan ditolak: verifikasi KTP hanya dapat diproses untuk status pending_review.';
  END IF;

  UPDATE public.user_identities
  SET ktp_verification_status = p_decision,
      ktp_rejection_reason = CASE
        WHEN p_decision = 'rejected'::public.ktp_status_type THEN NULLIF(trim(COALESCE(p_reason, '')), '')
        ELSE NULL
      END,
      verified_at = CASE
        WHEN p_decision = 'verified'::public.ktp_status_type THEN now()
        ELSE NULL
      END,
      verified_by_admin_id = CASE
        WHEN p_decision = 'verified'::public.ktp_status_type THEN auth.uid()
        ELSE NULL
      END
  WHERE id = p_user_id;

  IF p_decision = 'verified'::public.ktp_status_type THEN
    UPDATE public.users
    SET is_verified_18 = true,
        account_status = CASE
          WHEN account_status = 'pending_verification'::public.account_status_type
            THEN 'active'::public.account_status_type
          ELSE account_status
        END
    WHERE id = p_user_id;
  ELSE
    UPDATE public.users
    SET is_verified_18 = false
    WHERE id = p_user_id;
  END IF;

  SELECT u.account_status, u.is_verified_18
  INTO v_new_account_status, v_new_is_verified_18
  FROM public.users u
  WHERE u.id = p_user_id;

  INSERT INTO public.admin_audit_logs (
    admin_user_id, action_type, target_table, target_id, old_data, new_data, created_at
  )
  VALUES (
    auth.uid(),
    'admin_review_ktp',
    'user_identities',
    p_user_id::text,
    jsonb_build_object(
      'role', v_target_role,
      'ktp_verification_status', v_current_status,
      'account_status', v_old_account_status,
      'is_verified_18', v_old_is_verified_18
    ),
    jsonb_build_object(
      'role', v_target_role,
      'ktp_verification_status', p_decision,
      'account_status', v_new_account_status,
      'is_verified_18', v_new_is_verified_18,
      'rejection_reason', CASE
        WHEN p_decision = 'rejected'::public.ktp_status_type THEN NULLIF(trim(COALESCE(p_reason, '')), '')
        ELSE NULL
      END
    ),
    now()
  );

  RETURN true;
END;
$function$;

-- Server-side Super Admin overview aggregates. Financial income is recognized
-- only from the commission ledger after the escrow payment has been released.
CREATE OR REPLACE FUNCTION public.get_super_admin_dashboard_metrics()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_metrics jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Akses ditolak: ringkasan bisnis hanya untuk Super Admin.';
  END IF;

  SELECT jsonb_build_object(
    'total_customers', (
      SELECT count(*) FROM public.users u
      WHERE u.role = 'customer'::public.user_role_type
    ),
    'total_talents', (
      SELECT count(*) FROM public.users u
      WHERE u.role = 'talent'::public.user_role_type
    ),
    'talents_waiting_review', (
      SELECT count(*)
      FROM public.talent_profiles tp
      JOIN public.users u ON u.id = tp.id
      LEFT JOIN public.user_identities ui ON ui.id = tp.id
      WHERE u.role = 'talent'::public.user_role_type
        AND (
          tp.is_approved IS NOT TRUE
          OR ui.ktp_verification_status IS DISTINCT FROM 'verified'::public.ktp_status_type
          OR u.account_status IS DISTINCT FROM 'active'::public.account_status_type
          OR u.is_verified_18 IS NOT TRUE
        )
    ),
    'pending_payment_bookings', (
      SELECT count(*) FROM public.bookings b
      WHERE b.status = 'pending_payment'::public.booking_status_type
    ),
    'active_bookings', (
      SELECT count(*) FROM public.bookings b
      WHERE b.status IN (
        'paid_held_in_escrow'::public.booking_status_type,
        'confirmed_by_talent'::public.booking_status_type,
        'in_progress'::public.booking_status_type,
        'disputed_hold'::public.booking_status_type
      )
    ),
    'completed_paid_bookings', (
      SELECT count(*)
      FROM public.bookings b
      WHERE b.status = 'completed'::public.booking_status_type
        AND EXISTS (
          SELECT 1 FROM public.payments p
          WHERE p.booking_id = b.id
            AND p.payment_status IN (
              'settled_held'::public.payment_status_type,
              'released_to_talent'::public.payment_status_type
            )
        )
    ),
    'gmv_completed_paid', (
      SELECT COALESCE(sum(b.gross_amount), 0)
      FROM public.bookings b
      WHERE b.status = 'completed'::public.booking_status_type
        AND EXISTS (
          SELECT 1 FROM public.payments p
          WHERE p.booking_id = b.id
            AND p.payment_status IN (
              'settled_held'::public.payment_status_type,
              'released_to_talent'::public.payment_status_type
            )
        )
    ),
    'platform_commission_realized', (
      SELECT COALESCE(sum(cr.net_platform_revenue), 0)
      FROM public.commission_records cr
      JOIN public.bookings b ON b.id = cr.booking_id
      WHERE b.status = 'completed'::public.booking_status_type
        AND EXISTS (
          SELECT 1 FROM public.payments p
          WHERE p.booking_id = b.id
            AND p.payment_status = 'released_to_talent'::public.payment_status_type
        )
    ),
    'escrow_amount_held', (
      SELECT COALESCE(sum(GREATEST(
        p.amount - COALESCE((
          SELECT sum(r.refund_amount)
          FROM public.refunds r
          WHERE r.payment_id = p.id
            AND r.status = 'processed'::public.refund_status_type
        ), 0),
        0
      )), 0)
      FROM public.payments p
      WHERE p.payment_status IN (
        'settled_held'::public.payment_status_type,
        'disputed_hold'::public.payment_status_type
      )
    ),
    'payout_pending_count', (
      SELECT count(*) FROM public.payout_requests pr
      WHERE pr.payout_status IN (
        'requested'::public.payout_status_type,
        'processing'::public.payout_status_type
      )
    ),
    'payout_pending_amount', (
      SELECT COALESCE(sum(pr.amount), 0) FROM public.payout_requests pr
      WHERE pr.payout_status IN (
        'requested'::public.payout_status_type,
        'processing'::public.payout_status_type
      )
    ),
    'refund_pending_count', (
      SELECT count(*) FROM public.refunds rf
      WHERE rf.status IN (
        'requested'::public.refund_status_type,
        'approved'::public.refund_status_type
      )
    ),
    'refund_pending_amount', (
      SELECT COALESCE(sum(rf.refund_amount), 0) FROM public.refunds rf
      WHERE rf.status IN (
        'requested'::public.refund_status_type,
        'approved'::public.refund_status_type
      )
    ),
    'qris_pending_review_count', (
      SELECT count(*) FROM public.qris_payment_submissions q
      WHERE q.status = 'pending_review'
    ),
    'bank_transfer_pending_review_count', (
      SELECT count(*) FROM public.bank_transfer_submissions bt
      WHERE bt.status = 'pending_review'
    ),
    'active_reports_count', (
      SELECT count(*) FROM public.reports_complaints rc
      WHERE rc.status IN (
        'open'::public.report_status_type,
        'investigating'::public.report_status_type
      )
    ),
    'pending_referral_rewards_count', (
      SELECT count(*) FROM public.referral_rewards rr
      WHERE rr.status = 'pending_completion'::public.referral_reward_status_type
    ),
    'settled_payments_missing_commission_count', (
      SELECT count(*)
      FROM public.payments p
      WHERE p.payment_status IN (
        'settled_held'::public.payment_status_type,
        'disputed_hold'::public.payment_status_type,
        'released_to_talent'::public.payment_status_type
      )
        AND NOT EXISTS (
          SELECT 1 FROM public.commission_records cr
          WHERE cr.booking_id = p.booking_id
        )
    ),
    'generated_at', clock_timestamp()
  )
  INTO v_metrics;

  RETURN v_metrics;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_super_admin_dashboard_metrics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_super_admin_dashboard_metrics() TO authenticated;

