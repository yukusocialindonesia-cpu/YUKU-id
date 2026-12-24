-- Runtime row-isolation test for booking participant visibility.
-- Fixtures are transaction-local and are rolled back; triggers/FKs are bypassed
-- only while inserting synthetic rows. All RLS checks run as authenticated.
BEGIN;

SET LOCAL session_replication_role = replica;

INSERT INTO public.users (id, email, role, account_status)
VALUES
  ('a1000000-0000-4000-8000-000000000001', 'rls-customer@yuku.test', 'customer', 'active'),
  ('a1000000-0000-4000-8000-000000000002', 'rls-legacy-talent@yuku.test', 'talent', 'active'),
  ('a1000000-0000-4000-8000-000000000003', 'rls-provider-a@yuku.test', 'customer', 'active'),
  ('a1000000-0000-4000-8000-000000000004', 'rls-provider-b@yuku.test', 'customer', 'active'),
  ('a1000000-0000-4000-8000-000000000005', 'rls-super-admin@yuku.test', 'admin', 'active'),
  ('a1000000-0000-4000-8000-000000000006', 'rls-professional-placeholder-talent@yuku.test', 'talent', 'active');

INSERT INTO private.admin_accounts (user_id, admin_level, is_active)
VALUES ('a1000000-0000-4000-8000-000000000005', 'super_admin', true);

INSERT INTO public.bookings (
  id, booking_code, customer_id, talent_id, activity_category_id,
  booking_mode, start_time, end_time, duration_hours, meeting_location_name,
  hourly_rate_snapshot, gross_amount, platform_fee_amount, talent_gross_share,
  booking_kind, professional_talent_service_id,
  professional_provider_user_id_snapshot,
  professional_service_title_snapshot, professional_pricing_unit_snapshot,
  professional_quantity_snapshot, professional_unit_rate_snapshot,
  professional_delivery_mode_snapshot, professional_category_id_snapshot,
  professional_subcategory_id_snapshot, professional_category_title_snapshot,
  professional_subcategory_title_snapshot, professional_currency_snapshot,
  professional_duration_minutes_snapshot, professional_timezone_snapshot,
  professional_start_at_snapshot, professional_end_at_snapshot,
  professional_fee_policy_version_snapshot,
  professional_cancellation_policy_version_snapshot,
  professional_completion_policy_version_snapshot
)
VALUES
  (
    'b1000000-0000-4000-8000-000000000001', 'RLS-PRO-A',
    'a1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000006', 'ngopi-makan',
    'offline', now() + interval '1 day', now() + interval '1 day 1 hour',
    1, 'RLS fixture', 10000, 10000, 2000, 8000,
    'professional_service', 'c1000000-0000-4000-8000-000000000001',
    'a1000000-0000-4000-8000-000000000003',
    'Professional fixture A', 'per_hour', 1, 10000, 'offline',
    'travel-tourism', 'tour-guide', 'Travel & Tourism', 'Tour Guide',
    'IDR', 60, 'Asia/Jakarta', now() + interval '1 day',
    now() + interval '1 day 1 hour', 'id_idr_20_80_v1',
    'test-cancellation-v1', 'test-completion-v1'
  ),
  (
    'b1000000-0000-4000-8000-000000000002', 'RLS-PRO-B',
    'a1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000006', 'ngopi-makan',
    'offline', now() + interval '2 days', now() + interval '2 days 1 hour',
    1, 'RLS fixture', 10000, 10000, 2000, 8000,
    'professional_service', 'c1000000-0000-4000-8000-000000000002',
    'a1000000-0000-4000-8000-000000000004',
    'Professional fixture B', 'per_hour', 1, 10000, 'offline',
    'travel-tourism', 'tour-guide', 'Travel & Tourism', 'Tour Guide',
    'IDR', 60, 'Asia/Jakarta', now() + interval '2 days',
    now() + interval '2 days 1 hour', 'id_idr_20_80_v1',
    'test-cancellation-v1', 'test-completion-v1'
  ),
  (
    'b1000000-0000-4000-8000-000000000003', 'RLS-ACTIVITY',
    'a1000000-0000-4000-8000-000000000001',
    'a1000000-0000-4000-8000-000000000002', 'ngopi-makan',
    'offline', now() + interval '3 days', now() + interval '3 days 1 hour',
    1, 'RLS fixture', 10000, 10000, 2000, 8000,
    'activity', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
    NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
  );

SET LOCAL session_replication_role = origin;

-- Provider A sees only their own Professional booking.
SELECT set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000003', true);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.bookings
  WHERE id IN (
    'b1000000-0000-4000-8000-000000000001',
    'b1000000-0000-4000-8000-000000000002',
    'b1000000-0000-4000-8000-000000000003'
  );
  IF v_count <> 1 OR NOT EXISTS (
    SELECT 1 FROM public.bookings
    WHERE id = 'b1000000-0000-4000-8000-000000000001'
  ) THEN
    RAISE EXCEPTION 'Provider A must see only their own Professional booking; visible rows: %', v_count;
  END IF;
END;
$test$;
RESET ROLE;

-- Provider B sees only their own Professional booking, never Provider A's.
SELECT set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000004', true);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.bookings
  WHERE id IN (
    'b1000000-0000-4000-8000-000000000001',
    'b1000000-0000-4000-8000-000000000002',
    'b1000000-0000-4000-8000-000000000003'
  );
  IF v_count <> 1 OR NOT EXISTS (
    SELECT 1 FROM public.bookings
    WHERE id = 'b1000000-0000-4000-8000-000000000002'
  ) THEN
    RAISE EXCEPTION 'Provider B must see only their own Professional booking; visible rows: %', v_count;
  END IF;
END;
$test$;
RESET ROLE;

-- Customer sees all and only their own three bookings.
SELECT set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.bookings
  WHERE id IN (
    'b1000000-0000-4000-8000-000000000001',
    'b1000000-0000-4000-8000-000000000002',
    'b1000000-0000-4000-8000-000000000003'
  );
  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Customer must see all three of their bookings; visible rows: %', v_count;
  END IF;
END;
$test$;
RESET ROLE;

-- Legacy Activity Talent retains visibility only for their own Activity booking.
SELECT set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000002', true);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.bookings
  WHERE id IN (
    'b1000000-0000-4000-8000-000000000001',
    'b1000000-0000-4000-8000-000000000002',
    'b1000000-0000-4000-8000-000000000003'
  );
  IF v_count <> 1 OR NOT EXISTS (
    SELECT 1 FROM public.bookings
    WHERE id = 'b1000000-0000-4000-8000-000000000003'
  ) THEN
    RAISE EXCEPTION 'Legacy Talent must retain only their Activity booking; visible rows: %', v_count;
  END IF;
END;
$test$;
RESET ROLE;

-- Super Admin retains visibility across the fixture bookings.
SELECT set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000005', true);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.bookings
  WHERE id IN (
    'b1000000-0000-4000-8000-000000000001',
    'b1000000-0000-4000-8000-000000000002',
    'b1000000-0000-4000-8000-000000000003'
  );
  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Super Admin must see all fixture bookings; visible rows: %', v_count;
  END IF;
END;
$test$;
RESET ROLE;

ROLLBACK;
