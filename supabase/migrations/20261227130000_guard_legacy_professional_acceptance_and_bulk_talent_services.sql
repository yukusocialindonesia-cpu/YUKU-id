CREATE OR REPLACE FUNCTION public.customer_decide_professional_project_deliverable(p_deliverable_id uuid, p_decision text, p_feedback text DEFAULT NULL::text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_deliverable public.professional_project_deliverables%ROWTYPE;
  v_new_status text;
  v_event text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000'; END IF;
  IF NOT private.is_current_user_active() THEN RAISE EXCEPTION 'Akun tidak aktif.' USING ERRCODE='42501'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('request_revision','accept')
     OR (p_decision='request_revision' AND char_length(trim(coalesce(p_feedback,''))) NOT BETWEEN 5 AND 2000)
     OR char_length(trim(coalesce(p_feedback,'')))>2000 THEN
    RAISE EXCEPTION 'Keputusan atau catatan revisi tidak valid.' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_deliverable FROM public.professional_project_deliverables WHERE id=p_deliverable_id FOR UPDATE;
  IF NOT FOUND OR v_deliverable.customer_user_id<>v_actor THEN RAISE EXCEPTION 'Hasil proyek tidak ditemukan.' USING ERRCODE='42501'; END IF;
  IF v_deliverable.status<>'submitted' THEN RAISE EXCEPTION 'Hasil proyek ini tidak sedang menunggu keputusan Customer.' USING ERRCODE='55000'; END IF;
  IF p_decision='accept' THEN v_new_status:='customer_accepted_pending_finance'; v_event:='accepted';
  ELSE v_new_status:='revision_requested'; v_event:='revision_requested'; END IF;
  UPDATE public.professional_project_deliverables SET status=v_new_status,customer_decision_at=now(),customer_feedback=nullif(trim(coalesce(p_feedback,'')),''),updated_at=now() WHERE id=p_deliverable_id;
  INSERT INTO public.professional_project_deliverable_events(deliverable_id,booking_id,actor_user_id,event_type,version,note,evidence_urls)
  VALUES(p_deliverable_id,v_deliverable.booking_id,v_actor,v_event,v_deliverable.version,nullif(trim(coalesce(p_feedback,'')),''),v_deliverable.evidence_urls);
  IF p_decision='accept' THEN
    IF EXISTS(SELECT 1 FROM public.professional_completion_requests r WHERE r.booking_id=v_deliverable.booking_id AND r.status NOT IN ('admin_rejected','withdrawn')) THEN
      RAISE EXCEPTION 'Kasus penyelesaian aktif sudah ada untuk proyek ini.' USING ERRCODE='55000';
    END IF;
    INSERT INTO public.professional_completion_requests(booking_id,provider_user_id,customer_user_id,provider_note,evidence_urls,customer_confirmed_at,status)
    VALUES(v_deliverable.booking_id,v_deliverable.provider_user_id,v_deliverable.customer_user_id,v_deliverable.delivery_note,v_deliverable.evidence_urls,now(),'customer_confirmed_pending_finance');
  END IF;
  INSERT INTO public.booking_status_history(booking_id,previous_status,new_status,changed_by_user_id,notes,actor_type)
  VALUES(v_deliverable.booking_id,'in_progress','in_progress',v_actor,
    CASE WHEN p_decision='accept' THEN 'Customer menerima hasil proyek Profesional; masuk antrean Finance. Dana tetap ditahan.'
    ELSE 'Customer meminta revisi hasil proyek Profesional. Dana tetap ditahan.' END,'user');
  RETURN v_new_status;
END; $function$;

CREATE OR REPLACE FUNCTION public.request_talent_services(p_activity_category_ids character varying[], p_custom_rate_override bigint DEFAULT NULL::bigint)
RETURNS uuid[] LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE
  v_category_id VARCHAR(50);
  v_existing public.talent_services%ROWTYPE;
  v_ids UUID[] := ARRAY[]::UUID[];
  v_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT private.is_current_user_active() THEN RAISE EXCEPTION 'Akun tidak aktif.' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.role='talent'::public.user_role_type) THEN RAISE EXCEPTION 'Hanya akun Talent yang dapat mengajukan layanan'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.talent_profiles tp WHERE tp.id=auth.uid()) THEN RAISE EXCEPTION 'Profil Talent belum tersedia'; END IF;
  IF p_activity_category_ids IS NULL OR cardinality(p_activity_category_ids)=0 THEN RAISE EXCEPTION 'Pilih minimal satu layanan'; END IF;
  IF cardinality(p_activity_category_ids)>30 THEN RAISE EXCEPTION 'Jumlah layanan melebihi batas'; END IF;
  IF (SELECT count(*) FROM unnest(p_activity_category_ids))<>(SELECT count(DISTINCT category_id) FROM unnest(p_activity_category_ids) AS x(category_id)) THEN RAISE EXCEPTION 'Daftar layanan mengandung kategori duplikat'; END IF;
  IF p_custom_rate_override IS NOT NULL AND p_custom_rate_override<50000 THEN RAISE EXCEPTION 'Tarif khusus minimal Rp50.000'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':talent_services',0));
  FOREACH v_category_id IN ARRAY p_activity_category_ids LOOP
    IF v_category_id IS NULL OR trim(v_category_id)='' THEN RAISE EXCEPTION 'Kategori layanan wajib dipilih'; END IF;
    IF NOT EXISTS(SELECT 1 FROM public.activity_categories ac WHERE ac.id=v_category_id AND ac.is_active IS TRUE) THEN RAISE EXCEPTION 'Kategori layanan tidak tersedia'; END IF;
    SELECT ts.* INTO v_existing FROM public.talent_services ts WHERE ts.talent_id=auth.uid() AND ts.activity_category_id=v_category_id FOR UPDATE;
    IF FOUND THEN
      IF v_existing.approval_status='rejected' THEN v_id:=public.request_talent_service(v_category_id,p_custom_rate_override);
      ELSE v_id:=v_existing.id; END IF;
    ELSE v_id:=public.request_talent_service(v_category_id,p_custom_rate_override);
    END IF;
    v_ids:=array_append(v_ids,v_id);
  END LOOP;
  RETURN v_ids;
END; $function$;
