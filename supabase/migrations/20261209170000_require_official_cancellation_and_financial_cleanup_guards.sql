-- P1 hardening: require official cancellation case before Customer status transition.
-- Also protect account cleanup from deleting users with marketplace/financial history.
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

    -- A Customer may change the booking status only after the official
    -- cancellation RPC has created the immutable, one-per-booking case.
    -- Direct REST updates cannot create this case because authenticated users
    -- have no INSERT/UPDATE/DELETE privilege on customer_cancellation_cases.
    IF NOT EXISTS (
      SELECT 1
      FROM public.customer_cancellation_cases c
      WHERE c.booking_id = OLD.id
        AND c.customer_id = OLD.customer_id
    ) THEN
      RAISE EXCEPTION 'Pembatalan wajib melalui request_customer_cancellation() agar kebijakan refund dan audit tercatat.';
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

-- The repository and Production use the established single-account purge RPC.
-- Expose a bulk wrapper for the Admin UI without inventing a second purge engine.
-- All guards run before the first deletion; PostgreSQL rolls the whole RPC back on error.
CREATE OR REPLACE FUNCTION public.purge_bulk_customer_talent_accounts(
  p_actor_id uuid,
  p_expected_user_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid;
  v_result jsonb;
  v_results jsonb := '[]'::jsonb;
  v_ids uuid[] := ARRAY(
    SELECT DISTINCT candidate
    FROM unnest(COALESCE(p_expected_user_ids, ARRAY[]::uuid[])) AS candidate
    WHERE candidate IS NOT NULL
    ORDER BY candidate
  );
  v_blockers text[] := ARRAY[]::text[];
BEGIN
  IF COALESCE(auth.jwt()->>'role', '') <> 'service_role' THEN
    RAISE EXCEPTION 'Akses ditolak.';
  END IF;

  IF NOT private.is_super_admin(p_actor_id) OR NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = p_actor_id
      AND u.role = 'admin'::public.user_role_type
      AND u.account_status = 'active'
  ) THEN
    RAISE EXCEPTION 'Hanya Super Admin aktif yang dapat menjalankan pembersihan akun.';
  END IF;

  -- Serialize account cleanup against signup and role changes before checking history.
  LOCK TABLE auth.users IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.users IN SHARE ROW EXCLUSIVE MODE;

  PERFORM 1 FROM public.users u WHERE u.id = ANY(v_ids) FOR UPDATE;
  PERFORM 1 FROM auth.users a WHERE a.id = ANY(v_ids) FOR UPDATE;

  IF cardinality(v_ids) = 0 THEN
    RAISE EXCEPTION 'Pilih minimal satu akun Customer/Talent.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = ANY(v_ids)
      AND u.role NOT IN ('customer'::public.user_role_type, 'talent'::public.user_role_type)
  ) OR (SELECT count(*) FROM public.users u WHERE u.id = ANY(v_ids)) <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'Daftar akun berubah atau berisi akun yang tidak dapat dihapus. Muat ulang daftar.';
  END IF;

  -- Preserve every marketplace/financial relationship, not only pending balances.
  IF EXISTS (SELECT 1 FROM public.bookings b WHERE b.customer_id = ANY(v_ids) OR b.talent_id = ANY(v_ids))
    THEN v_blockers := array_append(v_blockers, 'booking_history'); END IF;
  IF EXISTS (SELECT 1 FROM public.payments p JOIN public.bookings b ON b.id=p.booking_id WHERE b.customer_id=ANY(v_ids) OR b.talent_id=ANY(v_ids))
    THEN v_blockers := array_append(v_blockers, 'payment_history'); END IF;
  IF EXISTS (SELECT 1 FROM public.refunds r WHERE r.customer_id=ANY(v_ids))
    THEN v_blockers := array_append(v_blockers, 'refund_history'); END IF;
  IF EXISTS (SELECT 1 FROM public.payout_requests p WHERE p.talent_id=ANY(v_ids))
    THEN v_blockers := array_append(v_blockers, 'payout_history'); END IF;
  IF EXISTS (SELECT 1 FROM public.talent_earnings e WHERE e.talent_id=ANY(v_ids))
    THEN v_blockers := array_append(v_blockers, 'talent_earning_history'); END IF;
  IF EXISTS (SELECT 1 FROM public.talent_affiliate_earnings e WHERE e.talent_id=ANY(v_ids))
    THEN v_blockers := array_append(v_blockers, 'affiliate_earning_history'); END IF;
  IF EXISTS (SELECT 1 FROM public.referral_rewards r WHERE r.referrer_id=ANY(v_ids))
    THEN v_blockers := array_append(v_blockers, 'referral_reward_history'); END IF;
  IF EXISTS (SELECT 1 FROM public.referral_relationships r WHERE r.referrer_id=ANY(v_ids) OR r.referee_talent_id=ANY(v_ids))
    THEN v_blockers := array_append(v_blockers, 'referral_relationship_history'); END IF;
  IF EXISTS (SELECT 1 FROM public.qris_payment_submissions q WHERE q.customer_id=ANY(v_ids))
    THEN v_blockers := array_append(v_blockers, 'qris_submission_history'); END IF;
  IF EXISTS (SELECT 1 FROM public.customer_cancellation_cases c WHERE c.customer_id=ANY(v_ids))
    THEN v_blockers := array_append(v_blockers, 'cancellation_history'); END IF;
  IF EXISTS (SELECT 1 FROM public.reports_complaints r WHERE r.reporter_id=ANY(v_ids) OR r.reported_user_id=ANY(v_ids))
    THEN v_blockers := array_append(v_blockers, 'report_history'); END IF;
  IF EXISTS (SELECT 1 FROM public.merchant_businesses b WHERE b.owner_user_id=ANY(v_ids))
    THEN v_blockers := array_append(v_blockers, 'merchant_business_history'); END IF;
  IF EXISTS (
    SELECT 1 FROM public.payout_earnings_allocations a
    LEFT JOIN public.talent_earnings e ON e.id=a.talent_earning_id
    LEFT JOIN public.talent_affiliate_earnings ae ON ae.id=a.affiliate_earning_id
    WHERE e.talent_id=ANY(v_ids) OR ae.talent_id=ANY(v_ids)
  ) THEN v_blockers := array_append(v_blockers, 'payout_allocation_history'); END IF;

  IF cardinality(v_blockers) > 0 THEN
    RAISE EXCEPTION 'Pembersihan diblokir: akun memiliki riwayat atau kewajiban marketplace/keuangan (%). Tidak ada data yang dihapus.',
      array_to_string(v_blockers, ', ')
      USING ERRCODE = '23514';
  END IF;

  FOREACH v_user_id IN ARRAY v_ids LOOP
    v_result := public.purge_customer_talent_account(p_actor_id, v_user_id);
    v_results := v_results || jsonb_build_array(v_result);
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_accounts', cardinality(v_ids),
    'results', v_results
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.purge_bulk_customer_talent_accounts(uuid, uuid[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_bulk_customer_talent_accounts(uuid, uuid[])
  TO service_role;
