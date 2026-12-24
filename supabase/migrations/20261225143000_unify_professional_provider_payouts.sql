-- Unify Professional provider payouts into the established Talent/Affiliate payout aggregate.
-- Historical Professional tables remain intact for audit/rollback; new requests use shared tables.
BEGIN;

ALTER TABLE public.payout_requests
  ALTER COLUMN talent_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS beneficiary_kind text NOT NULL DEFAULT 'talent',
  ADD COLUMN IF NOT EXISTS professional_provider_user_id uuid,
  ADD COLUMN IF NOT EXISTS payout_destination_id uuid;

DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.payout_requests'::regclass AND conname = 'payout_requests_professional_provider_user_id_fkey') THEN
    ALTER TABLE public.payout_requests
      ADD CONSTRAINT payout_requests_professional_provider_user_id_fkey
      FOREIGN KEY (professional_provider_user_id)
      REFERENCES public.professional_provider_profiles(user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.payout_requests'::regclass AND conname = 'payout_requests_payout_destination_id_fkey') THEN
    ALTER TABLE public.payout_requests
      ADD CONSTRAINT payout_requests_payout_destination_id_fkey
      FOREIGN KEY (payout_destination_id)
      REFERENCES public.professional_provider_payout_destinations(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.payout_requests'::regclass AND conname = 'payout_requests_exactly_one_beneficiary') THEN
    ALTER TABLE public.payout_requests
      ADD CONSTRAINT payout_requests_exactly_one_beneficiary
      CHECK (
        (beneficiary_kind = 'talent' AND talent_id IS NOT NULL AND professional_provider_user_id IS NULL)
        OR
        (beneficiary_kind = 'professional' AND talent_id IS NULL AND professional_provider_user_id IS NOT NULL)
      );
  END IF;
END;
$migration$;

ALTER TABLE public.payout_earnings_allocations
  ADD COLUMN IF NOT EXISTS professional_earning_id uuid,
  DROP CONSTRAINT IF EXISTS payout_earnings_allocations_exactly_one_source;

ALTER TABLE public.payout_earnings_allocations
  ADD CONSTRAINT payout_earnings_allocations_exactly_one_source
    CHECK (num_nonnulls(talent_earning_id, affiliate_earning_id, professional_earning_id) = 1);

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.payout_earnings_allocations'::regclass
      AND conname = 'payout_earnings_allocations_professional_earning_id_fkey'
  ) THEN
    ALTER TABLE public.payout_earnings_allocations
      ADD CONSTRAINT payout_earnings_allocations_professional_earning_id_fkey
      FOREIGN KEY (professional_earning_id)
      REFERENCES public.professional_provider_earnings(id);
  END IF;
END;
$migration$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payout_professional_earning_alloc
  ON public.payout_earnings_allocations(payout_request_id, professional_earning_id)
  WHERE professional_earning_id IS NOT NULL;

DROP POLICY IF EXISTS payout_requests_select_talent_or_admin ON public.payout_requests;
DROP POLICY IF EXISTS payout_requests_select_beneficiary_or_admin ON public.payout_requests;
CREATE POLICY payout_requests_select_beneficiary_or_admin
ON public.payout_requests FOR SELECT TO authenticated
USING (
  talent_id = (SELECT auth.uid())
  OR professional_provider_user_id = (SELECT auth.uid())
  OR public.has_admin_permission('finance')
);

DROP POLICY IF EXISTS payout_earnings_alloc_talent_or_admin ON public.payout_earnings_allocations;
DROP POLICY IF EXISTS payout_earnings_alloc_beneficiary_or_admin ON public.payout_earnings_allocations;
CREATE POLICY payout_earnings_alloc_beneficiary_or_admin
ON public.payout_earnings_allocations FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.payout_requests pr
    WHERE pr.id = payout_earnings_allocations.payout_request_id
      AND (
        pr.talent_id = (SELECT auth.uid())
        OR pr.professional_provider_user_id = (SELECT auth.uid())
      )
  )
  OR public.has_admin_permission('finance')
);

CREATE OR REPLACE FUNCTION public.validate_payout_request_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_available_balance bigint := 0;
BEGIN
  NEW.payout_status := 'requested'::public.payout_status_type;
  NEW.processed_by_admin_id := NULL;
  NEW.payout_provider_ref := NULL;
  NEW.provider_confirmed_at := NULL;

  IF NEW.amount IS NULL OR NEW.amount < 100000 THEN
    RAISE EXCEPTION 'Batas minimal pencairan saldo adalah Rp100.000.' USING ERRCODE='22023';
  END IF;

  IF NEW.beneficiary_kind = 'professional' THEN
    IF NEW.talent_id IS NOT NULL OR NEW.professional_provider_user_id IS NULL THEN
      RAISE EXCEPTION 'Identitas penerima payout Profesional tidak valid.' USING ERRCODE='23514';
    END IF;
    PERFORM 1 FROM public.professional_provider_profiles
      WHERE user_id = NEW.professional_provider_user_id FOR UPDATE;
    PERFORM 1 FROM public.professional_provider_earnings
      WHERE provider_user_id = NEW.professional_provider_user_id
        AND status IN ('available_for_payout','partially_paid_out')
        AND net_earning > allocated_payout_amount + paid_out_amount
      FOR UPDATE;
    SELECT coalesce(sum(net_earning - allocated_payout_amount - paid_out_amount),0)::bigint
      INTO v_available_balance
    FROM public.professional_provider_earnings
    WHERE provider_user_id = NEW.professional_provider_user_id
      AND status IN ('available_for_payout','partially_paid_out')
      AND net_earning > allocated_payout_amount + paid_out_amount;
  ELSIF NEW.beneficiary_kind = 'talent' THEN
    IF NEW.talent_id IS NULL OR NEW.professional_provider_user_id IS NOT NULL THEN
      RAISE EXCEPTION 'Identitas penerima payout Talent tidak valid.' USING ERRCODE='23514';
    END IF;
    PERFORM 1 FROM public.talent_profiles WHERE id = NEW.talent_id FOR UPDATE;
    PERFORM 1 FROM public.talent_earnings
      WHERE talent_id = NEW.talent_id
        AND status IN ('available_for_payout'::public.talent_earning_status_type,'partially_paid_out'::public.talent_earning_status_type)
        AND net_earning - allocated_payout_amount - paid_out_amount > 0
      FOR UPDATE;
    PERFORM 1 FROM public.talent_affiliate_earnings
      WHERE talent_id = NEW.talent_id
        AND status IN ('available_for_payout'::public.talent_earning_status_type,'partially_paid_out'::public.talent_earning_status_type)
        AND reward_amount - allocated_payout_amount - paid_out_amount > 0
      FOR UPDATE;
    SELECT coalesce(sum(remaining_amount),0)::bigint INTO v_available_balance
    FROM (
      SELECT net_earning - allocated_payout_amount - paid_out_amount AS remaining_amount
      FROM public.talent_earnings
      WHERE talent_id=NEW.talent_id
        AND status IN ('available_for_payout'::public.talent_earning_status_type,'partially_paid_out'::public.talent_earning_status_type)
        AND net_earning - allocated_payout_amount - paid_out_amount > 0
      UNION ALL
      SELECT reward_amount - allocated_payout_amount - paid_out_amount
      FROM public.talent_affiliate_earnings
      WHERE talent_id=NEW.talent_id
        AND status IN ('available_for_payout'::public.talent_earning_status_type,'partially_paid_out'::public.talent_earning_status_type)
        AND reward_amount - allocated_payout_amount - paid_out_amount > 0
    ) s;
  ELSE
    RAISE EXCEPTION 'Jenis penerima payout tidak dikenal.' USING ERRCODE='22023';
  END IF;

  IF NEW.amount > v_available_balance THEN
    RAISE EXCEPTION 'Saldo tidak mencukupi untuk pencairan. Saldo tersedia: Rp%. Pencairan diminta: Rp%',
      v_available_balance, NEW.amount USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.allocate_payout_earnings_after_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_remaining bigint := NEW.amount;
  v_earning record;
  v_take bigint;
  v_free bigint;
BEGIN
  IF NEW.beneficiary_kind = 'professional' THEN
    FOR v_earning IN
      SELECT id, net_earning, allocated_payout_amount, paid_out_amount
      FROM public.professional_provider_earnings
      WHERE provider_user_id = NEW.professional_provider_user_id
        AND status IN ('available_for_payout','partially_paid_out')
        AND net_earning > allocated_payout_amount + paid_out_amount
      ORDER BY available_at ASC NULLS LAST, created_at ASC, id
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining <= 0;
      v_free := v_earning.net_earning - v_earning.allocated_payout_amount - v_earning.paid_out_amount;
      v_take := least(v_remaining,v_free);
      INSERT INTO public.payout_earnings_allocations(
        payout_request_id,talent_earning_id,affiliate_earning_id,professional_earning_id,allocated_amount,status
      ) VALUES (NEW.id,NULL,NULL,v_earning.id,v_take,'reserved'::public.payout_allocation_status_type);
      UPDATE public.professional_provider_earnings
        SET allocated_payout_amount=allocated_payout_amount+v_take
        WHERE id=v_earning.id;
      v_remaining := v_remaining-v_take;
    END LOOP;
  ELSE
    FOR v_earning IN
      SELECT id, net_earning, allocated_payout_amount, paid_out_amount
      FROM public.talent_earnings
      WHERE talent_id=NEW.talent_id
        AND status IN ('available_for_payout'::public.talent_earning_status_type,'partially_paid_out'::public.talent_earning_status_type)
        AND net_earning-allocated_payout_amount-paid_out_amount>0
      ORDER BY available_at ASC NULLS LAST,created_at ASC,id
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining<=0;
      v_free:=v_earning.net_earning-v_earning.allocated_payout_amount-v_earning.paid_out_amount;
      v_take:=least(v_remaining,v_free);
      INSERT INTO public.payout_earnings_allocations(
        payout_request_id,talent_earning_id,affiliate_earning_id,professional_earning_id,allocated_amount,status
      ) VALUES(NEW.id,v_earning.id,NULL,NULL,v_take,'reserved'::public.payout_allocation_status_type);
      UPDATE public.talent_earnings SET allocated_payout_amount=allocated_payout_amount+v_take WHERE id=v_earning.id;
      v_remaining:=v_remaining-v_take;
    END LOOP;

    FOR v_earning IN
      SELECT id,reward_amount,allocated_payout_amount,paid_out_amount
      FROM public.talent_affiliate_earnings
      WHERE talent_id=NEW.talent_id
        AND status IN ('available_for_payout'::public.talent_earning_status_type,'partially_paid_out'::public.talent_earning_status_type)
        AND reward_amount-allocated_payout_amount-paid_out_amount>0
      ORDER BY available_at ASC NULLS LAST,created_at ASC,id
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining<=0;
      v_free:=v_earning.reward_amount-v_earning.allocated_payout_amount-v_earning.paid_out_amount;
      v_take:=least(v_remaining,v_free);
      INSERT INTO public.payout_earnings_allocations(
        payout_request_id,talent_earning_id,affiliate_earning_id,professional_earning_id,allocated_amount,status
      ) VALUES(NEW.id,NULL,v_earning.id,NULL,v_take,'reserved'::public.payout_allocation_status_type);
      UPDATE public.talent_affiliate_earnings SET allocated_payout_amount=allocated_payout_amount+v_take WHERE id=v_earning.id;
      v_remaining:=v_remaining-v_take;
    END LOOP;
  END IF;

  IF v_remaining>0 THEN
    RAISE EXCEPTION 'Gagal mengalokasikan saldo payout secara penuh. Sisa: Rp%',v_remaining USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_payout_status_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  a record;
BEGIN
  IF NOT public.has_admin_permission('finance')
     AND session_user NOT IN ('postgres','supabase_admin')
     AND coalesce(auth.jwt()->>'role','') <> 'service_role' THEN
    IF NEW.payout_status IS DISTINCT FROM OLD.payout_status
       OR NEW.payout_provider_ref IS DISTINCT FROM OLD.payout_provider_ref
       OR NEW.processed_by_admin_id IS DISTINCT FROM OLD.processed_by_admin_id THEN
      RAISE EXCEPTION 'Akses Ditolak: Status payout hanya dapat diproses Finance.';
    END IF;
  END IF;

  IF NEW.payout_status IS NOT DISTINCT FROM OLD.payout_status THEN RETURN NEW; END IF;

  IF NEW.payout_status IN ('rejected'::public.payout_status_type,'failed'::public.payout_status_type) THEN
    FOR a IN SELECT * FROM public.payout_earnings_allocations
      WHERE payout_request_id=NEW.id AND status='reserved'::public.payout_allocation_status_type
      ORDER BY id FOR UPDATE
    LOOP
      IF a.professional_earning_id IS NOT NULL THEN
        UPDATE public.professional_provider_earnings
          SET allocated_payout_amount=allocated_payout_amount-a.allocated_amount
          WHERE id=a.professional_earning_id AND allocated_payout_amount>=a.allocated_amount;
        IF NOT FOUND THEN RAISE EXCEPTION 'Alokasi saldo Profesional tidak konsisten.' USING ERRCODE='23514'; END IF;
      ELSIF a.talent_earning_id IS NOT NULL THEN
        UPDATE public.talent_earnings SET allocated_payout_amount=greatest(0,allocated_payout_amount-a.allocated_amount) WHERE id=a.talent_earning_id;
      ELSE
        UPDATE public.talent_affiliate_earnings SET allocated_payout_amount=greatest(0,allocated_payout_amount-a.allocated_amount) WHERE id=a.affiliate_earning_id;
      END IF;
      UPDATE public.payout_earnings_allocations SET status='released_unreserved'::public.payout_allocation_status_type WHERE id=a.id;
    END LOOP;
  ELSIF NEW.payout_status='completed_provider_confirmed'::public.payout_status_type THEN
    FOR a IN SELECT * FROM public.payout_earnings_allocations
      WHERE payout_request_id=NEW.id AND status='reserved'::public.payout_allocation_status_type
      ORDER BY id FOR UPDATE
    LOOP
      IF a.professional_earning_id IS NOT NULL THEN
        UPDATE public.professional_provider_earnings
          SET allocated_payout_amount=allocated_payout_amount-a.allocated_amount,
              paid_out_amount=paid_out_amount+a.allocated_amount,
              status=CASE WHEN paid_out_amount+a.allocated_amount>=net_earning THEN 'paid_out' ELSE 'partially_paid_out' END
          WHERE id=a.professional_earning_id AND allocated_payout_amount>=a.allocated_amount;
        IF NOT FOUND THEN RAISE EXCEPTION 'Alokasi saldo Profesional tidak konsisten.' USING ERRCODE='23514'; END IF;
      ELSIF a.talent_earning_id IS NOT NULL THEN
        UPDATE public.talent_earnings
          SET allocated_payout_amount=greatest(0,allocated_payout_amount-a.allocated_amount),
              paid_out_amount=paid_out_amount+a.allocated_amount,
              status=CASE WHEN paid_out_amount+a.allocated_amount>=net_earning
                THEN 'fully_paid_out'::public.talent_earning_status_type ELSE 'partially_paid_out'::public.talent_earning_status_type END
          WHERE id=a.talent_earning_id;
      ELSE
        UPDATE public.talent_affiliate_earnings
          SET allocated_payout_amount=greatest(0,allocated_payout_amount-a.allocated_amount),
              paid_out_amount=paid_out_amount+a.allocated_amount,
              status=CASE WHEN paid_out_amount+a.allocated_amount>=reward_amount
                THEN 'fully_paid_out'::public.talent_earning_status_type ELSE 'partially_paid_out'::public.talent_earning_status_type END
          WHERE id=a.affiliate_earning_id;
      END IF;
      UPDATE public.payout_earnings_allocations SET status='settled'::public.payout_allocation_status_type WHERE id=a.id;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_payout_completion_during_dispute()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  b record;
  e record;
BEGIN
  IF NEW.payout_status <> 'completed_provider_confirmed'::public.payout_status_type
     OR OLD.payout_status IS NOT DISTINCT FROM NEW.payout_status THEN RETURN NEW; END IF;

  FOR b IN
    SELECT bk.id,bk.status FROM public.bookings bk
    WHERE bk.id IN (
      SELECT te.booking_id FROM public.payout_earnings_allocations x
      JOIN public.talent_earnings te ON te.id=x.talent_earning_id
      WHERE x.payout_request_id=NEW.id AND x.status='reserved'::public.payout_allocation_status_type
      UNION
      SELECT rr.booking_id FROM public.payout_earnings_allocations x
      JOIN public.talent_affiliate_earnings ae ON ae.id=x.affiliate_earning_id
      JOIN public.referral_rewards rr ON rr.id=ae.referral_reward_id
      WHERE x.payout_request_id=NEW.id AND x.status='reserved'::public.payout_allocation_status_type AND rr.booking_id IS NOT NULL
      UNION
      SELECT pe.booking_id FROM public.payout_earnings_allocations x
      JOIN public.professional_provider_earnings pe ON pe.id=x.professional_earning_id
      WHERE x.payout_request_id=NEW.id AND x.status='reserved'::public.payout_allocation_status_type
    ) ORDER BY bk.id FOR UPDATE OF bk
  LOOP
    IF b.status='disputed_hold'::public.booking_status_type THEN
      RAISE EXCEPTION 'Pencairan ditahan karena terdapat booking yang sedang dalam sengketa.' USING ERRCODE='55000';
    END IF;
  END LOOP;

  FOR e IN
    SELECT pe.id,pe.status FROM public.payout_earnings_allocations x
    JOIN public.professional_provider_earnings pe ON pe.id=x.professional_earning_id
    WHERE x.payout_request_id=NEW.id AND x.status='reserved'::public.payout_allocation_status_type
    ORDER BY pe.id FOR UPDATE OF pe
  LOOP
    IF e.status IN ('disputed','disputed_hold') THEN
      RAISE EXCEPTION 'Pencairan Profesional ditahan karena penghasilan sedang dalam sengketa.' USING ERRCODE='55000';
    END IF;
  END LOOP;

  FOR e IN
    SELECT te.id,te.status FROM public.payout_earnings_allocations x
    JOIN public.talent_earnings te ON te.id=x.talent_earning_id
    WHERE x.payout_request_id=NEW.id AND x.status='reserved'::public.payout_allocation_status_type
    ORDER BY te.id FOR UPDATE OF te
  LOOP
    IF e.status='disputed_hold'::public.talent_earning_status_type THEN
      RAISE EXCEPTION 'Pencairan ditahan karena penghasilan sedang dalam sengketa.' USING ERRCODE='55000';
    END IF;
  END LOOP;

  FOR e IN
    SELECT ae.id,ae.status FROM public.payout_earnings_allocations x
    JOIN public.talent_affiliate_earnings ae ON ae.id=x.affiliate_earning_id
    WHERE x.payout_request_id=NEW.id AND x.status='reserved'::public.payout_allocation_status_type
    ORDER BY ae.id FOR UPDATE OF ae
  LOOP
    IF e.status='disputed_hold'::public.talent_earning_status_type THEN
      RAISE EXCEPTION 'Pencairan ditahan karena bonus Affiliate sedang dalam sengketa.' USING ERRCODE='55000';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_process_payout(
  p_payout_id uuid,
  p_new_status public.payout_status_type,
  p_rejection_reason text DEFAULT NULL,
  p_provider_reference text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_old jsonb;
  v_new jsonb;
  v_status public.payout_status_type;
  v_beneficiary text;
  v_allocated bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat memproses pencairan.' USING ERRCODE='42501';
  END IF;
  SELECT to_jsonb(pr),pr.payout_status,pr.beneficiary_kind
    INTO v_old,v_status,v_beneficiary
  FROM public.payout_requests pr WHERE pr.id=p_payout_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Permintaan pencairan tidak ditemukan.' USING ERRCODE='P0002'; END IF;

  IF p_new_status='processing'::public.payout_status_type THEN
    IF v_status<>'requested'::public.payout_status_type THEN RAISE EXCEPTION 'Hanya permintaan requested yang dapat diproses.'; END IF;
    UPDATE public.payout_requests SET payout_status='processing',processed_by_admin_id=auth.uid() WHERE id=p_payout_id;
  ELSIF p_new_status='rejected'::public.payout_status_type THEN
    IF v_status NOT IN ('requested'::public.payout_status_type,'processing'::public.payout_status_type) THEN RAISE EXCEPTION 'Status pencairan ini tidak dapat ditolak.'; END IF;
    IF char_length(trim(coalesce(p_rejection_reason,'')))<5 THEN RAISE EXCEPTION 'Alasan penolakan minimal 5 karakter.' USING ERRCODE='22023'; END IF;
    UPDATE public.payout_requests SET payout_status='rejected',rejection_reason=trim(p_rejection_reason),processed_by_admin_id=auth.uid() WHERE id=p_payout_id;
  ELSIF p_new_status='failed'::public.payout_status_type THEN
    IF v_status NOT IN ('requested'::public.payout_status_type,'processing'::public.payout_status_type) THEN
      RAISE EXCEPTION 'Status pencairan ini tidak dapat ditandai gagal.';
    END IF;
    IF char_length(trim(coalesce(p_rejection_reason,'')))<5 THEN
      RAISE EXCEPTION 'Alasan kegagalan minimal 5 karakter.' USING ERRCODE='22023';
    END IF;
    UPDATE public.payout_requests
      SET payout_status='failed',rejection_reason=trim(p_rejection_reason),processed_by_admin_id=auth.uid()
      WHERE id=p_payout_id;
  ELSIF p_new_status='completed_provider_confirmed'::public.payout_status_type THEN
    IF v_status<>'processing'::public.payout_status_type THEN RAISE EXCEPTION 'Pencairan harus berstatus processing sebelum diselesaikan.'; END IF;
    IF char_length(trim(coalesce(p_provider_reference,'')))<3 THEN RAISE EXCEPTION 'Referensi transfer wajib diisi.' USING ERRCODE='22023'; END IF;
    -- Verify every reserved allocation belongs to the beneficiary's own ledger.
    -- Do not rely only on the allocator trigger: Finance must fail closed if rows
    -- were altered or inserted through another privileged path.
    IF v_beneficiary='professional' THEN
      IF EXISTS (
        SELECT 1 FROM public.payout_earnings_allocations
        WHERE payout_request_id=p_payout_id
          AND status='reserved'::public.payout_allocation_status_type
          AND (professional_earning_id IS NULL OR talent_earning_id IS NOT NULL OR affiliate_earning_id IS NOT NULL)
      ) OR NOT EXISTS (
        SELECT 1 FROM public.payout_earnings_allocations
        WHERE payout_request_id=p_payout_id
          AND status='reserved'::public.payout_allocation_status_type
          AND professional_earning_id IS NOT NULL
      ) THEN
        RAISE EXCEPTION 'Alokasi payout Profesional tidak sesuai dengan buku penghasilan penerima.' USING ERRCODE='23514';
      END IF;
      PERFORM 1
      FROM public.professional_provider_earnings pe
      JOIN public.payout_earnings_allocations a ON a.professional_earning_id=pe.id
      WHERE a.payout_request_id=p_payout_id
        AND a.status='reserved'::public.payout_allocation_status_type
        AND pe.provider_user_id=(SELECT professional_provider_user_id FROM public.payout_requests WHERE id=p_payout_id)
      FOR UPDATE OF pe;
      IF EXISTS (
        SELECT 1 FROM public.payout_earnings_allocations a
        JOIN public.professional_provider_earnings pe ON pe.id=a.professional_earning_id
        WHERE a.payout_request_id=p_payout_id
          AND a.status='reserved'::public.payout_allocation_status_type
          AND pe.provider_user_id IS DISTINCT FROM
            (SELECT professional_provider_user_id FROM public.payout_requests WHERE id=p_payout_id)
      ) THEN
        RAISE EXCEPTION 'Alokasi payout Profesional milik penyedia lain.' USING ERRCODE='23514';
      END IF;
    ELSE
      IF EXISTS (
        SELECT 1 FROM public.payout_earnings_allocations
        WHERE payout_request_id=p_payout_id
          AND status='reserved'::public.payout_allocation_status_type
          AND professional_earning_id IS NOT NULL
      ) THEN
        RAISE EXCEPTION 'Alokasi penghasilan Profesional tidak dapat digunakan untuk payout Talent.' USING ERRCODE='23514';
      END IF;
    END IF;

    SELECT coalesce(sum(allocated_amount),0)::bigint INTO v_allocated
    FROM public.payout_earnings_allocations
    WHERE payout_request_id=p_payout_id AND status='reserved'::public.payout_allocation_status_type;
    IF v_allocated<>(SELECT amount FROM public.payout_requests WHERE id=p_payout_id) THEN
      RAISE EXCEPTION 'Total alokasi tidak sama dengan nominal payout.' USING ERRCODE='23514';
    END IF;
    UPDATE public.payout_requests
      SET payout_status='completed_provider_confirmed',payout_provider_ref=trim(p_provider_reference),
          provider_confirmed_at=now(),processed_by_admin_id=auth.uid(),rejection_reason=NULL
      WHERE id=p_payout_id;
  ELSE
    RAISE EXCEPTION 'Transisi status pencairan tidak diizinkan.' USING ERRCODE='22023';
  END IF;

  SELECT to_jsonb(pr) INTO v_new FROM public.payout_requests pr WHERE pr.id=p_payout_id;
  INSERT INTO public.admin_audit_logs(admin_user_id,action_type,target_table,target_id,old_data,new_data)
  VALUES(auth.uid(),'admin_process_payout','payout_requests',p_payout_id::text,
    v_old-ARRAY['bank_name','bank_account_number','bank_account_holder_name'],
    v_new-ARRAY['bank_name','bank_account_number','bank_account_holder_name']);
  RETURN TRUE;
END;
$function$;

-- Keep Talent dashboard figures Talent-only and expose Professional figures separately.
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_overview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses Ditolak: Anda tidak memiliki akses ke metrik Admin YUKU.'
      USING ERRCODE = '42501';
  END IF;
  SELECT jsonb_build_object(
    'total_talents', (SELECT count(*) FROM public.talent_profiles),
    'approved_talents', (SELECT count(*) FROM public.talent_profiles WHERE is_approved IS TRUE),
    'pending_talents', (SELECT count(*) FROM public.talent_profiles WHERE is_approved IS FALSE),
    'total_customers', (SELECT count(*) FROM public.customer_profiles),
    'total_bookings', (SELECT count(*) FROM public.bookings),
    'completed_bookings', (SELECT count(*) FROM public.bookings WHERE status = 'completed'::public.booking_status_type),
    'active_bookings', (SELECT count(*) FROM public.bookings WHERE status IN ('paid_held_in_escrow'::public.booking_status_type,'confirmed_by_talent'::public.booking_status_type,'in_progress'::public.booking_status_type)),
    'gross_volume', coalesce((SELECT sum(gross_amount) FROM public.bookings WHERE status = 'completed'::public.booking_status_type), 0),
    'platform_revenue', coalesce((SELECT sum(platform_fee_amount) FROM public.bookings WHERE status = 'completed'::public.booking_status_type), 0),
    'talent_payouts_pending', coalesce((SELECT sum(amount) FROM public.payout_requests WHERE beneficiary_kind='talent' AND payout_status = 'requested'), 0),
    'talent_payouts_paid', coalesce((SELECT sum(amount) FROM public.payout_requests WHERE beneficiary_kind='talent' AND payout_status = 'completed_provider_confirmed'::public.payout_status_type), 0),
    'professional_payouts_pending', coalesce((SELECT sum(amount) FROM public.payout_requests WHERE beneficiary_kind='professional' AND payout_status = 'requested'::public.payout_status_type), 0),
    'professional_payouts_processing', coalesce((SELECT sum(amount) FROM public.payout_requests WHERE beneficiary_kind='professional' AND payout_status = 'processing'::public.payout_status_type), 0),
    'professional_payouts_paid', coalesce((SELECT sum(amount) FROM public.payout_requests WHERE beneficiary_kind='professional' AND payout_status = 'completed_provider_confirmed'::public.payout_status_type), 0)
  ) INTO v_result;
  RETURN v_result;
END;
$function$;

-- Preserve the existing Talent payout flow while making idempotency beneficiary-safe.
-- A Professional request must never be returned to a Talent sharing the same key.
CREATE OR REPLACE FUNCTION public.request_talent_payout(
  p_amount bigint,
  p_bank_name text,
  p_bank_account_number text,
  p_bank_account_holder_name text,
  p_idempotency_key uuid DEFAULT gen_random_uuid()
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_existing public.payout_requests%ROWTYPE;
  v_payout_id uuid;
  v_payout_number text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.users u
    JOIN public.talent_profiles tp ON tp.id = u.id
    JOIN public.user_identities ui ON ui.id = u.id
    WHERE u.id = v_actor
      AND u.role = 'talent'::public.user_role_type
      AND u.account_status = 'active'::public.account_status_type
      AND u.is_verified_18 IS TRUE
      AND tp.is_approved IS TRUE
      AND ui.ktp_verification_status = 'verified'::public.ktp_status_type
  ) THEN
    RAISE EXCEPTION 'Hanya Talent aktif yang sudah lolos verifikasi dan persetujuan dapat mengajukan pencairan.';
  END IF;
  IF p_amount IS NULL OR p_amount < 100000 THEN RAISE EXCEPTION 'Minimal pencairan saldo adalah Rp100.000.'; END IF;
  IF p_idempotency_key IS NULL THEN RAISE EXCEPTION 'Kunci idempotensi wajib tersedia.'; END IF;
  IF char_length(trim(COALESCE(p_bank_name,''))) NOT BETWEEN 2 AND 100
     OR char_length(trim(COALESCE(p_bank_account_number,''))) NOT BETWEEN 5 AND 40
     OR char_length(trim(COALESCE(p_bank_account_holder_name,''))) NOT BETWEEN 2 AND 150 THEN
    RAISE EXCEPTION 'Data rekening bank tidak valid.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,0));
  SELECT * INTO v_existing FROM public.payout_requests
  WHERE idempotency_key = p_idempotency_key FOR UPDATE;
  IF FOUND THEN
    IF v_existing.beneficiary_kind IS DISTINCT FROM 'talent'
       OR v_existing.talent_id IS DISTINCT FROM v_actor
       OR v_existing.amount <> p_amount
       OR v_existing.bank_name <> trim(p_bank_name)
       OR v_existing.bank_account_number <> trim(p_bank_account_number)
       OR v_existing.bank_account_holder_name <> trim(p_bank_account_holder_name) THEN
      RAISE EXCEPTION 'Kunci idempotensi sudah digunakan untuk permintaan pencairan yang berbeda.';
    END IF;
    RETURN v_existing.id;
  END IF;

  v_payout_number := 'YK' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 18));
  INSERT INTO public.payout_requests(
    payout_number,talent_id,amount,bank_name,bank_account_number,bank_account_holder_name,idempotency_key
  ) VALUES (
    v_payout_number,v_actor,p_amount,trim(p_bank_name),trim(p_bank_account_number),
    trim(p_bank_account_holder_name),p_idempotency_key
  ) ON CONFLICT(idempotency_key) DO NOTHING RETURNING id INTO v_payout_id;

  IF v_payout_id IS NOT NULL THEN RETURN v_payout_id; END IF;
  SELECT * INTO v_existing FROM public.payout_requests
  WHERE idempotency_key=p_idempotency_key FOR UPDATE;
  IF NOT FOUND
     OR v_existing.beneficiary_kind IS DISTINCT FROM 'talent'
     OR v_existing.talent_id IS DISTINCT FROM v_actor
     OR v_existing.amount <> p_amount
     OR v_existing.bank_name <> trim(p_bank_name)
     OR v_existing.bank_account_number <> trim(p_bank_account_number)
     OR v_existing.bank_account_holder_name <> trim(p_bank_account_holder_name) THEN
    RAISE EXCEPTION 'Konflik kunci idempotensi pada permintaan pencairan.';
  END IF;
  RETURN v_existing.id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.request_professional_payout(p_amount bigint,p_idempotency_key uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid:=auth.uid();
  d public.professional_provider_payout_destinations%ROWTYPE;
  v_existing public.payout_requests%ROWTYPE;
  v_id uuid;
  v_available bigint;
  v_legal_name text;
  v_number text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000'; END IF;
  IF p_amount IS NULL OR p_amount<100000 THEN RAISE EXCEPTION 'Minimal pencairan saldo adalah Rp100.000.' USING ERRCODE='22023'; END IF;
  IF p_idempotency_key IS NULL THEN RAISE EXCEPTION 'Kunci idempotensi wajib tersedia.' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,0));

  -- Resolve the currently Finance-verified destination before idempotency lookup,
  -- so retries compare against a populated, current destination snapshot.
  SELECT * INTO d FROM public.professional_provider_payout_destinations
  WHERE provider_user_id=v_actor AND status='verified'
  ORDER BY reviewed_at DESC,id DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rekening pencairan harus diverifikasi Finance.' USING ERRCODE='42501'; END IF;

  SELECT * INTO v_existing FROM public.payout_requests
  WHERE idempotency_key=p_idempotency_key FOR UPDATE;
  IF FOUND THEN
    IF v_existing.beneficiary_kind IS DISTINCT FROM 'professional'
       OR v_existing.professional_provider_user_id IS DISTINCT FROM v_actor
       OR v_existing.amount<>p_amount
       OR v_existing.payout_destination_id IS DISTINCT FROM d.id
       OR v_existing.bank_name IS DISTINCT FROM d.bank_name
       OR v_existing.bank_account_number IS DISTINCT FROM d.bank_account_number
       OR v_existing.bank_account_holder_name IS DISTINCT FROM d.bank_account_holder_name THEN
      RAISE EXCEPTION 'Kunci idempotensi sudah digunakan untuk payout berbeda.' USING ERRCODE='23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  SELECT ui.full_legal_name INTO v_legal_name
  FROM public.user_identities ui
  WHERE ui.id=v_actor AND ui.ktp_verification_status::text='verified';
  IF NULLIF(trim(d.ownership_proof_path),'') IS NULL
    OR NULLIF(trim(d.bank_account_holder_name),'') IS NULL
    OR NULLIF(trim(v_legal_name),'') IS NULL
    OR upper(regexp_replace(trim(d.bank_account_holder_name),'[^[:alnum:]]','','g'))<>
       upper(regexp_replace(trim(v_legal_name),'[^[:alnum:]]','','g')) THEN
    RAISE EXCEPTION 'Nama pemilik rekening harus sama dengan KTP terverifikasi.' USING ERRCODE='42501';
  END IF;

  IF NOT EXISTS(
    SELECT 1 FROM public.professional_provider_profiles p
    JOIN public.users u ON u.id=p.user_id
    WHERE p.user_id=v_actor AND p.review_status='approved'
      AND p.is_profile_complete IS TRUE AND u.account_status::text='active'
      AND u.is_verified_18 IS TRUE
  ) THEN RAISE EXCEPTION 'Penyedia Profesional belum memenuhi syarat pencairan.' USING ERRCODE='42501'; END IF;

  PERFORM 1 FROM public.professional_provider_earnings
  WHERE provider_user_id=v_actor AND status IN ('available_for_payout','partially_paid_out')
    AND net_earning>allocated_payout_amount+paid_out_amount
  ORDER BY available_at ASC NULLS LAST,created_at ASC,id FOR UPDATE;
  SELECT coalesce(sum(net_earning-allocated_payout_amount-paid_out_amount),0)::bigint
    INTO v_available
  FROM public.professional_provider_earnings
  WHERE provider_user_id=v_actor AND status IN ('available_for_payout','partially_paid_out')
    AND net_earning>allocated_payout_amount+paid_out_amount;
  IF p_amount>v_available THEN RAISE EXCEPTION 'Saldo Profesional tidak mencukupi. Tersedia Rp%.',v_available USING ERRCODE='22023'; END IF;

  v_number:='YK'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,18));
  INSERT INTO public.payout_requests(
    payout_number,talent_id,professional_provider_user_id,beneficiary_kind,amount,
    bank_name,bank_account_number,bank_account_holder_name,idempotency_key,payout_destination_id
  ) VALUES(
    v_number,NULL,v_actor,'professional',p_amount,d.bank_name,d.bank_account_number,
    d.bank_account_holder_name,p_idempotency_key,d.id
  ) ON CONFLICT(idempotency_key) DO NOTHING RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT * INTO v_existing FROM public.payout_requests WHERE idempotency_key=p_idempotency_key FOR UPDATE;
    IF NOT FOUND OR v_existing.beneficiary_kind IS DISTINCT FROM 'professional'
      OR v_existing.professional_provider_user_id IS DISTINCT FROM v_actor
      OR v_existing.amount<>p_amount
      OR v_existing.payout_destination_id IS DISTINCT FROM d.id
      OR v_existing.bank_name IS DISTINCT FROM d.bank_name
      OR v_existing.bank_account_number IS DISTINCT FROM d.bank_account_number
      OR v_existing.bank_account_holder_name IS DISTINCT FROM d.bank_account_holder_name THEN
      RAISE EXCEPTION 'Konflik kunci idempotensi payout Profesional.' USING ERRCODE='23505';
    END IF;
    RETURN v_existing.id;
  END IF;
  RETURN v_id;
END;
$function$;

-- Keep the existing frontend RPC signature working, but route all new requests to shared payout_requests.
CREATE OR REPLACE FUNCTION public.request_professional_provider_payout(
  p_amount bigint,p_bank_name text,p_bank_account_number text,
  p_bank_account_holder_name text,p_idempotency_key uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid:=auth.uid();
  d public.professional_provider_payout_destinations%ROWTYPE;
BEGIN
  SELECT * INTO d FROM public.professional_provider_payout_destinations
  WHERE provider_user_id=v_actor AND status='verified'
  ORDER BY reviewed_at DESC,id DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rekening pencairan harus diverifikasi Finance.' USING ERRCODE='42501'; END IF;
  IF (p_bank_name IS NOT NULL AND trim(p_bank_name) IS DISTINCT FROM d.bank_name)
    OR (p_bank_account_number IS NOT NULL AND trim(p_bank_account_number) IS DISTINCT FROM d.bank_account_number)
    OR (p_bank_account_holder_name IS NOT NULL AND trim(p_bank_account_holder_name) IS DISTINCT FROM d.bank_account_holder_name) THEN
    RAISE EXCEPTION 'Data rekening harus sama dengan rekening terverifikasi Finance.' USING ERRCODE='22023';
  END IF;
  RETURN public.request_professional_payout(p_amount,p_idempotency_key);
END;
$function$;

-- Compatibility adapter: the old Admin Professional action now processes the shared payout ID.
CREATE OR REPLACE FUNCTION public.admin_process_professional_provider_payout(
  p_payout_id uuid,p_new_status text,p_rejection_reason text DEFAULT NULL,p_provider_reference text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_status public.payout_status_type;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance.' USING ERRCODE='42501';
  END IF;
  IF p_new_status='paid' THEN
    v_status:='completed_provider_confirmed'::public.payout_status_type;
  ELSIF p_new_status IN ('processing','rejected','failed') THEN
    v_status:=p_new_status::public.payout_status_type;
  ELSE
    RAISE EXCEPTION 'Status payout Profesional tidak valid.' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.payout_requests
    WHERE id=p_payout_id AND beneficiary_kind='professional') THEN
    RAISE EXCEPTION 'Payout Profesional tidak ditemukan.' USING ERRCODE='P0002';
  END IF;
  RETURN public.admin_process_payout(p_payout_id,v_status,p_rejection_reason,p_provider_reference);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_professional_provider_finance_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor uuid:=auth.uid();
  v_available bigint:=0; v_held bigint:=0; v_disputed bigint:=0; v_paid bigint:=0;
  v_pending bigint:=0; v_payouts jsonb:='[]'::jsonb;
  v_completions jsonb:='[]'::jsonb; v_deliverables jsonb:='[]'::jsonb;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.professional_provider_profiles p JOIN public.users u ON u.id=p.user_id
    WHERE p.user_id=actor AND u.account_status::text='active') THEN
    RAISE EXCEPTION 'Akun penyedia Profesional aktif tidak ditemukan.' USING ERRCODE='42501';
  END IF;
  SELECT
    coalesce(sum(CASE WHEN status IN ('available_for_payout','partially_paid_out')
      THEN net_earning-allocated_payout_amount-paid_out_amount ELSE 0 END),0)::bigint,
    coalesce(sum(CASE WHEN status='held_in_escrow' THEN net_earning-allocated_payout_amount-paid_out_amount ELSE 0 END),0)::bigint,
    coalesce(sum(CASE WHEN status IN ('disputed','disputed_hold') THEN net_earning-allocated_payout_amount-paid_out_amount ELSE 0 END),0)::bigint,
    coalesce(sum(paid_out_amount),0)::bigint
  INTO v_available,v_held,v_disputed,v_paid
  FROM public.professional_provider_earnings WHERE provider_user_id=actor;

  SELECT coalesce(sum(amount),0)::bigint INTO v_pending
  FROM public.payout_requests WHERE professional_provider_user_id=actor
    AND payout_status IN ('requested'::public.payout_status_type,'processing'::public.payout_status_type);

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',x.id,'payout_number',x.payout_number,'amount',x.amount,
    'status',CASE WHEN x.payout_status='completed_provider_confirmed'::public.payout_status_type THEN 'paid' ELSE x.payout_status::text END,
    'rejection_reason',x.rejection_reason,'created_at',x.created_at,'paid_at',x.provider_confirmed_at
  ) ORDER BY x.created_at DESC),'[]'::jsonb) INTO v_payouts
  FROM (SELECT id,payout_number,amount,payout_status,rejection_reason,created_at,provider_confirmed_at
    FROM public.payout_requests WHERE professional_provider_user_id=actor
    ORDER BY created_at DESC LIMIT 20) x;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.id,'booking_id',x.booking_id,'status',x.status,
    'submitted_at',x.submitted_at,'customer_response_deadline',x.customer_response_deadline,
    'customer_confirmed_at',x.customer_confirmed_at) ORDER BY x.submitted_at DESC),'[]'::jsonb)
  INTO v_completions
  FROM (SELECT id,booking_id,status,submitted_at,customer_response_deadline,customer_confirmed_at
    FROM public.professional_completion_requests WHERE provider_user_id=actor ORDER BY submitted_at DESC LIMIT 20) x;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.id,'booking_id',x.booking_id,'version',x.version,
    'status',x.status,'submitted_at',x.submitted_at,'customer_decision_at',x.customer_decision_at,
    'customer_feedback',x.customer_feedback,'updated_at',x.updated_at) ORDER BY x.updated_at DESC),'[]'::jsonb)
  INTO v_deliverables
  FROM (SELECT id,booking_id,version,status,submitted_at,customer_decision_at,customer_feedback,updated_at
    FROM public.professional_project_deliverables WHERE provider_user_id=actor ORDER BY updated_at DESC LIMIT 20) x;

  RETURN jsonb_build_object('available_balance',v_available,'held_balance',v_held,
    'disputed_balance',v_disputed,'paid_out_total',v_paid,'pending_payout_total',v_pending,
    'payout_requests',v_payouts,'completion_requests',v_completions,'project_deliverables',v_deliverables);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_professional_provider_payouts()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance.' USING ERRCODE='42501';
  END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC,q.id),'[]'::jsonb) INTO result
  FROM (
    SELECT r.id,r.payout_number,r.professional_provider_user_id AS provider_user_id,r.amount,
      r.bank_name,
      repeat('•',greatest(length(r.bank_account_number)-4,0))||right(r.bank_account_number,4) AS bank_account_number,
      repeat('•',greatest(length(r.bank_account_number)-4,0))||right(r.bank_account_number,4) AS bank_account_number_masked,
      r.bank_account_holder_name,
      r.payout_status,
      r.rejection_reason,r.payout_provider_ref,
      r.provider_confirmed_at AS paid_at,r.created_at,p.display_name AS provider_display_name,p.city AS provider_city
    FROM public.payout_requests r
    JOIN public.professional_provider_profiles p ON p.user_id=r.professional_provider_user_id
    WHERE r.beneficiary_kind='professional'
    ORDER BY r.created_at DESC,r.id LIMIT 100
  ) q;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_get_professional_payout_bank_details(p_payout_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance.' USING ERRCODE='42501';
  END IF;
  SELECT jsonb_build_object('bank_name',bank_name,'bank_account_number',bank_account_number,
    'bank_account_holder_name',bank_account_holder_name)
  INTO result
  FROM public.payout_requests
  WHERE id=p_payout_id AND beneficiary_kind='professional';
  IF result IS NULL THEN RAISE EXCEPTION 'Payout Profesional tidak ditemukan.' USING ERRCODE='P0002'; END IF;
  INSERT INTO public.admin_audit_logs(admin_user_id,action_type,target_table,target_id,old_data,new_data)
  VALUES(auth.uid(),'reveal_professional_payout_bank_details','payout_requests',p_payout_id::text,
    '{}'::jsonb,jsonb_build_object('bank_account_number_last4',right(result->>'bank_account_number',4)));
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_admin_payout_requested()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE label text;
BEGIN
  label:=CASE WHEN NEW.beneficiary_kind='professional' THEN 'Penyedia Profesional' ELSE 'Talent' END;
  BEGIN
    PERFORM public.notify_all_admins(
      'Permintaan Pencairan Dana Baru',
      label||' mengajukan penarikan '||NEW.payout_number||' sebesar Rp '||
        replace(to_char(NEW.amount,'FM999,999,999,999'),',','.')||'. Segera proses.',
      'payout_status'::public.notification_type,
      jsonb_build_object('payout_id',NEW.id,'payout_number',NEW.payout_number,'route','/admin')
    );
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'notify_admin_payout_requested gagal: %',SQLERRM;
  END;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_on_payout_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE recipient uuid; route text;
BEGIN
  IF NEW.payout_status IS NOT DISTINCT FROM OLD.payout_status THEN RETURN NEW; END IF;
  recipient:=CASE WHEN NEW.beneficiary_kind='professional' THEN NEW.professional_provider_user_id ELSE NEW.talent_id END;
  route:=CASE WHEN NEW.beneficiary_kind='professional' THEN '/dashboard-jasa-profesional' ELSE '/dashboard-talent' END;
  IF NEW.payout_status='completed_provider_confirmed'::public.payout_status_type THEN
    PERFORM public.create_in_app_notification(recipient,'Pencairan Dana Berhasil Ditransfer',
      'Permohonan penarikan '||NEW.payout_number||' telah berhasil ditransfer ke rekening Anda.',
      'payout_status'::public.notification_type,jsonb_build_object('payout_id',NEW.id,'route',route));
  ELSIF NEW.payout_status IN ('rejected'::public.payout_status_type,'failed'::public.payout_status_type) THEN
    PERFORM public.create_in_app_notification(recipient,'Permohonan Pencairan Dana Ditolak/Gagal',
      coalesce('Penarikan '||NEW.payout_number||' tidak dapat diproses: '||NEW.rejection_reason,
        'Penarikan '||NEW.payout_number||' gagal diproses.'),
      'payout_status'::public.notification_type,jsonb_build_object('payout_id',NEW.id,'route',route));
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_talent_payout_processing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE recipient uuid; route text; label text;
BEGIN
  BEGIN
    IF NEW.payout_status::text='processing' AND OLD.payout_status IS DISTINCT FROM NEW.payout_status THEN
      recipient:=CASE WHEN NEW.beneficiary_kind='professional' THEN NEW.professional_provider_user_id ELSE NEW.talent_id END;
      route:=CASE WHEN NEW.beneficiary_kind='professional' THEN '/dashboard-jasa-profesional' ELSE '/dashboard-talent' END;
      label:=CASE WHEN NEW.beneficiary_kind='professional' THEN 'Pencairan Profesional' ELSE 'Pencairan Talent' END;
      PERFORM public.create_in_app_notification(recipient,'Pencairan Dana Sedang Diproses',
        'Permohonan penarikan '||NEW.payout_number||' sedang diproses Admin.',
        'payout_status'::public.notification_type,jsonb_build_object('payout_id',NEW.id,'route',route,'beneficiary',label));
    END IF;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'notify_payout_processing gagal: %',SQLERRM;
  END;
  RETURN NEW;
END;
$function$;


-- Bind the verified destination snapshot to the shared payout request row.
CREATE OR REPLACE FUNCTION public.guard_shared_professional_payout_destination()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE d public.professional_provider_payout_destinations%ROWTYPE;
BEGIN
  IF NEW.beneficiary_kind <> 'professional' THEN RETURN NEW; END IF;
  IF NEW.payout_destination_id IS NULL THEN
    RAISE EXCEPTION 'Payout Profesional wajib memakai rekening terverifikasi Finance.' USING ERRCODE='23514';
  END IF;
  SELECT * INTO d
  FROM public.professional_provider_payout_destinations
  WHERE id=NEW.payout_destination_id
  FOR SHARE;
  IF NOT FOUND
    OR d.provider_user_id IS DISTINCT FROM NEW.professional_provider_user_id
    OR d.status <> 'verified'
    OR d.bank_name IS DISTINCT FROM NEW.bank_name
    OR d.bank_account_number IS DISTINCT FROM NEW.bank_account_number
    OR d.bank_account_holder_name IS DISTINCT FROM NEW.bank_account_holder_name THEN
    RAISE EXCEPTION 'Snapshot rekening tidak cocok dengan rekening terverifikasi milik penyedia.' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_shared_professional_payout_destination ON public.payout_requests;
CREATE TRIGGER trg_guard_shared_professional_payout_destination
BEFORE INSERT OR UPDATE OF payout_destination_id,professional_provider_user_id,beneficiary_kind,bank_name,bank_account_number,bank_account_holder_name
ON public.payout_requests
FOR EACH ROW EXECUTE FUNCTION public.guard_shared_professional_payout_destination();

REVOKE ALL ON FUNCTION public.request_professional_payout(bigint,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.request_professional_payout(bigint,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_get_professional_payout_bank_details(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_get_professional_payout_bank_details(uuid) TO authenticated;

COMMIT;
