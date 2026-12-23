-- Add an isolated, provider-owned earnings ledger for Professional Services.
-- This is intentionally additive: it does not create bookings, accept payments,
-- release escrow, authorize payout, or change the existing Activity ledger.
BEGIN;

CREATE TABLE IF NOT EXISTS public.professional_provider_earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  provider_user_id uuid NOT NULL REFERENCES public.professional_provider_profiles(user_id) ON DELETE RESTRICT,
  gross_earning bigint NOT NULL CHECK (gross_earning >= 0),
  platform_fee_amount bigint NOT NULL CHECK (platform_fee_amount >= 0),
  net_earning bigint NOT NULL CHECK (net_earning >= 0),
  allocated_payout_amount bigint NOT NULL DEFAULT 0 CHECK (allocated_payout_amount >= 0),
  paid_out_amount bigint NOT NULL DEFAULT 0 CHECK (paid_out_amount >= 0),
  status text NOT NULL DEFAULT 'held_in_escrow'
    CHECK (status IN (
      'held_in_escrow',
      'available_for_payout',
      'partially_paid_out',
      'paid_out',
      'disputed',
      'refunded',
      'cancelled'
    )),
  available_at timestamptz,
  status_before_dispute text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_provider_earnings_booking_id_key UNIQUE (booking_id),
  CONSTRAINT professional_provider_earnings_financial_split_check
    CHECK (gross_earning = platform_fee_amount + net_earning),
  CONSTRAINT professional_provider_earnings_payout_bound_check
    CHECK (allocated_payout_amount + paid_out_amount <= net_earning),
  CONSTRAINT professional_provider_earnings_available_status_check
    CHECK (status <> 'available_for_payout' OR available_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_professional_provider_earnings_provider_status
  ON public.professional_provider_earnings(provider_user_id, status, available_at, created_at);

ALTER TABLE public.professional_provider_earnings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_provider_earnings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.professional_provider_earnings TO service_role;


CREATE OR REPLACE FUNCTION public.guard_professional_provider_earning_source()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_booking record;
BEGIN
  IF TG_OP = 'UPDATE'
     AND (NEW.booking_id IS DISTINCT FROM OLD.booking_id
       OR NEW.provider_user_id IS DISTINCT FROM OLD.provider_user_id) THEN
    RAISE EXCEPTION 'Identitas booking dan penyedia pada ledger Profesional tidak dapat diubah.'
      USING ERRCODE = '55000';
  END IF;

  SELECT booking_kind, professional_provider_user_id_snapshot,
         gross_amount, platform_fee_amount, talent_gross_share
    INTO v_booking
  FROM public.bookings
  WHERE id = NEW.booking_id
  FOR KEY SHARE;

  IF NOT FOUND
     OR v_booking.booking_kind <> 'professional_service'
     OR v_booking.professional_provider_user_id_snapshot IS DISTINCT FROM NEW.provider_user_id THEN
    RAISE EXCEPTION 'Ledger hanya boleh terhubung ke booking Profesional dan penyedia yang tercatat pada snapshot booking.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.gross_earning <> v_booking.gross_amount
     OR NEW.platform_fee_amount <> v_booking.platform_fee_amount
     OR NEW.net_earning <> v_booking.talent_gross_share
     OR NEW.platform_fee_amount <> round(NEW.gross_earning * 0.20)::bigint
     OR NEW.net_earning <> NEW.gross_earning - round(NEW.gross_earning * 0.20)::bigint THEN
    RAISE EXCEPTION 'Ledger Profesional harus sama dengan snapshot booking dan pembagian 20%% YUKU / 80%% penyedia.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_professional_provider_earning_source()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_professional_provider_earning_source
  ON public.professional_provider_earnings;

CREATE TRIGGER trg_guard_professional_provider_earning_source
BEFORE INSERT OR UPDATE OF booking_id, provider_user_id, gross_earning,
  platform_fee_amount, net_earning
ON public.professional_provider_earnings
FOR EACH ROW
EXECUTE FUNCTION public.guard_professional_provider_earning_source();

COMMENT ON TABLE public.professional_provider_earnings IS
  'Isolated Professional Services provider earnings ledger. No booking/payment/escrow/payout workflow is activated by this table.';
COMMENT ON COLUMN public.professional_provider_earnings.provider_user_id IS
  'Immutable beneficiary identity from the approved Professional provider profile; not a Talent Activity profile id.';


-- Separate payout requests and allocations for Professional providers.
-- They do not reuse payout_requests.talent_id or Activity earnings allocations.
CREATE TABLE IF NOT EXISTS public.professional_provider_payout_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_number varchar(20) NOT NULL UNIQUE,
  provider_user_id uuid NOT NULL REFERENCES public.professional_provider_profiles(user_id) ON DELETE RESTRICT,
  amount bigint NOT NULL CHECK (amount >= 100000),
  bank_name varchar(100) NOT NULL,
  bank_account_number varchar(40) NOT NULL,
  bank_account_holder_name varchar(150) NOT NULL,
  idempotency_key uuid NOT NULL UNIQUE,
  payout_status text NOT NULL DEFAULT 'requested'
    CHECK (payout_status IN ('requested','processing','rejected','paid')),
  rejection_reason text,
  processed_by_admin_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  payout_provider_ref varchar(150) UNIQUE,
  processed_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_provider_payout_paid_reference_check
    CHECK (payout_status <> 'paid' OR (payout_provider_ref IS NOT NULL AND paid_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS public.professional_provider_payout_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_request_id uuid NOT NULL REFERENCES public.professional_provider_payout_requests(id) ON DELETE RESTRICT,
  earning_id uuid NOT NULL REFERENCES public.professional_provider_earnings(id) ON DELETE RESTRICT,
  allocated_amount bigint NOT NULL CHECK (allocated_amount > 0),
  status text NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved','paid','released')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_provider_payout_allocation_unique UNIQUE (payout_request_id, earning_id)
);

CREATE INDEX IF NOT EXISTS idx_professional_provider_payout_queue
  ON public.professional_provider_payout_requests(payout_status, created_at);
CREATE INDEX IF NOT EXISTS idx_professional_provider_payout_owner
  ON public.professional_provider_payout_requests(provider_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_professional_provider_payout_alloc_earning
  ON public.professional_provider_payout_allocations(earning_id, status);

ALTER TABLE public.professional_provider_payout_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional_provider_payout_allocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_provider_payout_requests, public.professional_provider_payout_allocations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.professional_provider_payout_requests, public.professional_provider_payout_allocations TO service_role;

CREATE OR REPLACE FUNCTION public.request_professional_provider_payout(
  p_amount bigint,
  p_bank_name text,
  p_bank_account_number text,
  p_bank_account_holder_name text,
  p_idempotency_key uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_existing public.professional_provider_payout_requests%ROWTYPE;
  v_payout_id uuid;
  v_payout_number text;
  v_remaining bigint;
  v_earning record;
  v_available bigint;
  v_take bigint;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;
  IF p_amount IS NULL OR p_amount < 100000 THEN
    RAISE EXCEPTION 'Minimal pencairan saldo adalah Rp100.000.' USING ERRCODE = '22023';
  END IF;
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Kunci idempotensi wajib tersedia.' USING ERRCODE = '22023';
  END IF;

  -- Serialize retries carrying the same key before checking the existing request.
  -- This makes concurrent duplicate submissions return the original payout ID.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  IF char_length(trim(coalesce(p_bank_name,''))) NOT BETWEEN 2 AND 100
     OR char_length(trim(coalesce(p_bank_account_number,''))) NOT BETWEEN 5 AND 40
     OR char_length(trim(coalesce(p_bank_account_holder_name,''))) NOT BETWEEN 2 AND 150 THEN
    RAISE EXCEPTION 'Data rekening bank tidak valid.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id = p.user_id
    JOIN public.user_identities ui ON ui.id = u.id
    WHERE p.user_id = v_actor
      AND p.review_status = 'approved'
      AND p.is_profile_complete IS TRUE
      AND u.account_status::text = 'active'
      AND u.is_verified_18 IS TRUE
      AND ui.ktp_verification_status::text = 'verified'
  ) THEN
    RAISE EXCEPTION 'Hanya penyedia Profesional aktif yang sudah disetujui dan terverifikasi dapat mengajukan pencairan.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing
  FROM public.professional_provider_payout_requests
  WHERE idempotency_key = p_idempotency_key
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.provider_user_id <> v_actor
       OR v_existing.amount <> p_amount
       OR v_existing.bank_name <> trim(p_bank_name)
       OR v_existing.bank_account_number <> trim(p_bank_account_number)
       OR v_existing.bank_account_holder_name <> trim(p_bank_account_holder_name) THEN
      RAISE EXCEPTION 'Kunci idempotensi sudah digunakan untuk permintaan pencairan yang berbeda.' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  -- Lock all eligible rows before calculating and reserving the balance.
  PERFORM 1
  FROM public.professional_provider_earnings e
  WHERE e.provider_user_id = v_actor
    AND e.status IN ('available_for_payout','partially_paid_out')
    AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount
  ORDER BY e.available_at ASC NULLS LAST, e.created_at ASC
  FOR UPDATE;

  SELECT coalesce(sum(e.net_earning - e.allocated_payout_amount - e.paid_out_amount),0)::bigint
    INTO v_available
  FROM public.professional_provider_earnings e
  WHERE e.provider_user_id = v_actor
    AND e.status IN ('available_for_payout','partially_paid_out')
    AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount;

  IF p_amount > v_available THEN
    RAISE EXCEPTION 'Saldo Profesional tidak mencukupi. Tersedia: Rp%.', v_available USING ERRCODE = '22023';
  END IF;

  v_payout_number := 'YK' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,18));
  INSERT INTO public.professional_provider_payout_requests(
    payout_number, provider_user_id, amount, bank_name, bank_account_number,
    bank_account_holder_name, idempotency_key
  ) VALUES (
    v_payout_number, v_actor, p_amount, trim(p_bank_name), trim(p_bank_account_number),
    trim(p_bank_account_holder_name), p_idempotency_key
  )
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id INTO v_payout_id;

  IF v_payout_id IS NULL THEN
    SELECT * INTO v_existing
    FROM public.professional_provider_payout_requests
    WHERE idempotency_key = p_idempotency_key
    FOR UPDATE;
    IF NOT FOUND
       OR v_existing.provider_user_id <> v_actor
       OR v_existing.amount <> p_amount
       OR v_existing.bank_name <> trim(p_bank_name)
       OR v_existing.bank_account_number <> trim(p_bank_account_number)
       OR v_existing.bank_account_holder_name <> trim(p_bank_account_holder_name) THEN
      RAISE EXCEPTION 'Konflik kunci idempotensi pada permintaan pencairan Profesional.' USING ERRCODE = '23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  v_remaining := p_amount;
  FOR v_earning IN
    SELECT e.id, e.net_earning, e.allocated_payout_amount, e.paid_out_amount
    FROM public.professional_provider_earnings e
    WHERE e.provider_user_id = v_actor
      AND e.status IN ('available_for_payout','partially_paid_out')
      AND e.net_earning > e.allocated_payout_amount + e.paid_out_amount
    ORDER BY e.available_at ASC NULLS LAST, e.created_at ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_take := least(v_remaining, v_earning.net_earning - v_earning.allocated_payout_amount - v_earning.paid_out_amount);
    INSERT INTO public.professional_provider_payout_allocations(payout_request_id, earning_id, allocated_amount)
    VALUES (v_payout_id, v_earning.id, v_take);
    UPDATE public.professional_provider_earnings
       SET allocated_payout_amount = allocated_payout_amount + v_take
     WHERE id = v_earning.id;
    v_remaining := v_remaining - v_take;
  END LOOP;

  IF v_remaining <> 0 THEN
    RAISE EXCEPTION 'Saldo berubah saat pencairan diproses; transaksi dibatalkan.' USING ERRCODE = '40001';
  END IF;
  RETURN v_payout_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_professional_provider_payout(bigint,text,text,text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_process_professional_provider_payout(
  p_payout_id uuid,
  p_new_status text,
  p_rejection_reason text DEFAULT NULL,
  p_provider_reference text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_payout public.professional_provider_payout_requests%ROWTYPE;
  v_allocation record;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat memproses pencairan Profesional.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_payout
  FROM public.professional_provider_payout_requests
  WHERE id = p_payout_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permintaan pencairan Profesional tidak ditemukan.' USING ERRCODE = 'P0002';
  END IF;

  IF p_new_status = 'processing' THEN
    IF v_payout.payout_status <> 'requested' THEN
      RAISE EXCEPTION 'Hanya pencairan berstatus requested yang dapat diproses.' USING ERRCODE = '55000';
    END IF;
    UPDATE public.professional_provider_payout_requests
       SET payout_status = 'processing', processed_by_admin_id = auth.uid(), processed_at = now()
     WHERE id = p_payout_id;

  ELSIF p_new_status = 'rejected' THEN
    IF v_payout.payout_status NOT IN ('requested','processing') THEN
      RAISE EXCEPTION 'Status pencairan ini tidak dapat ditolak.' USING ERRCODE = '55000';
    END IF;
    IF char_length(trim(coalesce(p_rejection_reason,''))) < 5 THEN
      RAISE EXCEPTION 'Alasan penolakan wajib diisi.' USING ERRCODE = '22023';
    END IF;

    FOR v_allocation IN
      SELECT a.id, a.earning_id, a.allocated_amount
      FROM public.professional_provider_payout_allocations a
      WHERE a.payout_request_id = p_payout_id AND a.status = 'reserved'
      FOR UPDATE
    LOOP
      UPDATE public.professional_provider_earnings
         SET allocated_payout_amount = allocated_payout_amount - v_allocation.allocated_amount
       WHERE id = v_allocation.earning_id
         AND allocated_payout_amount >= v_allocation.allocated_amount;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Alokasi saldo tidak konsisten; penolakan dibatalkan.' USING ERRCODE = '23514';
      END IF;
      UPDATE public.professional_provider_payout_allocations SET status = 'released' WHERE id = v_allocation.id;
    END LOOP;

    UPDATE public.professional_provider_payout_requests
       SET payout_status = 'rejected', rejection_reason = trim(p_rejection_reason),
           processed_by_admin_id = auth.uid(), processed_at = now()
     WHERE id = p_payout_id;

  ELSIF p_new_status = 'paid' THEN
    IF v_payout.payout_status <> 'processing' THEN
      RAISE EXCEPTION 'Pencairan harus berstatus processing sebelum dinyatakan dibayar.' USING ERRCODE = '55000';
    END IF;
    IF char_length(trim(coalesce(p_provider_reference,''))) < 3 THEN
      RAISE EXCEPTION 'Referensi transfer wajib diisi.' USING ERRCODE = '22023';
    END IF;

    FOR v_allocation IN
      SELECT a.id, a.earning_id, a.allocated_amount
      FROM public.professional_provider_payout_allocations a
      WHERE a.payout_request_id = p_payout_id AND a.status = 'reserved'
      FOR UPDATE
    LOOP
      UPDATE public.professional_provider_earnings
         SET allocated_payout_amount = allocated_payout_amount - v_allocation.allocated_amount,
             paid_out_amount = paid_out_amount + v_allocation.allocated_amount,
             status = CASE
               WHEN net_earning = paid_out_amount + v_allocation.allocated_amount THEN 'paid_out'
               ELSE 'partially_paid_out'
             END
       WHERE id = v_allocation.earning_id
         AND allocated_payout_amount >= v_allocation.allocated_amount;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Alokasi saldo tidak konsisten; penyelesaian pencairan dibatalkan.' USING ERRCODE = '23514';
      END IF;
      UPDATE public.professional_provider_payout_allocations SET status = 'paid' WHERE id = v_allocation.id;
    END LOOP;

    IF NOT EXISTS (
      SELECT 1 FROM public.professional_provider_payout_allocations
      WHERE payout_request_id = p_payout_id AND status = 'paid'
    ) THEN
      RAISE EXCEPTION 'Tidak ada alokasi saldo untuk pencairan ini.' USING ERRCODE = '23514';
    END IF;
    UPDATE public.professional_provider_payout_requests
       SET payout_status = 'paid', payout_provider_ref = trim(p_provider_reference),
           paid_at = now(), processed_by_admin_id = auth.uid(), processed_at = now(),
           rejection_reason = NULL
     WHERE id = p_payout_id;
  ELSE
    RAISE EXCEPTION 'Transisi status pencairan Profesional tidak diizinkan.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.admin_audit_logs(
    admin_user_id, action_type, target_table, target_id, old_data, new_data
  ) VALUES (
    auth.uid(), 'admin_process_professional_provider_payout',
    'professional_provider_payout_requests', p_payout_id::text,
    to_jsonb(v_payout),
    (SELECT to_jsonb(pr) FROM public.professional_provider_payout_requests pr WHERE pr.id = p_payout_id)
  );
  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_process_professional_provider_payout(uuid,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_process_professional_provider_payout(uuid,text,text,text) TO authenticated;



-- Provider-to-customer completion hand-off; no status change on the
-- Activity booking row and no automatic escrow release.
CREATE TABLE IF NOT EXISTS public.professional_completion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  provider_user_id uuid NOT NULL REFERENCES public.professional_provider_profiles(user_id) ON DELETE RESTRICT,
  customer_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  provider_note text,
  evidence_urls text[] NOT NULL DEFAULT ARRAY[]::text[],
  submitted_at timestamptz NOT NULL DEFAULT now(),
  customer_response_deadline timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  customer_confirmed_at timestamptz,
  status text NOT NULL DEFAULT 'awaiting_customer'
    CHECK (status IN ('awaiting_customer','customer_confirmed_pending_finance','admin_review_required','admin_approved_pending_finance','admin_rejected','withdrawn')),
  admin_reviewed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  admin_reviewed_at timestamptz,
  admin_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_completion_deadline_check CHECK (customer_response_deadline > submitted_at),
  CONSTRAINT professional_completion_customer_confirm_check
    CHECK (status NOT IN ('customer_confirmed_pending_finance','admin_approved_pending_finance') OR customer_confirmed_at IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_professional_completion_one_active_booking
  ON public.professional_completion_requests(booking_id)
  WHERE status NOT IN ('admin_rejected','withdrawn');
CREATE INDEX IF NOT EXISTS idx_professional_completion_admin_queue
  ON public.professional_completion_requests(status, customer_response_deadline);
ALTER TABLE public.professional_completion_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_completion_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.professional_completion_requests TO service_role;

CREATE OR REPLACE FUNCTION public.request_professional_booking_completion(
  p_booking_id uuid,
  p_provider_note text DEFAULT NULL,
  p_evidence_urls text[] DEFAULT ARRAY[]::text[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_booking public.bookings%ROWTYPE;
  v_request_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;
  IF coalesce(cardinality(p_evidence_urls),0) > 10
     OR EXISTS (
       SELECT 1 FROM unnest(coalesce(p_evidence_urls,ARRAY[]::text[])) AS x(url)
       WHERE length(x.url) > 2048 OR x.url !~ '^https://'
     ) THEN
    RAISE EXCEPTION 'Bukti penyelesaian tidak valid.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_booking FROM public.bookings
  WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND
     OR v_booking.booking_kind <> 'professional_service'
     OR v_booking.professional_provider_user_id_snapshot IS DISTINCT FROM v_actor
     OR v_booking.status <> 'in_progress'::public.booking_status_type
     OR EXISTS (
       SELECT 1 FROM public.professional_talent_services s
       WHERE s.id = v_booking.professional_talent_service_id
         AND s.pricing_unit = 'per_project'
     ) THEN
    RAISE EXCEPTION 'Booking Profesional tidak ditemukan, bukan milik penyedia ini, atau belum dalam pengerjaan.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.payments p
    WHERE p.booking_id = p_booking_id
      AND p.payment_status = 'settled_held'::public.payment_status_type
  ) THEN
    RAISE EXCEPTION 'Dana booking belum berada dalam escrow.' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.professional_completion_requests(
    booking_id, provider_user_id, customer_user_id, provider_note, evidence_urls
  ) VALUES (
    p_booking_id, v_actor, v_booking.customer_id, nullif(trim(p_provider_note),''),
    coalesce(p_evidence_urls,ARRAY[]::text[])
  ) RETURNING id INTO v_request_id;

  INSERT INTO public.booking_status_history(
    booking_id, previous_status, new_status, changed_by_user_id, notes, actor_type
  ) VALUES (
    p_booking_id, v_booking.status::text, v_booking.status::text, v_actor,
    'Penyedia Profesional mengajukan penyelesaian; menunggu konfirmasi Customer. Dana tetap ditahan.',
    'user'
  );
  RETURN v_request_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.confirm_professional_booking_completion(p_request_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_request public.professional_completion_requests%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_request FROM public.professional_completion_requests
  WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_request.customer_user_id <> v_actor THEN
    RAISE EXCEPTION 'Permintaan penyelesaian tidak ditemukan.' USING ERRCODE = '42501';
  END IF;
  IF v_request.status <> 'awaiting_customer' THEN
    RAISE EXCEPTION 'Permintaan ini tidak lagi menunggu konfirmasi Customer.' USING ERRCODE = '55000';
  END IF;
  IF now() > v_request.customer_response_deadline THEN
    UPDATE public.professional_completion_requests
       SET status = 'admin_review_required'
     WHERE id = p_request_id;
    RETURN FALSE;
  END IF;

  UPDATE public.professional_completion_requests
     SET status = 'customer_confirmed_pending_finance', customer_confirmed_at = now()
   WHERE id = p_request_id;
  INSERT INTO public.booking_status_history(
    booking_id, previous_status, new_status, changed_by_user_id, notes, actor_type
  ) VALUES (
    v_request.booking_id, 'in_progress', 'in_progress', v_actor,
    'Customer mengonfirmasi penyelesaian Profesional; menunggu pemeriksaan Finance. Dana tetap ditahan.',
    'user'
  );
  RETURN TRUE;
END;
$function$;

CREATE OR REPLACE FUNCTION public.route_overdue_professional_completions_to_admin()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF session_user NOT IN ('postgres','supabase_admin')
     AND coalesce(auth.jwt() ->> 'role','') <> 'service_role'
     AND NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.professional_completion_requests
     SET status = 'admin_review_required'
   WHERE status = 'awaiting_customer'
     AND customer_response_deadline <= now();
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.request_professional_booking_completion(uuid,text,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_professional_booking_completion(uuid,text,text[]) TO authenticated;
REVOKE ALL ON FUNCTION public.confirm_professional_booking_completion(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_professional_booking_completion(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.route_overdue_professional_completions_to_admin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.route_overdue_professional_completions_to_admin() TO service_role;

-- Schedule the overdue router when pg_cron is available (Production).
-- Minimal local Supabase stacks may omit the extension; in that case the
-- migration remains testable and the backend-only router remains available
-- for deployment environments that provide a scheduler.
DO $schedule$
DECLARE
  v_job_id bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pg_cron') THEN
    FOR v_job_id IN
      SELECT jobid FROM cron.job
      WHERE jobname = 'professional-completion-overdue-router'
    LOOP
      PERFORM cron.unschedule(v_job_id);
    END LOOP;

    PERFORM cron.schedule(
      'professional-completion-overdue-router',
      '*/5 * * * *',
      'SELECT public.route_overdue_professional_completions_to_admin();'
    );
  ELSE
    RAISE NOTICE 'pg_cron is unavailable; overdue Professional completion routing must be scheduled by the deployment environment.';
  END IF;
END;
$schedule$;



-- Admin review is a decision record only. Approval does not release escrow;
-- Finance settlement remains a separate, not-yet-enabled integration.
CREATE OR REPLACE FUNCTION public.admin_review_professional_completion(
  p_request_id uuid,
  p_decision text,
  p_admin_note text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_request public.professional_completion_requests%ROWTYPE;
  v_new_status text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat meninjau penyelesaian Profesional.'
      USING ERRCODE = '42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approve','reject')
     OR char_length(trim(coalesce(p_admin_note,''))) < 5
     OR char_length(trim(p_admin_note)) > 2000 THEN
    RAISE EXCEPTION 'Keputusan atau catatan Admin tidak valid.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_request
  FROM public.professional_completion_requests
  WHERE id = p_request_id
  FOR UPDATE;
  IF NOT FOUND OR v_request.status NOT IN ('admin_review_required','customer_confirmed_pending_finance') THEN
    RAISE EXCEPTION 'Kasus tidak ditemukan atau belum memenuhi syarat pemeriksaan Admin.'
      USING ERRCODE = '55000';
  END IF;

  v_new_status := CASE WHEN p_decision = 'approve'
    THEN 'admin_approved_pending_finance' ELSE 'admin_rejected' END;

  UPDATE public.professional_completion_requests
     SET status = v_new_status,
         admin_reviewed_by = auth.uid(),
         admin_reviewed_at = now(),
         admin_note = trim(p_admin_note)
   WHERE id = p_request_id;

  INSERT INTO public.admin_audit_logs(
    admin_user_id, action_type, target_table, target_id, old_data, new_data
  ) VALUES (
    auth.uid(), 'admin_review_professional_completion',
    'professional_completion_requests', p_request_id::text,
    to_jsonb(v_request),
    (SELECT to_jsonb(r) FROM public.professional_completion_requests r WHERE r.id = p_request_id)
  );
  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_review_professional_completion(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_professional_completion(uuid,text,text) TO authenticated;




-- Project-based Professional delivery and revision lifecycle.
-- Acceptance remains pending Finance; this workflow never releases escrow.
CREATE TABLE IF NOT EXISTS public.professional_project_deliverables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE RESTRICT,
  provider_user_id uuid NOT NULL REFERENCES public.professional_provider_profiles(user_id) ON DELETE RESTRICT,
  customer_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  delivery_note text NOT NULL CHECK (char_length(trim(delivery_note)) BETWEEN 10 AND 5000),
  evidence_urls text[] NOT NULL DEFAULT ARRAY[]::text[],
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted','revision_requested','customer_accepted_pending_finance')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  customer_decision_at timestamptz,
  customer_feedback text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (cardinality(evidence_urls) <= 10),
  CHECK (status <> 'customer_accepted_pending_finance' OR customer_decision_at IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS public.professional_project_deliverable_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deliverable_id uuid NOT NULL REFERENCES public.professional_project_deliverables(id) ON DELETE RESTRICT,
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('submitted','revision_requested','resubmitted','accepted')),
  version integer NOT NULL CHECK (version > 0),
  note text,
  evidence_urls text[] NOT NULL DEFAULT ARRAY[]::text[],
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_professional_project_deliverables_provider
  ON public.professional_project_deliverables(provider_user_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_professional_project_deliverables_customer
  ON public.professional_project_deliverables(customer_user_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_professional_project_deliverable_events_booking
  ON public.professional_project_deliverable_events(booking_id, created_at);

ALTER TABLE public.professional_project_deliverables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional_project_deliverable_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_project_deliverables, public.professional_project_deliverable_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.professional_project_deliverables, public.professional_project_deliverable_events TO service_role;

CREATE OR REPLACE FUNCTION public.submit_professional_project_deliverable(
  p_booking_id uuid,
  p_delivery_note text,
  p_evidence_urls text[] DEFAULT ARRAY[]::text[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_booking public.bookings%ROWTYPE;
  v_deliverable public.professional_project_deliverables%ROWTYPE;
  v_id uuid;
  v_event text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;
  IF char_length(trim(coalesce(p_delivery_note,''))) NOT BETWEEN 10 AND 5000
     OR coalesce(cardinality(p_evidence_urls),0) > 10
     OR EXISTS (
       SELECT 1 FROM unnest(coalesce(p_evidence_urls,ARRAY[]::text[])) AS x(url)
       WHERE length(x.url) > 2048 OR x.url !~ '^https://'
     ) THEN
    RAISE EXCEPTION 'Catatan atau bukti hasil proyek tidak valid.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;
  IF NOT FOUND
     OR v_booking.booking_kind <> 'professional_service'
     OR v_booking.professional_provider_user_id_snapshot IS DISTINCT FROM v_actor
     OR v_booking.status::text <> 'in_progress'
     OR NOT EXISTS (
       SELECT 1 FROM public.professional_talent_services s
       WHERE s.id = v_booking.professional_talent_service_id
         AND s.pricing_unit = 'per_project'
     )
     OR NOT EXISTS (
       SELECT 1 FROM public.payments p
       WHERE p.booking_id = p_booking_id
         AND p.payment_status::text = 'settled_held'
     ) THEN
    RAISE EXCEPTION 'Hanya penyedia pada proyek Profesional aktif dengan dana tertahan yang dapat mengirim hasil.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_deliverable
  FROM public.professional_project_deliverables
  WHERE booking_id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.professional_project_deliverables(
      booking_id, provider_user_id, customer_user_id, delivery_note, evidence_urls
    ) VALUES (
      p_booking_id, v_actor, v_booking.customer_id, trim(p_delivery_note),
      coalesce(p_evidence_urls,ARRAY[]::text[])
    ) RETURNING id INTO v_id;
    v_event := 'submitted';
    SELECT * INTO v_deliverable FROM public.professional_project_deliverables WHERE id = v_id;
  ELSE
    IF v_deliverable.provider_user_id <> v_actor
       OR v_deliverable.status <> 'revision_requested' THEN
      RAISE EXCEPTION 'Hasil proyek hanya dapat dikirim ulang setelah Customer meminta revisi.' USING ERRCODE = '55000';
    END IF;
    UPDATE public.professional_project_deliverables
       SET version = version + 1,
           delivery_note = trim(p_delivery_note),
           evidence_urls = coalesce(p_evidence_urls,ARRAY[]::text[]),
           status = 'submitted',
           submitted_at = now(),
           customer_decision_at = NULL,
           customer_feedback = NULL,
           updated_at = now()
     WHERE id = v_deliverable.id
     RETURNING * INTO v_deliverable;
    v_id := v_deliverable.id;
    v_event := 'resubmitted';
  END IF;

  INSERT INTO public.professional_project_deliverable_events(
    deliverable_id, booking_id, actor_user_id, event_type, version, note, evidence_urls
  ) VALUES (
    v_id, p_booking_id, v_actor, v_event, v_deliverable.version,
    trim(p_delivery_note), coalesce(p_evidence_urls,ARRAY[]::text[])
  );
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.customer_decide_professional_project_deliverable(
  p_deliverable_id uuid,
  p_decision text,
  p_feedback text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_deliverable public.professional_project_deliverables%ROWTYPE;
  v_new_status text;
  v_event text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE = '28000';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('request_revision','accept')
     OR (p_decision = 'request_revision'
         AND char_length(trim(coalesce(p_feedback,''))) NOT BETWEEN 5 AND 2000)
     OR char_length(trim(coalesce(p_feedback,''))) > 2000 THEN
    RAISE EXCEPTION 'Keputusan atau catatan revisi tidak valid.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_deliverable
  FROM public.professional_project_deliverables
  WHERE id = p_deliverable_id
  FOR UPDATE;
  IF NOT FOUND OR v_deliverable.customer_user_id <> v_actor THEN
    RAISE EXCEPTION 'Hasil proyek tidak ditemukan.' USING ERRCODE = '42501';
  END IF;
  IF v_deliverable.status <> 'submitted' THEN
    RAISE EXCEPTION 'Hasil proyek ini tidak sedang menunggu keputusan Customer.' USING ERRCODE = '55000';
  END IF;

  IF p_decision = 'accept' THEN
    v_new_status := 'customer_accepted_pending_finance';
    v_event := 'accepted';
  ELSE
    v_new_status := 'revision_requested';
    v_event := 'revision_requested';
  END IF;

  UPDATE public.professional_project_deliverables
     SET status = v_new_status,
         customer_decision_at = now(),
         customer_feedback = nullif(trim(coalesce(p_feedback,'')),''),
         updated_at = now()
   WHERE id = p_deliverable_id;

  INSERT INTO public.professional_project_deliverable_events(
    deliverable_id, booking_id, actor_user_id, event_type, version, note, evidence_urls
  ) VALUES (
    p_deliverable_id, v_deliverable.booking_id, v_actor, v_event,
    v_deliverable.version, nullif(trim(coalesce(p_feedback,'')),''), v_deliverable.evidence_urls
  );

  IF p_decision = 'accept' THEN
    IF EXISTS (
      SELECT 1 FROM public.professional_completion_requests r
      WHERE r.booking_id = v_deliverable.booking_id
        AND r.status NOT IN ('admin_rejected','withdrawn')
    ) THEN
      RAISE EXCEPTION 'Kasus penyelesaian aktif sudah ada untuk proyek ini.' USING ERRCODE = '55000';
    END IF;
    INSERT INTO public.professional_completion_requests(
      booking_id, provider_user_id, customer_user_id, provider_note,
      evidence_urls, customer_confirmed_at, status
    ) VALUES (
      v_deliverable.booking_id, v_deliverable.provider_user_id,
      v_deliverable.customer_user_id, v_deliverable.delivery_note,
      v_deliverable.evidence_urls, now(), 'customer_confirmed_pending_finance'
    );
  END IF;

  INSERT INTO public.booking_status_history(
    booking_id, previous_status, new_status, changed_by_user_id, notes, actor_type
  ) VALUES (
    v_deliverable.booking_id, 'in_progress', 'in_progress', v_actor,
    CASE WHEN p_decision = 'accept'
      THEN 'Customer menerima hasil proyek Profesional; masuk antrean Finance. Dana tetap ditahan.'
      ELSE 'Customer meminta revisi hasil proyek Profesional. Dana tetap ditahan.'
    END,
    'user'
  );
  RETURN v_new_status;
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_professional_project_deliverable(uuid,text,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_professional_project_deliverable(uuid,text,text[]) TO authenticated;
REVOKE ALL ON FUNCTION public.customer_decide_professional_project_deliverable(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_decide_professional_project_deliverable(uuid,text,text) TO authenticated;


COMMIT;
