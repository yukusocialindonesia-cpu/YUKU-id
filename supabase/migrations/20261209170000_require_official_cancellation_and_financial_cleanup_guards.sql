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

-- Keep the original purge implementation private behind a financial-history guard.
ALTER FUNCTION public.purge_bulk_customer_talent_accounts(uuid, uuid[])
  RENAME TO purge_bulk_customer_talent_accounts_unchecked_20261209;

REVOKE ALL ON FUNCTION public.purge_bulk_customer_talent_accounts_unchecked_20261209(uuid, uuid[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_bulk_customer_talent_accounts_unchecked_20261209(uuid, uuid[])
  TO service_role;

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
  v_booking_count integer := 0;
  v_refund_count integer := 0;
  v_payout_count integer := 0;
  v_talent_earning_count integer := 0;
  v_affiliate_earning_count integer := 0;
  v_referral_reward_count integer := 0;
  v_referral_relationship_count integer := 0;
  v_qris_count integer := 0;
  v_cancellation_case_count integer := 0;
  v_report_count integer := 0;
  v_business_count integer := 0;
  v_blockers text[] := ARRAY[]::text[];
BEGIN
  IF COALESCE(auth.jwt()->>'role', '') <> 'service_role' THEN
    RAISE EXCEPTION 'Akses ditolak.';
  END IF;

  IF NOT private.is_super_admin(p_actor_id) OR NOT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = p_actor_id
      AND u.role = 'admin'::public.user_role_type
      AND u.account_status = 'active'
  ) THEN
    RAISE EXCEPTION 'Hanya Super Admin aktif yang dapat menjalankan pembersihan akun.';
  END IF;

  -- Lock identity/profile rows first. FK checks for new bookings and payouts
  -- require KEY SHARE locks and therefore cannot race this cleanup decision.
  PERFORM 1
  FROM public.users u
  WHERE u.id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]))
  FOR UPDATE;

  PERFORM 1
  FROM public.customer_profiles cp
  WHERE cp.id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]))
  FOR UPDATE;

  PERFORM 1
  FROM public.talent_profiles tp
  WHERE tp.id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]))
  FOR UPDATE;

  SELECT count(*)::integer INTO v_booking_count
  FROM public.bookings b
  WHERE b.customer_id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]))
     OR b.talent_id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]));

  SELECT count(*)::integer INTO v_refund_count
  FROM public.refunds r
  WHERE r.customer_id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]));

  SELECT count(*)::integer INTO v_payout_count
  FROM public.payout_requests p
  WHERE p.talent_id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]));

  SELECT count(*)::integer INTO v_talent_earning_count
  FROM public.talent_earnings e
  WHERE e.talent_id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]));

  SELECT count(*)::integer INTO v_affiliate_earning_count
  FROM public.talent_affiliate_earnings e
  WHERE e.talent_id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]));

  SELECT count(*)::integer INTO v_referral_reward_count
  FROM public.referral_rewards r
  WHERE r.referrer_id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]));

  SELECT count(*)::integer INTO v_referral_relationship_count
  FROM public.referral_relationships r
  WHERE r.referrer_id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]))
     OR r.referee_talent_id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]));

  SELECT count(*)::integer INTO v_qris_count
  FROM public.qris_payment_submissions q
  WHERE q.customer_id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]));

  SELECT count(*)::integer INTO v_cancellation_case_count
  FROM public.customer_cancellation_cases c
  WHERE c.customer_id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]));

  SELECT count(*)::integer INTO v_report_count
  FROM public.reports_complaints r
  WHERE r.reporter_id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]))
     OR r.reported_user_id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]));

  SELECT count(*)::integer INTO v_business_count
  FROM public.merchant_businesses b
  WHERE b.owner_user_id = ANY(COALESCE(p_expected_user_ids, ARRAY[]::uuid[]));

  IF v_booking_count > 0 THEN v_blockers := array_append(v_blockers, format('booking=%s', v_booking_count)); END IF;
  IF v_refund_count > 0 THEN v_blockers := array_append(v_blockers, format('refund=%s', v_refund_count)); END IF;
  IF v_payout_count > 0 THEN v_blockers := array_append(v_blockers, format('payout=%s', v_payout_count)); END IF;
  IF v_talent_earning_count > 0 THEN v_blockers := array_append(v_blockers, format('talent_earning=%s', v_talent_earning_count)); END IF;
  IF v_affiliate_earning_count > 0 THEN v_blockers := array_append(v_blockers, format('affiliate_earning=%s', v_affiliate_earning_count)); END IF;
  IF v_referral_reward_count > 0 THEN v_blockers := array_append(v_blockers, format('referral_reward=%s', v_referral_reward_count)); END IF;
  IF v_referral_relationship_count > 0 THEN v_blockers := array_append(v_blockers, format('referral_relationship=%s', v_referral_relationship_count)); END IF;
  IF v_qris_count > 0 THEN v_blockers := array_append(v_blockers, format('qris_submission=%s', v_qris_count)); END IF;
  IF v_cancellation_case_count > 0 THEN v_blockers := array_append(v_blockers, format('cancellation_case=%s', v_cancellation_case_count)); END IF;
  IF v_report_count > 0 THEN v_blockers := array_append(v_blockers, format('report=%s', v_report_count)); END IF;
  IF v_business_count > 0 THEN v_blockers := array_append(v_blockers, format('merchant_business=%s', v_business_count)); END IF;

  IF cardinality(v_blockers) > 0 THEN
    RAISE EXCEPTION 'Pembersihan diblokir: akun memiliki riwayat atau kewajiban marketplace/keuangan (%). Tidak ada data yang dihapus.',
      array_to_string(v_blockers, ', ')
      USING ERRCODE = '23514';
  END IF;

  RETURN public.purge_bulk_customer_talent_accounts_unchecked_20261209(
    p_actor_id,
    p_expected_user_ids
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.purge_bulk_customer_talent_accounts(uuid, uuid[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_bulk_customer_talent_accounts(uuid, uuid[])
  TO service_role;
