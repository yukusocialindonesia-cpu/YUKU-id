-- Complete the project-order handoff lifecycle without routing through Activity bookings.
-- Customer acceptance is only a Finance-review gate; only Finance can release held earnings.
BEGIN;

ALTER TABLE public.professional_project_orders
  ADD COLUMN IF NOT EXISTS customer_response_deadline timestamptz;

ALTER TABLE public.professional_project_orders
  DROP CONSTRAINT IF EXISTS professional_project_orders_status_check;
ALTER TABLE public.professional_project_orders
  ADD CONSTRAINT professional_project_orders_status_check
  CHECK (status IN (
    'awaiting_payment_activation','payment_pending','in_progress',
    'customer_review','admin_review_required','completion_review',
    'disputed_hold','completed','cancelled','refunded'
  ));

ALTER TABLE public.professional_project_order_payments
  DROP CONSTRAINT IF EXISTS professional_project_order_payments_status_check;
ALTER TABLE public.professional_project_order_payments
  ADD CONSTRAINT professional_project_order_payments_status_check
  CHECK (status IN (
    'awaiting_proof','pending_review','settled_held','released_to_provider',
    'rejected','refund_review','refunded','disputed_hold'
  ));

CREATE TABLE IF NOT EXISTS public.professional_project_order_deliverables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_order_id uuid NOT NULL REFERENCES public.professional_project_orders(id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  provider_note text NOT NULL CHECK (length(trim(provider_note)) BETWEEN 10 AND 4000),
  evidence_paths text[] NOT NULL DEFAULT ARRAY[]::text[],
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted','revision_requested','accepted')),
  customer_feedback text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  customer_decided_at timestamptz,
  UNIQUE(project_order_id,version)
);

CREATE INDEX IF NOT EXISTS professional_project_order_deliverables_latest_idx
  ON public.professional_project_order_deliverables(project_order_id,version DESC);

CREATE TABLE IF NOT EXISTS public.professional_project_order_deliverable_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_order_id uuid NOT NULL REFERENCES public.professional_project_orders(id) ON DELETE RESTRICT,
  deliverable_id uuid REFERENCES public.professional_project_order_deliverables(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN (
    'deliverable_submitted','revision_requested','deliverable_accepted',
    'customer_timeout_routed','finance_released','finance_held'
  )),
  note text,
  event_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS professional_project_order_deliverable_events_order_idx
  ON public.professional_project_order_deliverable_events(project_order_id,created_at);

ALTER TABLE public.professional_project_order_deliverables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional_project_order_deliverable_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_project_order_deliverables,
  public.professional_project_order_deliverable_events FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.professional_project_order_deliverables,
  public.professional_project_order_deliverable_events TO service_role;

INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES (
  'professional-project-deliverables',
  'professional-project-deliverables',
  false, 20971520,
  ARRAY['image/jpeg','image/png','image/webp','application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET public=false,file_size_limit=20971520,
    allowed_mime_types=ARRAY['image/jpeg','image/png','image/webp','application/pdf'];

CREATE OR REPLACE FUNCTION public.can_upload_professional_project_deliverable(p_order_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path=''
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.account_status::text='active')
    AND EXISTS (
      SELECT 1 FROM public.professional_project_orders o
      WHERE o.id=p_order_id
        AND o.provider_id=auth.uid()
        AND o.status='in_progress'
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_read_professional_project_deliverable(p_order_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path=''
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.account_status::text='active')
    AND (
      EXISTS (
        SELECT 1 FROM public.professional_project_orders o
        WHERE o.id=p_order_id
          AND (o.customer_id=auth.uid() OR o.provider_id=auth.uid())
      )
      OR public.has_admin_permission('finance')
    );
$function$;

REVOKE ALL ON FUNCTION public.can_upload_professional_project_deliverable(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_upload_professional_project_deliverable(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.can_read_professional_project_deliverable(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_read_professional_project_deliverable(uuid) TO authenticated;

DROP POLICY IF EXISTS professional_project_deliverables_provider_insert ON storage.objects;
CREATE POLICY professional_project_deliverables_provider_insert
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id='professional-project-deliverables'
  AND (storage.foldername(name))[1]=auth.uid()::text
  AND (storage.foldername(name))[2] IS NOT NULL
  AND public.can_upload_professional_project_deliverable(
    ((storage.foldername(name))[2])::uuid
  )
);

DROP POLICY IF EXISTS professional_project_deliverables_party_finance_read ON storage.objects;
CREATE POLICY professional_project_deliverables_party_finance_read
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id='professional-project-deliverables'
  AND (
    (storage.foldername(name))[1]=auth.uid()::text
    OR (
      (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND public.can_read_professional_project_deliverable(
        ((storage.foldername(name))[2])::uuid
      )
    )
  )
);

CREATE OR REPLACE FUNCTION public.submit_professional_project_order_deliverable(
  p_project_order_id uuid,
  p_provider_note text,
  p_evidence_paths text[] DEFAULT ARRAY[]::text[]
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  v_order public.professional_project_orders%ROWTYPE;
  v_payment public.professional_project_order_payments%ROWTYPE;
  v_earning public.professional_provider_earnings%ROWTYPE;
  v_latest public.professional_project_order_deliverables%ROWTYPE;
  v_version integer;
  v_deliverable_id uuid;
  v_path text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.account_status::text='active') THEN
    RAISE EXCEPTION 'Akun penyedia tidak aktif.' USING ERRCODE='42501';
  END IF;
  IF length(trim(coalesce(p_provider_note,''))) NOT BETWEEN 10 AND 4000
     OR coalesce(array_length(p_evidence_paths,1),0)>10 THEN
    RAISE EXCEPTION 'Ringkasan hasil atau jumlah bukti tidak valid.' USING ERRCODE='22023';
  END IF;

  SELECT * INTO v_order FROM public.professional_project_orders
  WHERE id=p_project_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.provider_id<>auth.uid() THEN
    RAISE EXCEPTION 'Pesanan proyek tidak ditemukan.' USING ERRCODE='42501';
  END IF;
  IF v_order.status NOT IN ('in_progress') THEN
    RAISE EXCEPTION 'Pesanan belum dapat menerima hasil atau sedang menunggu keputusan Customer/Admin.' USING ERRCODE='55000';
  END IF;

  SELECT * INTO v_payment FROM public.professional_project_order_payments
  WHERE project_order_id=v_order.id FOR UPDATE;
  SELECT * INTO v_earning FROM public.professional_provider_earnings
  WHERE project_order_id=v_order.id FOR UPDATE;
  IF v_payment.id IS NULL OR v_earning.id IS NULL
     OR v_payment.status<>'settled_held'
     OR v_earning.status NOT IN ('held_in_escrow','disputed') THEN
    RAISE EXCEPTION 'Dana proyek tidak berada dalam status escrow yang benar.' USING ERRCODE='55000';
  END IF;

  FOR v_path IN SELECT unnest(coalesce(p_evidence_paths,ARRAY[]::text[])) LOOP
    IF v_path !~ ('^'||auth.uid()::text||'/'||v_order.id::text||'/[A-Za-z0-9][A-Za-z0-9._/-]{0,900}$')
       OR v_path ~ '(^|/)\.\.(/|$)'
       OR v_path ~ '//'
       OR NOT EXISTS (
         SELECT 1 FROM storage.objects s
         WHERE s.bucket_id='professional-project-deliverables' AND s.name=v_path
       ) THEN
      RAISE EXCEPTION 'Bukti hasil proyek tidak valid atau bukan milik penyedia.' USING ERRCODE='22023';
    END IF;
  END LOOP;

  SELECT * INTO v_latest FROM public.professional_project_order_deliverables
  WHERE project_order_id=v_order.id ORDER BY version DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    v_version:=1;
  ELSE
    IF v_latest.status<>'revision_requested' THEN
      RAISE EXCEPTION 'Hasil terakhir belum meminta revisi.' USING ERRCODE='55000';
    END IF;
    IF v_latest.version>v_order.included_revisions THEN
      RAISE EXCEPTION 'Batas revisi yang disepakati telah habis.' USING ERRCODE='55000';
    END IF;
    v_version:=v_latest.version+1;
  END IF;

  INSERT INTO public.professional_project_order_deliverables
    (project_order_id,version,provider_note,evidence_paths)
  VALUES (v_order.id,v_version,trim(p_provider_note),coalesce(p_evidence_paths,ARRAY[]::text[]))
  RETURNING id INTO v_deliverable_id;

  UPDATE public.professional_project_orders
  SET status='customer_review',customer_response_deadline=now()+interval '24 hours',updated_at=now()
  WHERE id=v_order.id;

  INSERT INTO public.professional_project_order_deliverable_events
    (project_order_id,deliverable_id,actor_user_id,event_type,event_data)
  VALUES (v_order.id,v_deliverable_id,auth.uid(),'deliverable_submitted',
    jsonb_build_object('version',v_version,'evidence_count',coalesce(array_length(p_evidence_paths,1),0)));

  RETURN jsonb_build_object('success',true,'deliverable_id',v_deliverable_id,
    'version',v_version,'customer_response_deadline',now()+interval '24 hours');
END;
$function$;

CREATE OR REPLACE FUNCTION public.customer_decide_professional_project_order_deliverable(
  p_deliverable_id uuid,
  p_decision text,
  p_feedback text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  v_deliverable public.professional_project_order_deliverables%ROWTYPE;
  v_order public.professional_project_orders%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.account_status::text='active') THEN
    RAISE EXCEPTION 'Akun Customer tidak aktif.' USING ERRCODE='42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('accept','request_revision')
     OR length(trim(coalesce(p_feedback,'')))>2000
     OR (p_decision='request_revision' AND length(trim(coalesce(p_feedback,'')))<5) THEN
    RAISE EXCEPTION 'Keputusan atau catatan revisi tidak valid.' USING ERRCODE='22023';
  END IF;

  SELECT * INTO v_deliverable FROM public.professional_project_order_deliverables
  WHERE id=p_deliverable_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hasil proyek tidak ditemukan.' USING ERRCODE='P0002';
  END IF;
  SELECT * INTO v_order FROM public.professional_project_orders
  WHERE id=v_deliverable.project_order_id FOR UPDATE;
  IF v_order.customer_id<>auth.uid() THEN
    RAISE EXCEPTION 'Hanya Customer pemesan yang dapat menilai hasil.' USING ERRCODE='42501';
  END IF;
  IF v_order.status<>'customer_review'
     OR v_order.customer_response_deadline IS NULL
     OR v_order.customer_response_deadline<now()
     OR v_deliverable.status<>'submitted' THEN
    RAISE EXCEPTION 'Masa respons telah berakhir atau hasil tidak sedang menunggu keputusan.' USING ERRCODE='55000';
  END IF;

  IF p_decision='request_revision' THEN
    IF v_deliverable.version>v_order.included_revisions THEN
      RAISE EXCEPTION 'Jatah revisi sesuai kesepakatan telah habis.' USING ERRCODE='55000';
    END IF;
    UPDATE public.professional_project_order_deliverables
    SET status='revision_requested',customer_feedback=trim(p_feedback),customer_decided_at=now()
    WHERE id=p_deliverable_id;
    UPDATE public.professional_project_orders
    SET status='in_progress',customer_response_deadline=NULL,updated_at=now()
    WHERE id=v_order.id;
    INSERT INTO public.professional_project_order_deliverable_events
      (project_order_id,deliverable_id,actor_user_id,event_type,note)
    VALUES (v_order.id,p_deliverable_id,auth.uid(),'revision_requested',trim(p_feedback));
  ELSE
    UPDATE public.professional_project_order_deliverables
    SET status='accepted',customer_feedback=nullif(trim(coalesce(p_feedback,'')),''),customer_decided_at=now()
    WHERE id=p_deliverable_id;
    UPDATE public.professional_project_orders
    SET status='completion_review',customer_response_deadline=NULL,updated_at=now()
    WHERE id=v_order.id;
    INSERT INTO public.professional_project_order_deliverable_events
      (project_order_id,deliverable_id,actor_user_id,event_type,note)
    VALUES (v_order.id,p_deliverable_id,auth.uid(),'deliverable_accepted',nullif(trim(coalesce(p_feedback,'')),''));
  END IF;
  RETURN TRUE;
END;
$function$;

CREATE OR REPLACE FUNCTION public.route_overdue_professional_project_order_reviews()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE v_count integer;
BEGIN
  WITH overdue AS (
    UPDATE public.professional_project_orders
    SET status='admin_review_required',customer_response_deadline=NULL,updated_at=now()
    WHERE status='customer_review'
      AND customer_response_deadline IS NOT NULL
      AND customer_response_deadline<=now()
    RETURNING id
  )
  INSERT INTO public.professional_project_order_deliverable_events
    (project_order_id,event_type,note,event_data)
  SELECT id,'customer_timeout_routed',
    'Customer tidak merespons dalam 24 jam; dana tetap ditahan dan kasus diarahkan ke Admin/Support.',
    jsonb_build_object('routed_at',now())
  FROM overdue;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_professional_project_order_completion(
  p_project_order_id uuid,
  p_decision text,
  p_admin_note text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  v_order public.professional_project_orders%ROWTYPE;
  v_payment public.professional_project_order_payments%ROWTYPE;
  v_earning public.professional_provider_earnings%ROWTYPE;
  v_latest public.professional_project_order_deliverables%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat memutuskan escrow proyek.' USING ERRCODE='42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('release','hold')
     OR length(trim(coalesce(p_admin_note,'')))<5
     OR length(trim(p_admin_note))>2000 THEN
    RAISE EXCEPTION 'Keputusan Finance atau catatan tidak valid.' USING ERRCODE='22023';
  END IF;

  SELECT * INTO v_order FROM public.professional_project_orders
  WHERE id=p_project_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status NOT IN ('completion_review','admin_review_required') THEN
    RAISE EXCEPTION 'Pesanan proyek belum masuk pemeriksaan Finance.' USING ERRCODE='55000';
  END IF;
  SELECT * INTO v_payment FROM public.professional_project_order_payments
  WHERE project_order_id=v_order.id FOR UPDATE;
  SELECT * INTO v_earning FROM public.professional_provider_earnings
  WHERE project_order_id=v_order.id FOR UPDATE;
  IF v_payment.id IS NULL OR v_earning.id IS NULL
     OR v_payment.status<>'settled_held'
     OR v_earning.status<>'held_in_escrow' THEN
    RAISE EXCEPTION 'Pembayaran atau saldo proyek tidak berada dalam status ditahan.' USING ERRCODE='55000';
  END IF;

  SELECT * INTO v_latest FROM public.professional_project_order_deliverables
  WHERE project_order_id=v_order.id ORDER BY version DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Belum ada hasil proyek yang dapat diperiksa.' USING ERRCODE='55000';
  END IF;
  IF v_order.status='completion_review' AND v_latest.status<>'accepted' THEN
    RAISE EXCEPTION 'Persetujuan Customer tidak ditemukan.' USING ERRCODE='55000';
  END IF;

  IF p_decision='release' THEN
    UPDATE public.professional_provider_earnings
    SET status='available_for_payout',available_at=now()
    WHERE id=v_earning.id AND status='held_in_escrow';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Saldo tidak dapat dilepas dari escrow.' USING ERRCODE='23514';
    END IF;
    UPDATE public.professional_project_order_payments
    SET status='released_to_provider',updated_at=now()
    WHERE id=v_payment.id AND status='settled_held';
    UPDATE public.professional_project_orders
    SET status='completed',updated_at=now()
    WHERE id=v_order.id;
    INSERT INTO public.professional_project_order_deliverable_events
      (project_order_id,deliverable_id,actor_user_id,event_type,note,event_data)
    VALUES (v_order.id,v_latest.id,auth.uid(),'finance_released',trim(p_admin_note),
      jsonb_build_object('earning_id',v_earning.id,'available_at',now()));
  ELSE
    UPDATE public.professional_provider_earnings
    SET status='disputed',status_before_dispute='held_in_escrow'
    WHERE id=v_earning.id AND status='held_in_escrow';
    UPDATE public.professional_project_order_payments
    SET status='disputed_hold',updated_at=now()
    WHERE id=v_payment.id AND status='settled_held';
    UPDATE public.professional_project_orders
    SET status='disputed_hold',updated_at=now()
    WHERE id=v_order.id;
    INSERT INTO public.professional_project_order_deliverable_events
      (project_order_id,deliverable_id,actor_user_id,event_type,note)
    VALUES (v_order.id,v_latest.id,auth.uid(),'finance_held',trim(p_admin_note));
  END IF;
  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_professional_project_order_deliverable(uuid,text,text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.submit_professional_project_order_deliverable(uuid,text,text[]) TO authenticated;
REVOKE ALL ON FUNCTION public.customer_decide_professional_project_order_deliverable(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.customer_decide_professional_project_order_deliverable(uuid,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.route_overdue_professional_project_order_reviews() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.route_overdue_professional_project_order_reviews() TO service_role;
REVOKE ALL ON FUNCTION public.admin_review_professional_project_order_completion(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_review_professional_project_order_completion(uuid,text,text) TO authenticated;

DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname='pg_cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job WHERE jobname='professional-project-order-overdue-router';
    PERFORM cron.schedule(
      'professional-project-order-overdue-router',
      '*/5 * * * *',
      'SELECT public.route_overdue_professional_project_order_reviews();'
    );
  END IF;
END;
$cron$;

COMMENT ON FUNCTION public.admin_review_professional_project_order_completion(uuid,text,text) IS
  'Finance-only project escrow decision. Customer acceptance and timeout routing never release funds; Finance release moves the held Professional ledger row to available_for_payout.';



-- Client read model: expose only the caller's own project orders and safe payment
-- status. The underlying financial tables remain inaccessible to client roles.
CREATE OR REPLACE FUNCTION public.get_my_professional_project_orders()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.account_status::text='active') THEN
    RAISE EXCEPTION 'Akun tidak aktif.' USING ERRCODE='42501';
  END IF;

  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id',o.id,
      'customer_id',o.customer_id,
      'provider_id',o.provider_id,
      'customer_brief',o.customer_brief,
      'agreed_amount',o.agreed_amount,
      'project_deliverables',o.project_deliverables,
      'included_revisions',o.included_revisions,
      'acceptance_criteria',o.acceptance_criteria,
      'status',o.status,
      'customer_response_deadline',o.customer_response_deadline,
      'created_at',o.created_at,
      'payment',CASE WHEN p.id IS NULL THEN NULL ELSE jsonb_build_object(
        'id',p.id,'status',p.status,'amount',p.amount,
        'proof_storage_path',CASE WHEN o.customer_id=auth.uid() THEN p.proof_storage_path ELSE NULL END,
        'admin_note',CASE WHEN o.customer_id=auth.uid() AND p.status='rejected' THEN p.admin_note ELSE NULL END
      ) END,
      'latest_deliverable',(
        SELECT jsonb_build_object(
          'id',d.id,'version',d.version,'provider_note',d.provider_note,
          'evidence_paths',d.evidence_paths,'status',d.status,
          'customer_feedback',d.customer_feedback,'submitted_at',d.submitted_at
        )
        FROM public.professional_project_order_deliverables d
        WHERE d.project_order_id=o.id
        ORDER BY d.version DESC LIMIT 1
      )
    ) ORDER BY o.created_at DESC
  ),'[]'::jsonb)
  INTO v_result
  FROM public.professional_project_orders o
  LEFT JOIN public.professional_project_order_payments p ON p.project_order_id=o.id
  WHERE o.customer_id=auth.uid() OR o.provider_id=auth.uid();

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_professional_project_order_payments()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance.' USING ERRCODE='42501';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'payment_id',p.id,'project_order_id',o.id,
    'customer_user_id',p.customer_user_id,'provider_user_id',p.provider_user_id,
    'amount',p.amount,'status',p.status,'proof_storage_path',p.proof_storage_path,
    'transfer_reference',p.transfer_reference,'customer_message',p.customer_message,
    'submitted_at',p.submitted_at,'reviewed_at',p.reviewed_at,
    'admin_note',p.admin_note,'customer_brief',o.customer_brief,
    'created_at',p.created_at
  ) ORDER BY p.created_at DESC),'[]'::jsonb)
  INTO v_result
  FROM public.professional_project_order_payments p
  JOIN public.professional_project_orders o ON o.id=p.project_order_id
  WHERE p.status='pending_review';
  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_professional_project_orders() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_professional_project_orders() TO authenticated;
REVOKE ALL ON FUNCTION public.admin_list_professional_project_order_payments() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_list_professional_project_order_payments() TO authenticated;


CREATE OR REPLACE FUNCTION public.admin_list_professional_project_order_completions()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance.' USING ERRCODE='42501';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'project_order_id',o.id,'customer_user_id',o.customer_id,'provider_user_id',o.provider_id,
    'customer_brief',o.customer_brief,'agreed_amount',o.agreed_amount,
    'status',o.status,'customer_response_deadline',o.customer_response_deadline,
    'latest_deliverable',(
      SELECT jsonb_build_object('id',d.id,'version',d.version,'provider_note',d.provider_note,
        'evidence_paths',d.evidence_paths,'status',d.status,'customer_feedback',d.customer_feedback)
      FROM public.professional_project_order_deliverables d
      WHERE d.project_order_id=o.id ORDER BY d.version DESC LIMIT 1
    )
  ) ORDER BY o.updated_at),'[]'::jsonb)
  INTO v_result
  FROM public.professional_project_orders o
  WHERE o.status IN ('completion_review','admin_review_required','disputed_hold');
  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_list_professional_project_order_completions() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_list_professional_project_order_completions() TO authenticated;

COMMIT;
