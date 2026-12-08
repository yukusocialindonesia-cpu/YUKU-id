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

    -- The only supported Customer cancellation path creates this case first.
    -- Direct status updates must not bypass the refund/retention policy.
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
$function$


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
