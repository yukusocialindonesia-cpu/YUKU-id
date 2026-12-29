-- Reassert Merchant owner-status visibility after legacy migrations 97 and 98.
-- Those non-timestamped migrations sort after timestamped migrations in clean replay
-- and otherwise restore public media policies without the owner-active boundary.

DROP POLICY IF EXISTS merchant_media_public_or_member_read ON public.merchant_media;
CREATE POLICY merchant_media_public_or_member_read
ON public.merchant_media
FOR SELECT
TO anon, authenticated
USING (
  (
    EXISTS (
      SELECT 1
      FROM public.merchant_businesses mb
      WHERE mb.id = merchant_media.business_id
        AND mb.review_status = 'approved'
    )
    AND private.is_merchant_business_owner_active(business_id)
  )
  OR private.has_merchant_business_access(business_id)
  OR private.is_merchant_admin()
);

-- The Storage policy from legacy migration 98 independently grants anonymous
-- reads. Apply the same owner-active condition so direct object URLs are covered.
DROP POLICY IF EXISTS merchant_media_storage_public_approved_read ON storage.objects;
CREATE POLICY merchant_media_storage_public_approved_read
ON storage.objects
FOR SELECT
TO anon
USING (
  bucket_id = 'merchant-media'
  AND EXISTS (
    SELECT 1
    FROM public.merchant_media mm
    JOIN public.merchant_businesses mb ON mb.id = mm.business_id
    WHERE mm.storage_path = storage.objects.name
      AND mb.review_status = 'approved'
      AND private.is_merchant_business_owner_active(mm.business_id)
  )
);
 
-- Reassert the Super Admin dashboard metric after legacy migration 81.
-- Migration 81 is replayed after timestamped migrations and otherwise restores
-- disputed bookings to the active_bookings count.
CREATE OR REPLACE FUNCTION public.get_super_admin_dashboard_metrics()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_metrics jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Akses ditolak: ringkasan bisnis hanya untuk Super Admin.';
  END IF;
  SELECT jsonb_build_object(
    'total_customers', (SELECT count(*) FROM public.users u WHERE u.role='customer'::public.user_role_type AND u.deleted_at IS NULL AND u.email NOT LIKE 'deleted+%@accounts.yuku.invalid'),
    'total_talents', (SELECT count(*) FROM public.users u WHERE u.role='talent'::public.user_role_type AND u.deleted_at IS NULL AND u.email NOT LIKE 'deleted+%@accounts.yuku.invalid'),
    'talents_waiting_review', (
      SELECT count(*)
      FROM public.users u
      JOIN public.talent_profiles tp ON tp.id = u.id
      JOIN public.user_identities ui ON ui.id = u.id
      WHERE u.role = 'talent'::public.user_role_type
        AND u.deleted_at IS NULL
        AND u.email NOT LIKE 'deleted+%@accounts.yuku.invalid'
        AND u.account_status = 'pending_verification'
        AND ui.ktp_verification_status = 'pending_review'
        AND ui.ktp_storage_path IS NOT NULL
        AND ui.selfie_storage_path IS NOT NULL
        AND length(ui.ktp_number) = 16
        AND ui.ktp_number !~ '[^0-9]'
    ),
    'pending_payment_bookings', (SELECT count(*) FROM public.bookings b WHERE b.status='pending_payment'::public.booking_status_type),
    'active_bookings', (SELECT count(*) FROM public.bookings b WHERE b.status IN ('paid_held_in_escrow'::public.booking_status_type,'confirmed_by_talent'::public.booking_status_type,'in_progress'::public.booking_status_type)),
    'disputed_bookings', (SELECT count(*) FROM public.bookings b WHERE b.status='disputed_hold'::public.booking_status_type),
    'completed_paid_bookings', (SELECT count(*) FROM public.bookings b WHERE b.status='completed'::public.booking_status_type AND EXISTS (SELECT 1 FROM public.payments p WHERE p.booking_id=b.id AND p.payment_status IN ('settled_held'::public.payment_status_type,'released_to_talent'::public.payment_status_type))),
    'gmv_completed_paid', (SELECT COALESCE(sum(b.gross_amount),0) FROM public.bookings b WHERE b.status='completed'::public.booking_status_type AND EXISTS (SELECT 1 FROM public.payments p WHERE p.booking_id=b.id AND p.payment_status IN ('settled_held'::public.payment_status_type,'released_to_talent'::public.payment_status_type))),
    'platform_commission_realized', (SELECT COALESCE(sum(cr.net_platform_revenue),0) FROM public.commission_records cr JOIN public.bookings b ON b.id=cr.booking_id WHERE b.status='completed'::public.booking_status_type AND EXISTS (SELECT 1 FROM public.payments p WHERE p.booking_id=b.id AND p.payment_status='released_to_talent'::public.payment_status_type)),
    'escrow_amount_held', (SELECT COALESCE(sum(GREATEST(p.amount-COALESCE((SELECT sum(r.refund_amount) FROM public.refunds r WHERE r.payment_id=p.id AND r.status='processed'::public.refund_status_type),0),0)),0) FROM public.payments p WHERE p.payment_status IN ('settled_held'::public.payment_status_type,'disputed_hold'::public.payment_status_type)),
    'payout_pending_count', (SELECT count(*) FROM public.payout_requests pr WHERE pr.payout_status IN ('requested'::public.payout_status_type,'processing'::public.payout_status_type)),
    'payout_pending_amount', (SELECT COALESCE(sum(pr.amount),0) FROM public.payout_requests pr WHERE pr.payout_status IN ('requested'::public.payout_status_type,'processing'::public.payout_status_type)),
    'refund_pending_count', (SELECT count(*) FROM public.refunds rf WHERE rf.status IN ('requested'::public.refund_status_type,'approved'::public.refund_status_type)),
    'refund_pending_amount', (SELECT COALESCE(sum(rf.refund_amount),0) FROM public.refunds rf WHERE rf.status IN ('requested'::public.refund_status_type,'approved'::public.refund_status_type)),
    'qris_pending_review_count', (SELECT count(*) FROM public.qris_payment_submissions q WHERE q.status='pending_review'),
    'bank_transfer_pending_review_count', (SELECT count(*) FROM public.bank_transfer_submissions bt WHERE bt.status='pending_review'),
    'active_reports_count', (SELECT count(*) FROM public.reports_complaints rc WHERE rc.status IN ('open'::public.report_status_type,'investigating'::public.report_status_type)),
    'pending_referral_rewards_count', (SELECT count(*) FROM public.referral_rewards rr WHERE rr.status='pending_completion'::public.referral_reward_status_type),
    'settled_payments_missing_commission_count', (SELECT count(*) FROM public.payments p WHERE p.payment_status IN ('settled_held'::public.payment_status_type,'disputed_hold'::public.payment_status_type,'released_to_talent'::public.payment_status_type) AND NOT EXISTS (SELECT 1 FROM public.commission_records cr WHERE cr.booking_id=p.booking_id)),
    'generated_at', clock_timestamp()
  ) INTO v_metrics;
  RETURN v_metrics;
END;
$function$;
