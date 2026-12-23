-- Contract checks for the additive Professional provider earnings ledger.
DO $test$
DECLARE
  v_constraint_count integer;
  v_quote_accept_definition text;
BEGIN
  IF to_regclass('public.professional_provider_earnings') IS NULL THEN
    RAISE EXCEPTION 'professional_provider_earnings table is missing';
  END IF;

  SELECT count(*) INTO v_constraint_count
  FROM pg_constraint
  WHERE conrelid = 'public.professional_provider_earnings'::regclass
    AND conname IN (
      'professional_provider_earnings_booking_id_key',
      'professional_provider_earnings_financial_split_check',
      'professional_provider_earnings_payout_bound_check',
      'professional_provider_earnings_available_status_check'
    );

  IF v_constraint_count <> 4 THEN
    RAISE EXCEPTION 'Professional earnings ledger is missing integrity constraints';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'professional_provider_earnings'
      AND c.relrowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'Professional earnings ledger must have RLS enabled';
  END IF;

  IF has_table_privilege('anon', 'public.professional_provider_earnings', 'SELECT')
     OR has_table_privilege('authenticated', 'public.professional_provider_earnings', 'SELECT') THEN
    RAISE EXCEPTION 'Professional earnings ledger must not be readable by client roles';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.professional_provider_earnings'::regclass
      AND tgname = 'trg_guard_professional_provider_earning_source'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Professional earnings ledger must validate its booking beneficiary and financial snapshots';
  END IF;


  IF to_regclass('public.professional_provider_payout_requests') IS NULL
     OR to_regclass('public.professional_provider_payout_allocations') IS NULL THEN
    RAISE EXCEPTION 'Professional provider payout tables are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'professional_provider_payout_requests'
      AND c.relrowsecurity IS TRUE
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'professional_provider_payout_allocations'
      AND c.relrowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'Professional payout tables must have RLS enabled';
  END IF;

  IF has_table_privilege('anon', 'public.professional_provider_payout_requests', 'SELECT')
     OR has_table_privilege('authenticated', 'public.professional_provider_payout_requests', 'SELECT')
     OR has_table_privilege('anon', 'public.professional_provider_payout_allocations', 'SELECT')
     OR has_table_privilege('authenticated', 'public.professional_provider_payout_allocations', 'SELECT') THEN
    RAISE EXCEPTION 'Professional payout tables must not be directly readable by client roles';
  END IF;

  IF to_regprocedure('public.request_professional_provider_payout(bigint,text,text,text,uuid)') IS NULL
     OR to_regprocedure('public.admin_process_professional_provider_payout(uuid,text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Professional provider payout RPC functions are missing';
  END IF;

  IF NOT has_function_privilege('authenticated',
       'public.request_professional_provider_payout(bigint,text,text,text,uuid)', 'EXECUTE')
     OR has_function_privilege('anon',
       'public.request_professional_provider_payout(bigint,text,text,text,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Provider payout request RPC grants are incorrect';
  END IF;

  IF position('pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0))'
       IN pg_get_functiondef('public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Concurrent payout retries must be serialized by idempotency key';
  END IF;

  IF NOT has_function_privilege('authenticated',
       'public.admin_process_professional_provider_payout(uuid,text,text,text)', 'EXECUTE')
     OR has_function_privilege('anon',
       'public.admin_process_professional_provider_payout(uuid,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Admin payout RPC grants are incorrect';
  END IF;

  IF position('sum(a.allocated_amount)' IN pg_get_functiondef(
       'public.admin_process_professional_provider_payout(uuid,text,text,text)'::regprocedure)) = 0
     OR position('v_reserved_total <> v_payout.amount' IN pg_get_functiondef(
       'public.admin_process_professional_provider_payout(uuid,text,text,text)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Admin payout processing must reject allocations that do not exactly equal the requested payout amount';
  END IF;

  -- Payout requests must be safe under retries and concurrent reservations.
  -- Verify the actual function body enforces payload-bound idempotency and
  -- serializes balance reservations, not merely that a key column exists.
  IF position('pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0))'
       IN pg_get_functiondef(
         'public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure)) = 0
     OR position('v_existing.provider_user_id <> v_actor'
       IN pg_get_functiondef(
         'public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure)) = 0
     OR position('v_existing.amount <> p_amount'
       IN pg_get_functiondef(
         'public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure)) = 0
     OR position('v_existing.bank_account_number <> trim(p_bank_account_number)'
       IN pg_get_functiondef(
         'public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure)) = 0
     OR position('FOR UPDATE'
       IN pg_get_functiondef(
         'public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure)) = 0
     OR position('v_remaining <> 0'
       IN pg_get_functiondef(
         'public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Payout request must serialize retries, bind idempotency to provider and full request payload, lock earnings, and fail if allocation is incomplete';
  END IF;

  -- Admin settlement must be authorized and serialized on the payout row.
  -- Rejection releases reserved balance; paid settlement transfers the
  -- reservation into paid_out_amount and requires an external transfer ref.
  IF position('has_admin_permission(''finance'')'
       IN pg_get_functiondef(
         'public.admin_process_professional_provider_payout(uuid,text,text,text)'::regprocedure)) = 0
     OR position('FOR UPDATE'
       IN pg_get_functiondef(
         'public.admin_process_professional_provider_payout(uuid,text,text,text)'::regprocedure)) = 0
     OR position('allocated_payout_amount = allocated_payout_amount - v_allocation.allocated_amount'
       IN pg_get_functiondef(
         'public.admin_process_professional_provider_payout(uuid,text,text,text)'::regprocedure)) = 0
     OR position('paid_out_amount = paid_out_amount + v_allocation.allocated_amount'
       IN pg_get_functiondef(
         'public.admin_process_professional_provider_payout(uuid,text,text,text)'::regprocedure)) = 0
     OR position('p_provider_reference'
       IN pg_get_functiondef(
         'public.admin_process_professional_provider_payout(uuid,text,text,text)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Admin payout processing must require Finance permission, lock the payout, release rejected reservations, and mark paid allocations with a transfer reference';
  END IF;


  IF to_regclass('public.professional_completion_requests') IS NULL THEN
    RAISE EXCEPTION 'Professional completion hand-off table is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'professional_completion_requests'
      AND c.relrowsecurity IS TRUE
  ) OR has_table_privilege('anon', 'public.professional_completion_requests', 'SELECT')
     OR has_table_privilege('authenticated', 'public.professional_completion_requests', 'SELECT') THEN
    RAISE EXCEPTION 'Professional completion requests must be protected from direct client access';
  END IF;

  IF to_regprocedure('public.request_professional_booking_completion(uuid,text,text[])') IS NULL
     OR to_regprocedure('public.confirm_professional_booking_completion(uuid)') IS NULL
     OR to_regprocedure('public.route_overdue_professional_completions_to_admin()') IS NULL THEN
    RAISE EXCEPTION 'Professional completion lifecycle RPC functions are missing';
  END IF;

  IF NOT has_function_privilege('authenticated',
       'public.request_professional_booking_completion(uuid,text,text[])', 'EXECUTE')
     OR NOT has_function_privilege('authenticated',
       'public.confirm_professional_booking_completion(uuid)', 'EXECUTE')
     OR has_function_privilege('anon',
       'public.request_professional_booking_completion(uuid,text,text[])', 'EXECUTE')
     OR has_function_privilege('anon',
       'public.confirm_professional_booking_completion(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Professional completion RPC grants are incorrect';
  END IF;

  IF NOT has_function_privilege('service_role',
       'public.route_overdue_professional_completions_to_admin()', 'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.route_overdue_professional_completions_to_admin()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Overdue Professional completion routing must be backend-only';
  END IF;



  IF to_regprocedure('public.admin_review_professional_completion(uuid,text,text)') IS NULL
     OR NOT has_function_privilege('authenticated',
       'public.admin_review_professional_completion(uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('anon',
       'public.admin_review_professional_completion(uuid,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Admin completion review RPC is missing or its grants are incorrect';
  END IF;

  IF position('round(NEW.gross_earning * 0.20)' IN
       pg_get_functiondef('public.guard_professional_provider_earning_source()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Professional ledger must enforce the agreed 20/80 split';
  END IF;

  IF to_regprocedure('public.guard_professional_booking_creation_disabled()') IS NULL
     OR to_regprocedure('public.guard_professional_booking_completion_disabled()') IS NULL THEN
    RAISE EXCEPTION 'Fail-closed Professional booking guards must remain present until end-to-end integration is ready';
  END IF;

  -- The guard functions existing is not enough: their live triggers must remain
  -- attached and enabled, otherwise Professional inserts can reach Activity-only
  -- NOT NULL columns and financial triggers.
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'bookings'
      AND t.tgname = 'trg_guard_professional_booking_creation_disabled'
      AND t.tgenabled IN ('O', 'A')
      AND NOT t.tgisinternal
      AND pg_get_triggerdef(t.oid) ILIKE '%BEFORE INSERT OR UPDATE OF booking_kind%'
  ) THEN
    RAISE EXCEPTION 'Professional booking-creation fail-closed trigger must remain enabled for inserts and booking-kind changes';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'bookings'
      AND t.tgname = 'trg_guard_professional_booking_completion_disabled'
      AND t.tgenabled IN ('O', 'A')
      AND NOT t.tgisinternal
  ) THEN
    RAISE EXCEPTION 'Professional completion fail-closed trigger must remain enabled';
  END IF;

  -- The shared payment trigger is Activity-ledger aware but not yet safe for
  -- Professional settlement. Keep it intact while Professional checkout is gated.
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'payments'
      AND t.tgname = 'trg_auto_generate_booking_financial_ledgers'
      AND t.tgenabled IN ('O', 'A')
      AND NOT t.tgisinternal
  ) THEN
    RAISE EXCEPTION 'Existing shared payment ledger trigger is missing or disabled; Activity payment regression risk';
  END IF;


  IF position('actor_type' IN pg_get_functiondef(
       'public.request_professional_booking_completion(uuid,text,text[])'::regprocedure)) = 0
     OR position('''user''' IN pg_get_functiondef(
       'public.request_professional_booking_completion(uuid,text,text[])'::regprocedure)) = 0
     OR position('''user''' IN pg_get_functiondef(
       'public.confirm_professional_booking_completion(uuid)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Professional completion history must use an actor type accepted by the existing booking history constraint';
  END IF;

  IF position('professional_provider' IN (
       SELECT pg_get_constraintdef(oid)
       FROM pg_constraint
       WHERE conrelid = 'public.booking_status_history'::regclass
         AND conname = 'booking_status_history_actor_type_check'
     )) > 0 THEN
    RAISE EXCEPTION 'Unexpected actor type in booking history constraint';
  END IF;


  IF current_setting('app.test_assert_cron_schedule', true) = 'on'
     AND EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pg_cron')
     AND coalesce(current_setting('cron.database_name', true), '') = current_database()
     AND to_regclass('cron.job') IS NOT NULL THEN
    -- Assert scheduling only when this database is the configured pg_cron
    -- target. Local Supabase may install the extension while its scheduler
    -- targets a different database; the backend-only router remains testable.
    IF NOT EXISTS (
      SELECT 1 FROM cron.job
      WHERE jobname = 'professional-completion-overdue-router'
        AND schedule = '*/5 * * * *'
        AND active IS TRUE
    ) THEN
      RAISE EXCEPTION 'The 24-hour Professional completion Admin routing cron job is missing or inactive';
    END IF;
  ELSE
    -- When pg_cron is absent or targets another database, the router must
    -- remain service-role-only and be scheduled by the deployment environment.
    IF to_regprocedure('public.route_overdue_professional_completions_to_admin()') IS NULL
       OR has_function_privilege('authenticated',
            'public.route_overdue_professional_completions_to_admin()', 'EXECUTE') THEN
      RAISE EXCEPTION 'Overdue Professional completion router must remain backend-only when pg_cron is unavailable for this database';
    END IF;
  END IF;


  IF to_regclass('public.professional_project_deliverables') IS NULL
     OR to_regclass('public.professional_project_deliverable_events') IS NULL THEN
    RAISE EXCEPTION 'Professional project deliverable and revision tables are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'professional_project_deliverables'
      AND c.relrowsecurity IS TRUE
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'professional_project_deliverable_events'
      AND c.relrowsecurity IS TRUE
  ) OR has_table_privilege('anon', 'public.professional_project_deliverables', 'SELECT')
     OR has_table_privilege('authenticated', 'public.professional_project_deliverables', 'SELECT')
     OR has_table_privilege('anon', 'public.professional_project_deliverable_events', 'SELECT')
     OR has_table_privilege('authenticated', 'public.professional_project_deliverable_events', 'SELECT') THEN
    RAISE EXCEPTION 'Professional project delivery records must have RLS and no direct client reads';
  END IF;

  IF to_regprocedure('public.submit_professional_project_deliverable(uuid,text,text[])') IS NULL
     OR to_regprocedure('public.customer_decide_professional_project_deliverable(uuid,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Professional project deliverable/revision RPCs are missing';
  END IF;

  IF NOT has_function_privilege('authenticated',
       'public.submit_professional_project_deliverable(uuid,text,text[])', 'EXECUTE')
     OR NOT has_function_privilege('authenticated',
       'public.customer_decide_professional_project_deliverable(uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('anon',
       'public.submit_professional_project_deliverable(uuid,text,text[])', 'EXECUTE')
     OR has_function_privilege('anon',
       'public.customer_decide_professional_project_deliverable(uuid,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Professional project deliverable RPC grants are incorrect';
  END IF;

  IF position('IS DISTINCT FROM v_actor' IN pg_get_functiondef(
       'public.submit_professional_project_deliverable(uuid,text,text[])'::regprocedure)) = 0
     OR position('p_decision IS NULL' IN pg_get_functiondef(
       'public.customer_decide_professional_project_deliverable(uuid,text,text)'::regprocedure)) = 0
     OR position('customer_accepted_pending_finance' IN pg_get_functiondef(
       'public.customer_decide_professional_project_deliverable(uuid,text,text)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Project delivery must enforce provider ownership, non-null customer decision, and Finance hold after acceptance';
  END IF;


  IF position('pricing_unit = ''per_project''' IN pg_get_functiondef(
       'public.request_professional_booking_completion(uuid,text,text[])'::regprocedure)) = 0
     OR position('INSERT INTO public.professional_completion_requests' IN pg_get_functiondef(
       'public.customer_decide_professional_project_deliverable(uuid,text,text)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Project delivery must use its own revision flow and accepted deliverables must enter Finance review';
  END IF;


  IF to_regprocedure('public.get_my_professional_provider_finance_summary()') IS NULL
     OR NOT has_function_privilege('authenticated',
          'public.get_my_professional_provider_finance_summary()', 'EXECUTE')
     OR has_function_privilege('anon',
          'public.get_my_professional_provider_finance_summary()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Provider finance summary RPC is missing or exposed to the wrong roles';
  END IF;

  IF position('auth.uid()' IN pg_get_functiondef(
       'public.get_my_professional_provider_finance_summary()'::regprocedure)) = 0
     OR position('provider_user_id = v_actor' IN pg_get_functiondef(
       'public.get_my_professional_provider_finance_summary()'::regprocedure)) = 0
     OR position('bank_account_number' IN pg_get_functiondef(
       'public.get_my_professional_provider_finance_summary()'::regprocedure)) > 0 THEN
    RAISE EXCEPTION 'Provider finance summary must be scoped to auth.uid() and must not expose bank account details';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = 'public.get_my_professional_provider_finance_summary()'::regprocedure
      AND p.prosecdef IS TRUE
      AND coalesce(array_to_string(p.proconfig, ','),'') LIKE '%search_path=%'
  ) THEN
    RAISE EXCEPTION 'Provider finance summary must use a hardened SECURITY DEFINER search_path';
  END IF;

  IF to_regprocedure('public.admin_list_professional_provider_payouts()') IS NULL
     OR NOT has_function_privilege('authenticated',
          'public.admin_list_professional_provider_payouts()', 'EXECUTE')
     OR has_function_privilege('anon',
          'public.admin_list_professional_provider_payouts()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Professional Admin payout queue RPC is missing or exposed to the wrong roles';
  END IF;

  IF position('has_admin_permission' IN pg_get_functiondef(
       'public.admin_list_professional_provider_payouts()'::regprocedure)) = 0
     OR position('professional_provider_payout_requests' IN pg_get_functiondef(
       'public.admin_list_professional_provider_payouts()'::regprocedure)) = 0
     OR position('bank_account_number' IN pg_get_functiondef(
       'public.admin_list_professional_provider_payouts()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Professional payout queue must check Finance permission and read its own payout table';
  END IF;


  -- No payment row may be inserted or changed for Professional bookings until
  -- a dedicated type-aware settlement, escrow, refund, and dispute lifecycle exists.
  IF to_regprocedure('public.guard_professional_payment_lifecycle_disabled()') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM pg_trigger
       WHERE tgrelid = 'public.payments'::regclass
         AND tgname = 'trg_guard_professional_payment_lifecycle_disabled'
         AND NOT tgisinternal
         AND tgenabled <> 'D'
     ) THEN
    RAISE EXCEPTION 'Professional payment lifecycle must remain fail-closed';
  END IF;

  IF position('professional_service' IN pg_get_functiondef(
       'public.guard_professional_payment_lifecycle_disabled()'::regprocedure)) = 0
     OR position('belum diaktifkan' IN pg_get_functiondef(
       'public.guard_professional_payment_lifecycle_disabled()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Professional payment guard must explicitly reject Professional payment writes';
  END IF;

  -- Existing Activity accounting remains structurally separate and untouched.
  IF to_regclass('public.talent_earnings') IS NULL THEN
    RAISE EXCEPTION 'Existing Activity earnings ledger is missing';
  END IF;

  -- Production Performance Advisor identified these uncovered Professional
  -- workflow foreign keys. Keep their supporting indexes in the migration chain.
  IF to_regclass('public.idx_professional_completion_requests_admin_reviewed_by') IS NULL
     OR to_regclass('public.idx_professional_completion_requests_customer_user_id') IS NULL
     OR to_regclass('public.idx_professional_completion_requests_provider_user_id') IS NULL
     OR to_regclass('public.idx_professional_project_deliverable_events_actor_user_id') IS NULL
     OR to_regclass('public.idx_professional_project_deliverable_events_deliverable_id') IS NULL
     OR to_regclass('public.idx_professional_provider_payout_requests_processed_by_admin_id') IS NULL THEN
    RAISE EXCEPTION 'Professional workflow foreign-key supporting indexes are missing';
  END IF;

  -- Quote acceptance is deliberately not a booking or payment operation yet.
  -- Protect the customer identity mapping and the explicit lifecycle boundary.
  IF to_regprocedure('public.accept_professional_quote_offer(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Professional quote acceptance RPC is missing';
  END IF;

  -- Load the actual deployed function definition before normalizing it.
  -- A NULL/uninitialized value would make POSITION checks evaluate to NULL
  -- and silently skip every acceptance security assertion.
  v_quote_accept_definition := pg_get_functiondef(
    'public.accept_professional_quote_offer(uuid)'::regprocedure
  );

  IF v_quote_accept_definition IS NULL THEN
    RAISE EXCEPTION 'Professional quote acceptance function definition could not be loaded';
  END IF;

  -- Normalize whitespace and case because pg_get_functiondef formatting can
  -- differ between local Supabase/PostgreSQL and Production.
  v_quote_accept_definition := lower(regexp_replace(
    v_quote_accept_definition,
    '[[:space:]]+',
    '',
    'g'
  ));

  IF position('auth.uid()' IN v_quote_accept_definition) = 0
     OR position('v_quote.customer_id<>auth.uid()' IN v_quote_accept_definition) = 0
     OR position('v_quote.status<>''offered''' IN v_quote_accept_definition) = 0
     OR position('offer_expires_at' IN v_quote_accept_definition) = 0
     OR position('pricing_unit=''per_project''' IN v_quote_accept_definition) = 0
     OR position('s.is_activeistrue' IN v_quote_accept_definition) = 0
     OR position('booking_lifecycle_pending' IN v_quote_accept_definition) = 0 THEN
    RAISE EXCEPTION 'Professional quote acceptance must enforce customer ownership, offer expiry, approved active project service, and report booking as pending';
  END IF;

  IF position('insertintopublic.bookings' IN v_quote_accept_definition) > 0
     OR position('insertintopublic.payments' IN v_quote_accept_definition) > 0 THEN
    RAISE EXCEPTION 'Quote acceptance must not create an unintegrated booking or payment';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.customer_profiles'::regclass
      AND conname = 'customer_profiles_id_fkey'
      AND pg_get_constraintdef(oid) = 'FOREIGN KEY (id) REFERENCES users(id) ON DELETE CASCADE'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_customer_id_fkey'
      AND pg_get_constraintdef(oid) = 'FOREIGN KEY (customer_id) REFERENCES customer_profiles(id)'
  ) THEN
    RAISE EXCEPTION 'Professional booking integration must resolve auth user through customer_profiles before writing bookings.customer_id';
  END IF;

  -- Completion must be explicitly confirmed by the owning Customer. The
  -- 24-hour timeout routes to Admin and must never auto-complete/release funds.
  IF position('v_request.customer_user_id <> v_actor' IN pg_get_functiondef(
       'public.confirm_professional_booking_completion(uuid)'::regprocedure)) = 0
     OR position('v_request.status <> ''awaiting_customer''' IN pg_get_functiondef(
       'public.confirm_professional_booking_completion(uuid)'::regprocedure)) = 0
     OR position('now() > v_request.customer_response_deadline' IN pg_get_functiondef(
       'public.confirm_professional_booking_completion(uuid)'::regprocedure)) = 0
     OR position('admin_review_required' IN pg_get_functiondef(
       'public.confirm_professional_booking_completion(uuid)'::regprocedure)) = 0
     OR position('customer_confirmed_pending_finance' IN pg_get_functiondef(
       'public.confirm_professional_booking_completion(uuid)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Professional completion confirmation must enforce Customer ownership, the 24-hour deadline, and Finance-pending status';
  END IF;

  IF position('customer_response_deadline <= now()' IN pg_get_functiondef(
       'public.route_overdue_professional_completions_to_admin()'::regprocedure)) = 0
     OR position('status = ''admin_review_required''' IN pg_get_functiondef(
       'public.route_overdue_professional_completions_to_admin()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Overdue Professional completions must be routed to Admin without auto-completion';
  END IF;

  IF position('public.has_admin_permission(''finance'')' IN pg_get_functiondef(
       'public.admin_review_professional_completion(uuid,text,text)'::regprocedure)) = 0
     OR position('admin_approved_pending_finance' IN pg_get_functiondef(
       'public.admin_review_professional_completion(uuid,text,text)'::regprocedure)) = 0
     OR position('admin_rejected' IN pg_get_functiondef(
       'public.admin_review_professional_completion(uuid,text,text)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Professional completion review must be Finance-authorized and remain a reviewed state transition';
  END IF;

  -- Project delivery is versioned and must remain tied to the provider,
  -- Customer, in-progress Professional project, and a held payment.
  IF position('professional_provider_user_id_snapshot IS DISTINCT FROM v_actor' IN
       pg_get_functiondef('public.submit_professional_project_deliverable(uuid,text,text[])'::regprocedure)) = 0
     OR position('revision_requested' IN pg_get_functiondef(
       'public.submit_professional_project_deliverable(uuid,text,text[])'::regprocedure)) = 0
     OR position('version = version + 1' IN pg_get_functiondef(
       'public.submit_professional_project_deliverable(uuid,text,text[])'::regprocedure)) = 0
     OR position('settled_held' IN pg_get_functiondef(
       'public.submit_professional_project_deliverable(uuid,text,text[])'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Professional project delivery must enforce provider ownership, held payment, and versioned revisions';
  END IF;

  IF position('v_deliverable.customer_user_id <> v_actor' IN pg_get_functiondef(
       'public.customer_decide_professional_project_deliverable(uuid,text,text)'::regprocedure)) = 0
     OR position('v_deliverable.status <> ''submitted''' IN pg_get_functiondef(
       'public.customer_decide_professional_project_deliverable(uuid,text,text)'::regprocedure)) = 0
     OR position('customer_accepted_pending_finance' IN pg_get_functiondef(
       'public.customer_decide_professional_project_deliverable(uuid,text,text)'::regprocedure)) = 0
     OR position('revision_requested' IN pg_get_functiondef(
       'public.customer_decide_professional_project_deliverable(uuid,text,text)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Professional project decisions must enforce Customer ownership and remain pending Finance or request revision';
  END IF;


  -- Professional listing scope is structured in the database, not hidden in
  -- free-text descriptions. These fields are additive and do not enable checkout.
  IF NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'professional_talent_services'
         AND column_name = 'session_duration_minutes'
     )
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'professional_talent_services'
         AND column_name = 'daily_start_time'
     )
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'professional_talent_services'
         AND column_name = 'daily_end_time'
     )
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'professional_talent_services'
         AND column_name = 'project_deliverables'
     )
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'professional_talent_services'
         AND column_name = 'included_revisions'
     )
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'professional_talent_services'
         AND column_name = 'project_acceptance_criteria'
     ) THEN
    RAISE EXCEPTION 'Professional listing structured scope fields are incomplete';
  END IF;

  IF NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'professional_service_applications'
         AND column_name = 'session_duration_minutes'
     )
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'professional_service_applications'
         AND column_name = 'daily_start_time'
     )
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'professional_service_applications'
         AND column_name = 'daily_end_time'
     )
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'professional_service_applications'
         AND column_name = 'project_deliverables'
     )
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'professional_service_applications'
         AND column_name = 'included_revisions'
     )
     OR NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'professional_service_applications'
         AND column_name = 'project_acceptance_criteria'
     ) THEN
    RAISE EXCEPTION 'Professional application structured scope fields are incomplete';
  END IF;

  IF to_regprocedure('public.sync_professional_listing_scope_from_application()') IS NOT NULL
     AND (
       position('a.applicant_id = new.provider_id' in lower(pg_get_functiondef('public.sync_professional_listing_scope_from_application()'::regprocedure))) = 0
       OR position('a.subcategory_id = new.subcategory_id' in lower(pg_get_functiondef('public.sync_professional_listing_scope_from_application()'::regprocedure))) = 0
       OR position('a.service_description = new.service_description' in lower(pg_get_functiondef('public.sync_professional_listing_scope_from_application()'::regprocedure))) = 0
       OR position('a.experience_years = new.experience_years' in lower(pg_get_functiondef('public.sync_professional_listing_scope_from_application()'::regprocedure))) = 0
       OR position('a.service_city is not distinct from new.service_city' in lower(pg_get_functiondef('public.sync_professional_listing_scope_from_application()'::regprocedure))) = 0
       OR position('a.delivery_modes = new.delivery_modes' in lower(pg_get_functiondef('public.sync_professional_listing_scope_from_application()'::regprocedure))) = 0
       OR position('a.rate_amount = new.rate_amount' in lower(pg_get_functiondef('public.sync_professional_listing_scope_from_application()'::regprocedure))) = 0
       OR position('a.pricing_unit = new.pricing_unit' in lower(pg_get_functiondef('public.sync_professional_listing_scope_from_application()'::regprocedure))) = 0
       OR position('a.status in' in lower(pg_get_functiondef('public.sync_professional_listing_scope_from_application()'::regprocedure))) = 0
       OR position('v_match_count > 1' in lower(pg_get_functiondef('public.sync_professional_listing_scope_from_application()'::regprocedure))) = 0
       OR position('into strict v_application' in lower(pg_get_functiondef('public.sync_professional_listing_scope_from_application()'::regprocedure))) = 0
       OR position('row_security' in lower(pg_get_functiondef('public.sync_professional_listing_scope_from_application()'::regprocedure))) > 0
     ) THEN
    RAISE EXCEPTION 'Professional listing scope sync must match all reviewed application fields and avoid explicit row-security bypass';
  END IF;

  IF to_regprocedure('public.admin_review_professional_service_application(uuid,text,text,text)') IS NOT NULL
     AND (
       position('insert into public.professional_talent_services' in lower(pg_get_functiondef('public.admin_review_professional_service_application(uuid,text,text,text)'::regprocedure))) = 0
       OR position('update public.professional_service_applications' in lower(pg_get_functiondef('public.admin_review_professional_service_application(uuid,text,text,text)'::regprocedure))) = 0
       OR position('insert into public.professional_talent_services' in lower(pg_get_functiondef('public.admin_review_professional_service_application(uuid,text,text,text)'::regprocedure)))
          > position('update public.professional_service_applications' in lower(pg_get_functiondef('public.admin_review_professional_service_application(uuid,text,text,text)'::regprocedure)))
     ) THEN
    RAISE EXCEPTION 'Admin approval must publish while the selected application is still reviewable so the scope-sync trigger can match it';
  END IF;

  IF to_regprocedure('public.sync_professional_listing_scope_from_application()') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM pg_trigger
       WHERE tgrelid = 'public.professional_talent_services'::regclass
         AND tgname = 'trg_sync_professional_listing_scope_from_application'
         AND tgenabled <> 'D'
     ) THEN
    RAISE EXCEPTION 'Admin publication must sync reviewed structured scope to Professional listings';
  END IF;

  IF NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = 'public.professional_talent_services'::regclass
         AND conname = 'professional_talent_services_session_duration_check'
     )
     OR NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = 'public.professional_talent_services'::regclass
         AND conname = 'professional_talent_services_daily_hours_check'
     )
     OR NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = 'public.professional_talent_services'::regclass
         AND conname = 'professional_talent_services_included_revisions_check'
     )
     OR NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = 'public.professional_talent_services'::regclass
         AND conname = 'professional_talent_services_project_deliverables_count_check'
     ) THEN
    RAISE EXCEPTION 'Professional listing structured scope validation constraints are incomplete';
  END IF;

  IF NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = 'public.professional_service_applications'::regclass
         AND conname = 'professional_service_applications_pricing_scope_check'
     ) THEN
    RAISE EXCEPTION 'Professional application pricing-unit scope constraint is missing';
  END IF;

  -- Structured fields are prerequisites only. Never weaken the current
  -- booking/payment guards as a side effect of adding listing metadata.
  IF NOT EXISTS (
       SELECT 1 FROM pg_trigger
       WHERE tgrelid = 'public.bookings'::regclass
         AND tgname = 'trg_guard_professional_booking_creation_disabled'
         AND tgenabled <> 'D'
     )
     OR NOT EXISTS (
       SELECT 1 FROM pg_trigger
       WHERE tgrelid = 'public.payments'::regclass
         AND tgname = 'trg_guard_professional_payment_lifecycle_disabled'
         AND tgenabled <> 'D'
     ) THEN
    RAISE EXCEPTION 'Professional booking and payment guards must remain enabled after scope-field migration';
  END IF;

END;
$test$;


-- Accepted project quotes must produce an immutable order snapshot, while
-- payment remains explicitly disabled until its separate lifecycle is built.
DO $test$
DECLARE v_accept_definition text;
BEGIN
  IF to_regclass('public.professional_project_orders') IS NULL THEN
    RAISE EXCEPTION 'Accepted Professional quotes must persist a project-order snapshot';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'professional_project_orders'
      AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Professional project orders must have RLS enabled';
  END IF;

  IF has_table_privilege('anon', 'public.professional_project_orders', 'SELECT')
     OR has_table_privilege('authenticated', 'public.professional_project_orders', 'SELECT')
     OR has_table_privilege('authenticated', 'public.professional_project_orders', 'INSERT')
  THEN
    RAISE EXCEPTION 'Professional project order snapshots must not be directly accessible to client roles';
  END IF;

  v_accept_definition := lower(pg_get_functiondef('public.accept_professional_quote_offer(uuid)'::regprocedure));
  IF position('insert into public.professional_project_orders' in v_accept_definition) = 0
     OR position('payment_not_enabled' in v_accept_definition) = 0
     OR position('project_order_id' in v_accept_definition) = 0
  THEN
    RAISE EXCEPTION 'Quote acceptance must persist an order snapshot and remain fail-closed for payment';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.bookings'::regclass
      AND tgname = 'trg_guard_professional_booking_creation_disabled'
      AND tgenabled <> 'D'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.payments'::regclass
      AND tgname = 'trg_guard_professional_payment_lifecycle_disabled'
      AND tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Professional booking/payment guards must remain enabled';
  END IF;
END;
$test$;


-- Dedicated QRIS checkout for Professional project orders must stay isolated
-- from the shared Activity bookings/payments and ledger triggers.
DO $test$
DECLARE
  v_review_definition text;
  v_submit_definition text;
  v_create_definition text;
BEGIN
  IF to_regclass('public.professional_project_order_payments') IS NULL
     OR to_regclass('public.professional_project_order_finance_events') IS NULL
     OR to_regclass('public.professional_provider_earnings') IS NULL THEN
    RAISE EXCEPTION 'Professional project payment/event tables or shared provider earnings ledger are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid = 'public.professional_project_order_payments'::regclass AND relrowsecurity
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid = 'public.professional_project_order_finance_events'::regclass AND relrowsecurity
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid = 'public.professional_provider_earnings'::regclass AND relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Professional project finance tables must have RLS enabled';
  END IF;

  IF has_table_privilege('anon','public.professional_project_order_payments','SELECT')
     OR has_table_privilege('authenticated','public.professional_project_order_payments','SELECT')
     OR has_table_privilege('anon','public.professional_project_order_finance_events','SELECT')
     OR has_table_privilege('authenticated','public.professional_project_order_finance_events','SELECT') THEN
    RAISE EXCEPTION 'Professional project finance records must not be directly readable by client roles';
  END IF;

  IF to_regprocedure('public.create_professional_project_order_payment(uuid)') IS NULL
     OR to_regprocedure('public.submit_professional_project_order_payment_proof(uuid,text,text,text)') IS NULL
     OR to_regprocedure('public.admin_review_professional_project_order_payment(uuid,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Professional project QRIS checkout/review RPCs are missing';
  END IF;

  IF NOT has_function_privilege('authenticated','public.create_professional_project_order_payment(uuid)','EXECUTE')
     OR has_function_privilege('anon','public.create_professional_project_order_payment(uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.submit_professional_project_order_payment_proof(uuid,text,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.submit_professional_project_order_payment_proof(uuid,text,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.admin_review_professional_project_order_payment(uuid,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.admin_review_professional_project_order_payment(uuid,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Professional project QRIS RPC grants are incorrect';
  END IF;

  v_create_definition := lower(pg_get_functiondef(
    'public.create_professional_project_order_payment(uuid)'::regprocedure
  ));
  v_submit_definition := lower(pg_get_functiondef(
    'public.submit_professional_project_order_payment_proof(uuid,text,text,text)'::regprocedure
  ));
  v_review_definition := lower(pg_get_functiondef(
    'public.admin_review_professional_project_order_payment(uuid,text,text)'::regprocedure
  ));

  IF position('v_order.customer_id <> auth.uid()' IN v_create_definition) = 0
     OR position('qris_payment_settings' IN v_create_definition) = 0
     OR position('for update' IN v_create_definition) = 0 THEN
    RAISE EXCEPTION 'Professional QRIS intent must enforce customer ownership, active QRIS configuration, and row locking';
  END IF;

  IF position('v_payment.customer_user_id <> auth.uid()' IN v_submit_definition) = 0
     OR position('storage.objects' IN v_submit_definition) = 0
     OR position('professional-project-payment-proofs' IN v_submit_definition) = 0
     OR position('pending_review' IN v_submit_definition) = 0 THEN
    RAISE EXCEPTION 'Professional QRIS proof submission must enforce ownership, scoped evidence path, and review status';
  END IF;

  IF position('insert into public.professional_provider_earnings' IN v_review_definition) = 0
     OR position('project_order_id' IN v_review_definition) = 0
     OR position('has_admin_permission(''finance'')' IN v_review_definition) = 0
     OR position('v_order.agreed_amount <> v_payment.amount' IN v_review_definition) = 0
     OR position('round(v_payment.amount::numeric * 0.20)' IN v_review_definition) = 0
     OR position('held_in_escrow' IN v_review_definition) = 0
     OR position('insert into public.payments' IN v_review_definition) > 0
     OR position('insert into public.talent_earnings' IN v_review_definition) > 0
     OR position('insert into public.commission_records' IN v_review_definition) > 0 THEN
    RAISE EXCEPTION 'Professional QRIS approval must require Finance, validate snapshots, create isolated 80/20 held earnings, and avoid Activity ledgers';
  END IF;

  IF position('insert into public.bookings' IN v_create_definition) > 0
     OR position('insert into public.payments' IN v_create_definition) > 0
     OR position('insert into public.bookings' IN v_submit_definition) > 0
     OR position('insert into public.payments' IN v_submit_definition) > 0 THEN
    RAISE EXCEPTION 'Professional project QRIS checkout must not write shared Activity booking/payment tables';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.bookings'::regclass
      AND tgname = 'trg_guard_professional_booking_creation_disabled'
      AND tgenabled <> 'D'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.payments'::regclass
      AND tgname = 'trg_guard_professional_payment_lifecycle_disabled'
      AND tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Shared Professional booking/payment guards must remain enabled until full escrow/refund/dispute integration';
  END IF;
END;
$test$;


-- Project-origin earnings must feed the same payout ledger, while preserving
-- the original booking-origin source contract.
DO $project_ledger$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='professional_provider_earnings'
      AND column_name='project_order_id'
  ) THEN
    RAISE EXCEPTION 'Shared Professional earnings ledger lacks project_order_id source';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.professional_provider_earnings'::regclass
      AND conname='professional_provider_earnings_exactly_one_source_check'
  ) THEN
    RAISE EXCEPTION 'Shared Professional earnings ledger must enforce exactly one source';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.professional_provider_earnings'::regclass
      AND tgname='trg_guard_professional_provider_earning_source'
      AND tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Shared Professional earnings source guard must remain enabled';
  END IF;
END;
$project_ledger$;


-- Project-order delivery, 24-hour routing, and Finance-only escrow release.
DO $project_delivery$
DECLARE
  v_submit text;
  v_customer text;
  v_router text;
  v_finance text;
BEGIN
  IF to_regclass('public.professional_project_order_deliverables') IS NULL
     OR to_regclass('public.professional_project_order_deliverable_events') IS NULL THEN
    RAISE EXCEPTION 'Professional project order deliverable tables are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id='professional-project-deliverables' AND public IS FALSE
  ) THEN
    RAISE EXCEPTION 'Professional project deliverables bucket must be private';
  END IF;
  IF NOT has_function_privilege('authenticated','public.submit_professional_project_order_deliverable(uuid,text,text[])','EXECUTE')
     OR has_function_privilege('anon','public.submit_professional_project_order_deliverable(uuid,text,text[])','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.customer_decide_professional_project_order_deliverable(uuid,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.customer_decide_professional_project_order_deliverable(uuid,text,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.route_overdue_professional_project_order_reviews()','EXECUTE')
     OR has_function_privilege('anon','public.route_overdue_professional_project_order_reviews()','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.admin_review_professional_project_order_completion(uuid,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.admin_review_professional_project_order_completion(uuid,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Project deliverable and escrow RPC grants are incorrect';
  END IF;

  v_submit:=lower(pg_get_functiondef('public.submit_professional_project_order_deliverable(uuid,text,text[])'::regprocedure));
  v_customer:=lower(pg_get_functiondef('public.customer_decide_professional_project_order_deliverable(uuid,text,text)'::regprocedure));
  v_router:=lower(pg_get_functiondef('public.route_overdue_professional_project_order_reviews()'::regprocedure));
  v_finance:=lower(pg_get_functiondef('public.admin_review_professional_project_order_completion(uuid,text,text)'::regprocedure));

  IF position('v_order.provider_id<>auth.uid()' IN v_submit)=0
     OR position('settled_held' IN v_submit)=0
     OR position('customer_review' IN v_submit)=0
     OR position('interval ''24 hours''' IN v_submit)=0 THEN
    RAISE EXCEPTION 'Provider deliverable submission must enforce ownership, held payment, and 24-hour Customer review';
  END IF;
  IF position('v_order.customer_id<>auth.uid()' IN v_customer)=0
     OR position('customer_response_deadline<now()' IN v_customer)=0
     OR position('completion_review' IN v_customer)=0
     OR position('available_for_payout' IN v_customer)>0 THEN
    RAISE EXCEPTION 'Customer acceptance must enforce ownership/deadline and must not release funds';
  END IF;
  IF position('admin_review_required' IN v_router)=0
     OR position('customer_timeout_routed' IN v_router)=0 THEN
    RAISE EXCEPTION 'Overdue project reviews must be routed to Admin/Support';
  END IF;
  IF position('has_admin_permission(''finance'')' IN v_finance)=0
     OR position('available_for_payout' IN v_finance)=0
     OR position('released_to_provider' IN v_finance)=0
     OR position('disputed_hold' IN v_finance)=0 THEN
    RAISE EXCEPTION 'Finance escrow decision must control release/hold transitions';
  END IF;
  -- Scheduler registration is deployment-specific: the local Supabase stack
  -- can expose pg_cron without running its scheduler. The migration registers
  -- the named job when Production has pg_cron enabled; this contract validates
  -- the router function and grants above, not the local cron daemon state.
END;
$project_delivery$;


-- Client-facing project order read model must be ownership-scoped; Finance queues
-- and escrow actions must require Finance permission in their function bodies.
DO $project_read_models$
DECLARE v_my_orders text; v_payment_queue text; v_completion_queue text;
BEGIN
  IF NOT has_function_privilege('authenticated','public.get_my_professional_project_orders()','EXECUTE')
     OR has_function_privilege('anon','public.get_my_professional_project_orders()','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.admin_list_professional_project_order_payments()','EXECUTE')
     OR has_function_privilege('anon','public.admin_list_professional_project_order_payments()','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.admin_list_professional_project_order_completions()','EXECUTE')
     OR has_function_privilege('anon','public.admin_list_professional_project_order_completions()','EXECUTE') THEN
    RAISE EXCEPTION 'Professional project read RPC grants are incorrect';
  END IF;
  v_my_orders:=lower(pg_get_functiondef('public.get_my_professional_project_orders()'::regprocedure));
  v_payment_queue:=lower(pg_get_functiondef('public.admin_list_professional_project_order_payments()'::regprocedure));
  v_completion_queue:=lower(pg_get_functiondef('public.admin_list_professional_project_order_completions()'::regprocedure));
  IF position('auth.uid()' IN v_my_orders)=0
     OR position('o.customer_id=auth.uid()' IN v_my_orders)=0
     OR position('o.provider_id=auth.uid()' IN v_my_orders)=0 THEN
    RAISE EXCEPTION 'Project order read model must return only the caller-owned Customer or Provider orders';
  END IF;
  IF position('has_admin_permission(''finance'')' IN v_payment_queue)=0
     OR position('has_admin_permission(''finance'')' IN v_completion_queue)=0 THEN
    RAISE EXCEPTION 'Professional project Finance queues must enforce Finance permission';
  END IF;
END;
$project_read_models$;


-- Disputed project escrows must remain visible to Finance and must never be
-- exposed as releasable completion cases until a dispute-resolution policy exists.
DO $project_dispute_queue$
DECLARE v_queue text;
BEGIN
  v_queue:=lower(pg_get_functiondef('public.admin_list_professional_project_order_completions()'::regprocedure));
  IF position('disputed_hold' IN v_queue)=0 THEN
    RAISE EXCEPTION 'Finance project queue must retain visibility of disputed escrow cases';
  END IF;
  IF position('o.status in (''completion_review'',''admin_review_required'',''disputed_hold'')' IN v_queue)=0 THEN
    RAISE EXCEPTION 'Finance project queue must explicitly include held dispute cases';
  END IF;
END;
$project_dispute_queue$;


-- Privileged project RPCs and Storage helpers must fail closed for suspended users.
DO $project_active_account_guards$
DECLARE v_submit text; v_customer_decide text; v_my_orders text; v_upload text; v_read text;
BEGIN
  v_submit:=lower(pg_get_functiondef('public.submit_professional_project_order_deliverable(uuid,text,text[])'::regprocedure));
  v_customer_decide:=lower(pg_get_functiondef('public.customer_decide_professional_project_order_deliverable(uuid,text,text)'::regprocedure));
  v_my_orders:=lower(pg_get_functiondef('public.get_my_professional_project_orders()'::regprocedure));
  v_upload:=lower(pg_get_functiondef('public.can_upload_professional_project_deliverable(uuid)'::regprocedure));
  v_read:=lower(pg_get_functiondef('public.can_read_professional_project_deliverable(uuid)'::regprocedure));
  IF position('account_status::text=''active''' IN v_submit)=0
     OR position('account_status::text=''active''' IN v_customer_decide)=0
     OR position('account_status::text=''active''' IN v_my_orders)=0
     OR position('account_status::text=''active''' IN v_upload)=0
     OR position('account_status::text=''active''' IN v_read)=0 THEN
    RAISE EXCEPTION 'Professional project RPCs and Storage helpers must require an active account';
  END IF;
END;
$project_active_account_guards$;


-- Finance-controlled dispute resolution: manual refund amount 0-100%, auditable,
-- and partial/full refunds remain held until external transfer and reconciliation.
DO $project_dispute_resolution$
DECLARE v_definition text;
BEGIN
  IF to_regclass('public.professional_project_order_dispute_resolutions') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM pg_class
       WHERE oid='public.professional_project_order_dispute_resolutions'::regclass
         AND relrowsecurity
     )
     OR has_table_privilege('anon','public.professional_project_order_dispute_resolutions','SELECT')
     OR has_table_privilege('authenticated','public.professional_project_order_dispute_resolutions','SELECT') THEN
    RAISE EXCEPTION 'Project dispute resolution records must be private and RLS protected';
  END IF;
  IF NOT has_function_privilege('authenticated',
       'public.admin_record_professional_project_order_dispute_resolution(uuid,bigint,text,text)','EXECUTE')
     OR has_function_privilege('anon',
       'public.admin_record_professional_project_order_dispute_resolution(uuid,bigint,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Only authenticated Finance workflow may invoke dispute resolution';
  END IF;
  v_definition:=lower(pg_get_functiondef(
    'public.admin_record_professional_project_order_dispute_resolution(uuid,bigint,text,text)'::regprocedure
  ));
  IF position('has_admin_permission(''finance'')' IN v_definition)=0
     OR position('p_customer_refund_amount < 0' IN v_definition)=0
     OR position('p_customer_refund_amount > v_payment.amount' IN v_definition)=0
     OR position('disputed_hold' IN v_definition)=0
     OR position('provider_share_reversal' IN v_definition)=0
     OR position('platform_fee_reversal' IN v_definition)=0
     OR position('partial_refund_reconciliation_pending' IN v_definition)=0
     OR position('funds_remain_held' IN v_definition)=0 THEN
    RAISE EXCEPTION 'Finance dispute resolution must validate amounts from zero to one hundred percent, preserve holds for partial refund, and record 20/80 reversal audit';
  END IF;
  IF position('status=''available_for_payout''' IN v_definition)=0 THEN
    RAISE EXCEPTION 'No-refund dispute outcome must have an explicit Finance release path';
  END IF;
END;
$project_dispute_resolution$;


-- Finance refund transfer confirmation: full refund closes only after transfer
-- reference is recorded; partial refund remains held for ledger reconciliation.
DO $project_refund_transfer$
DECLARE v_queue text; v_confirm text;
BEGIN
  IF NOT has_function_privilege('authenticated','public.admin_list_professional_project_order_disputes()','EXECUTE')
     OR has_function_privilege('anon','public.admin_list_professional_project_order_disputes()','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.admin_confirm_professional_project_order_refund_transfer(uuid,text)','EXECUTE')
     OR has_function_privilege('anon','public.admin_confirm_professional_project_order_refund_transfer(uuid,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Project dispute Finance RPC grants are incorrect';
  END IF;
  v_queue:=lower(pg_get_functiondef('public.admin_list_professional_project_order_disputes()'::regprocedure));
  v_confirm:=lower(pg_get_functiondef('public.admin_confirm_professional_project_order_refund_transfer(uuid,text)'::regprocedure));
  IF position('has_admin_permission(''finance'')' IN v_queue)=0
     OR position('has_admin_permission(''finance'')' IN v_confirm)=0
     OR position('refund_transfer_recorded_at' IN v_confirm)=0
     OR position('allocated_payout_amount<>0' IN v_confirm)=0
     OR position('partial_refund_reconciled' IN v_confirm)=0
     OR position('funds_remain_held' IN v_confirm)=0
     OR position('professional_provider_earning_adjustments' IN v_confirm)=0
     OR position('status=''refunded''' IN v_confirm)=0 THEN
    RAISE EXCEPTION 'Refund transfer confirmation must be Finance-only, idempotent, reject allocated balances, and keep partial refunds held';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.professional_project_order_payments'::regclass
      AND conname='professional_project_order_payments_status_check'
      AND pg_get_constraintdef(oid) LIKE '%released_to_provider%'
  ) THEN
    RAISE EXCEPTION 'Project payment status constraint must permit Finance release after a zero-value refund';
  END IF;
END;
$project_refund_transfer$;


-- Partial refund reconciliation must reduce provider payout availability without
-- mutating the immutable original gross earning snapshot.
DO $project_partial_refund_ledger$
DECLARE v_payout text; v_summary text; v_confirm text;
BEGIN
  IF to_regclass('public.professional_provider_earning_adjustments') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM pg_trigger WHERE tgrelid='public.professional_provider_earning_adjustments'::regclass
         AND tgname='trg_guard_professional_provider_earning_adjustment' AND tgenabled<>'D'
     )
     OR NOT EXISTS (
       SELECT 1 FROM pg_class
       WHERE oid='public.professional_provider_earning_adjustments'::regclass AND relrowsecurity
     )
     OR has_table_privilege('anon','public.professional_provider_earning_adjustments','SELECT')
     OR has_table_privilege('authenticated','public.professional_provider_earning_adjustments','SELECT') THEN
    RAISE EXCEPTION 'Provider earning adjustments must be private and RLS protected';
  END IF;
  v_payout:=lower(pg_get_functiondef('public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure));
  v_summary:=lower(pg_get_functiondef('public.get_my_professional_provider_finance_summary()'::regprocedure));
  v_confirm:=lower(pg_get_functiondef('public.admin_confirm_professional_project_order_refund_transfer(uuid,text)'::regprocedure));
  IF position('professional_provider_earning_adjustments' IN v_payout)=0
     OR position('adjusted_amount' IN v_payout)=0
     OR position('professional_provider_earning_adjustments' IN v_summary)=0
     OR position('partial_refund_reconciled' IN v_confirm)=0
     OR position('status=''available_for_payout''' IN v_confirm)=0
     OR position('status=''partially_refunded''' IN v_confirm)=0
     OR position('professional_provider_earning_adjustments' IN lower(pg_get_functiondef('public.admin_process_professional_provider_payout(uuid,text,text,text)'::regprocedure)))=0 THEN
    RAISE EXCEPTION 'Partial refund must be applied to provider available balance and payout allocation only after transfer confirmation';
  END IF;
END;
$project_partial_refund_ledger$;


-- Phase A unified Professional booking snapshot contract. This is additive only:
-- legacy activity_category_id remains NOT NULL and Professional creation stays blocked.
DO $professional_booking_snapshot_contract$
DECLARE
  v_column_count integer;
  v_constraint_validated boolean;
  v_index_definition text;
  v_trigger_enabled boolean;
  v_function_definition text;
  v_snapshot_check text;
  v_snapshot_id_types integer;
BEGIN
  SELECT count(*) INTO v_column_count
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name='bookings'
    AND column_name IN (
      'professional_category_id_snapshot',
      'professional_subcategory_id_snapshot',
      'professional_category_title_snapshot',
      'professional_subcategory_title_snapshot',
      'professional_service_description_snapshot',
      'professional_currency_snapshot',
      'professional_duration_minutes_snapshot',
      'professional_timezone_snapshot',
      'professional_start_at_snapshot',
      'professional_end_at_snapshot',
      'professional_start_date_snapshot',
      'professional_end_date_snapshot',
      'professional_due_at_snapshot',
      'professional_scope_snapshot',
      'professional_fee_policy_version_snapshot',
      'professional_cancellation_policy_version_snapshot',
      'professional_completion_policy_version_snapshot',
      'professional_customer_idempotency_key'
    );
  IF v_column_count <> 18 THEN
    RAISE EXCEPTION 'Professional booking immutable snapshot columns are incomplete';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='bookings'
      AND column_name='activity_category_id' AND is_nullable='NO'
  ) THEN
    RAISE EXCEPTION 'Phase A must not relax the legacy Activity category requirement';
  END IF;

  SELECT count(*) INTO v_snapshot_id_types
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name='bookings'
    AND ((column_name='professional_category_id_snapshot' AND data_type='text')
      OR (column_name='professional_subcategory_id_snapshot' AND data_type='text'));
  IF v_snapshot_id_types <> 2 THEN
    RAISE EXCEPTION 'Professional taxonomy snapshot IDs must match the text primary keys';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.bookings'::regclass
      AND conname='bookings_professional_category_snapshot_fk'
      AND contype='f'
      AND confrelid='public.professional_service_categories'::regclass
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.bookings'::regclass
      AND conname='bookings_professional_subcategory_snapshot_fk'
      AND contype='f'
      AND confrelid='public.professional_service_subcategories'::regclass
  ) THEN
    RAISE EXCEPTION 'Professional booking taxonomy snapshot foreign keys are missing or target the wrong tables';
  END IF;

  SELECT convalidated INTO v_constraint_validated
  FROM pg_constraint
  WHERE conrelid='public.bookings'::regclass
    AND conname='bookings_professional_pricing_schedule_snapshot_check';
  IF v_constraint_validated IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Professional snapshot validation must remain staged as NOT VALID';
  END IF;

  SELECT pg_get_constraintdef(oid) INTO v_snapshot_check
  FROM pg_constraint
  WHERE conrelid='public.bookings'::regclass
    AND conname='bookings_professional_pricing_schedule_snapshot_check';
  IF v_snapshot_check IS NULL
     OR position('COALESCE' IN upper(v_snapshot_check))=0
     OR position('per_hour' IN v_snapshot_check)=0
     OR position('per_session' IN v_snapshot_check)=0
     OR position('per_day' IN v_snapshot_check)=0
     OR position('per_project' IN v_snapshot_check)=0 THEN
    RAISE EXCEPTION 'Professional pricing/schedule snapshot check must reject nulls and cover all four pricing units';
  END IF;

  SELECT indexdef INTO v_index_definition
  FROM pg_indexes
  WHERE schemaname='public' AND tablename='bookings'
    AND indexname='uq_bookings_professional_customer_idempotency';
  IF v_index_definition IS NULL
     OR position('UNIQUE' IN upper(v_index_definition))=0
     OR position('professional_customer_idempotency_key' IN v_index_definition)=0 THEN
    RAISE EXCEPTION 'Professional customer idempotency index is missing';
  END IF;

  SELECT (tgenabled <> 'D') INTO v_trigger_enabled
  FROM pg_trigger
  WHERE tgrelid='public.bookings'::regclass
    AND tgname='trg_guard_professional_booking_snapshots_immutable';
  IF v_trigger_enabled IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Professional immutable snapshot trigger must be enabled';
  END IF;

  v_function_definition:=lower(pg_get_functiondef(
    'public.guard_professional_booking_snapshots_immutable()'::regprocedure
  ));
  IF position('is distinct from' IN v_function_definition)=0
     OR position('old.booking_kind = ''professional_service''' IN v_function_definition)=0
     OR position('55000' IN v_function_definition)=0 THEN
    RAISE EXCEPTION 'Professional snapshot immutability guard is incomplete';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.bookings'::regclass
      AND tgname='trg_guard_professional_booking_creation_disabled'
      AND tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Professional booking creation must remain fail-closed in Phase A';
  END IF;
END;
$professional_booking_snapshot_contract$;
