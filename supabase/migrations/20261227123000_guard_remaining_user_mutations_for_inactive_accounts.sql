-- Block suspended/banned accounts from remaining end-user mutations.
-- pending_verification remains allowed by private.is_current_user_active().
CREATE OR REPLACE FUNCTION public.delete_community_comment(p_comment_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Silakan masuk untuk menghapus komentar' USING ERRCODE='42501'; END IF;
  IF NOT private.is_current_user_active() THEN RAISE EXCEPTION 'Akun tidak aktif.' USING ERRCODE='42501'; END IF;
  UPDATE public.community_comments
  SET status='removed', moderated_at=now(), moderated_by=auth.uid(),
      moderation_note=CASE WHEN author_id=auth.uid() THEN 'Dihapus oleh pemilik komentar' ELSE 'Dihapus oleh moderator Komunitas' END
  WHERE id=p_comment_id AND status='published'
    AND (author_id=auth.uid() OR private.community_can_moderate());
  IF NOT FOUND THEN RAISE EXCEPTION 'Komentar tidak ditemukan atau kamu tidak memiliki izin menghapusnya' USING ERRCODE='42501'; END IF;
END; $function$;

CREATE OR REPLACE FUNCTION public.delete_community_post(p_post_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Silakan masuk untuk menghapus postingan' USING ERRCODE='42501'; END IF;
  IF NOT private.is_current_user_active() THEN RAISE EXCEPTION 'Akun tidak aktif.' USING ERRCODE='42501'; END IF;
  UPDATE public.community_posts
  SET status='removed', moderated_at=now(), moderated_by=auth.uid(),
      moderation_note=CASE WHEN author_id=auth.uid() THEN 'Dihapus oleh pemilik postingan' ELSE 'Dihapus oleh moderator Komunitas' END,
      updated_at=now()
  WHERE id=p_post_id AND status='published'
    AND (author_id=auth.uid() OR private.community_can_moderate());
  IF NOT FOUND THEN RAISE EXCEPTION 'Postingan tidak ditemukan atau kamu tidak memiliki izin menghapusnya' USING ERRCODE='42501'; END IF;
END; $function$;

CREATE OR REPLACE FUNCTION public.decline_professional_quote_request(p_quote_request_id uuid, p_reason text DEFAULT NULL::text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET row_security TO 'off' AS $function$
DECLARE v_quote public.professional_service_quote_requests%rowtype;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000'; END IF;
  IF NOT private.is_current_user_active() THEN RAISE EXCEPTION 'Akun tidak aktif.' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_quote FROM public.professional_service_quote_requests WHERE id=p_quote_request_id AND provider_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Permintaan penawaran tidak ditemukan atau bukan ditujukan kepada akun ini.' USING ERRCODE='42501'; END IF;
  IF v_quote.status <> 'requested' THEN RAISE EXCEPTION 'Permintaan tidak lagi menunggu keputusan penyedia.' USING ERRCODE='55000'; END IF;
  UPDATE public.professional_service_quote_requests SET status='declined',updated_at=now() WHERE id=p_quote_request_id;
  INSERT INTO public.professional_service_quote_events(quote_request_id,actor_id,event_type,event_data)
  VALUES(p_quote_request_id,auth.uid(),'declined',jsonb_build_object('reason',nullif(trim(coalesce(p_reason,'')),'')));
  RETURN jsonb_build_object('success',true,'status','declined');
END; $function$;

CREATE OR REPLACE FUNCTION public.request_talent_display_name(p_requested_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_old TEXT; v_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT private.is_current_user_active() THEN RAISE EXCEPTION 'Akun tidak aktif.' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.role='talent'::public.user_role_type) THEN RAISE EXCEPTION 'Hanya akun Talent yang dapat mengajukan perubahan nama'; END IF;
  IF char_length(trim(COALESCE(p_requested_name,''))) NOT BETWEEN 2 AND 60 THEN RAISE EXCEPTION 'Nama tampilan harus 2–60 karakter'; END IF;
  SELECT tp.display_name INTO v_old FROM public.talent_profiles tp WHERE tp.id=auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Profil Talent tidak ditemukan'; END IF;
  IF trim(p_requested_name)=COALESCE(v_old,'') THEN RAISE EXCEPTION 'Nama tampilan sama dengan nama saat ini'; END IF;
  IF EXISTS (SELECT 1 FROM public.talent_identity_change_requests r WHERE r.talent_id=auth.uid() AND r.field_name='display_name' AND r.status='pending') THEN RAISE EXCEPTION 'Masih ada permintaan perubahan nama yang menunggu Admin'; END IF;
  INSERT INTO public.talent_identity_change_requests(talent_id,field_name,old_value,requested_value)
  VALUES(auth.uid(),'display_name',v_old,trim(p_requested_name)) RETURNING id INTO v_id;
  RETURN v_id;
END; $function$;

CREATE OR REPLACE FUNCTION public.request_talent_service(p_activity_category_id character varying, p_custom_rate_override bigint DEFAULT NULL::bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_existing public.talent_services%ROWTYPE; v_id UUID; v_old_status TEXT:='new';
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT private.is_current_user_active() THEN RAISE EXCEPTION 'Akun tidak aktif.' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.role='talent'::public.user_role_type) THEN RAISE EXCEPTION 'Hanya akun Talent yang dapat mengajukan layanan'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.talent_profiles tp WHERE tp.id=auth.uid()) THEN RAISE EXCEPTION 'Profil Talent belum tersedia'; END IF;
  IF p_activity_category_id IS NULL OR trim(p_activity_category_id)='' THEN RAISE EXCEPTION 'Kategori layanan wajib dipilih'; END IF;
  IF p_custom_rate_override IS NOT NULL AND p_custom_rate_override<50000 THEN RAISE EXCEPTION 'Tarif khusus minimal Rp50.000'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.activity_categories ac WHERE ac.id=p_activity_category_id AND ac.is_active=TRUE) THEN RAISE EXCEPTION 'Kategori layanan tidak tersedia'; END IF;
  SELECT * INTO v_existing FROM public.talent_services WHERE talent_id=auth.uid() AND activity_category_id=p_activity_category_id FOR UPDATE;
  IF FOUND THEN
    v_old_status:=v_existing.approval_status;
    IF v_existing.approval_status<>'rejected' THEN RAISE EXCEPTION 'Layanan ini sudah diajukan, tersedia, atau dinonaktifkan Admin'; END IF;
    UPDATE public.talent_services SET approval_status='pending',is_active=TRUE,custom_rate_override=p_custom_rate_override,review_note=NULL,reviewed_by=NULL,reviewed_at=NULL,updated_at=now() WHERE id=v_existing.id RETURNING id INTO v_id;
  ELSE
    INSERT INTO public.talent_services(talent_id,activity_category_id,custom_rate_override,approval_status,is_active)
    VALUES(auth.uid(),p_activity_category_id,p_custom_rate_override,'pending',TRUE) RETURNING id INTO v_id;
  END IF;
  INSERT INTO public.talent_service_change_log(talent_service_id,talent_id,changed_by,change_type,old_value,new_value)
  VALUES(v_id,auth.uid(),auth.uid(),'submitted',jsonb_build_object('approval_status',v_old_status),jsonb_build_object('approval_status','pending','activity_category_id',p_activity_category_id));
  RETURN v_id;
END; $function$;

CREATE OR REPLACE FUNCTION public.request_talent_service_custom(p_activity_category_id character varying, p_custom_title character varying, p_custom_description character varying, p_custom_rate_override bigint DEFAULT NULL::bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT private.is_current_user_active() THEN RAISE EXCEPTION 'Akun tidak aktif.' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.role='talent'::public.user_role_type) THEN RAISE EXCEPTION 'Hanya akun Talent yang dapat mengajukan layanan'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.talent_profiles tp WHERE tp.id=auth.uid()) THEN RAISE EXCEPTION 'Profil Talent belum tersedia'; END IF;
  IF p_activity_category_id IS NULL OR trim(p_activity_category_id)='' THEN RAISE EXCEPTION 'Kategori layanan wajib dipilih'; END IF;
  IF char_length(trim(COALESCE(p_custom_title,''))) NOT BETWEEN 3 AND 80 THEN RAISE EXCEPTION 'Nama layanan harus 3–80 karakter'; END IF;
  IF char_length(trim(COALESCE(p_custom_description,''))) NOT BETWEEN 10 AND 500 THEN RAISE EXCEPTION 'Deskripsi layanan harus 10–500 karakter'; END IF;
  IF p_custom_rate_override IS NOT NULL THEN RAISE EXCEPTION 'Tarif layanan mengikuti satu tarif per jam pada profil Talent'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.activity_categories ac WHERE ac.id=p_activity_category_id AND ac.is_active=TRUE) THEN RAISE EXCEPTION 'Kategori layanan tidak tersedia'; END IF;
  INSERT INTO public.talent_services(talent_id,activity_category_id,custom_title,custom_description,custom_rate_override,approval_status,is_active)
  VALUES(auth.uid(),p_activity_category_id,trim(p_custom_title),trim(p_custom_description),NULL,'pending',TRUE) RETURNING id INTO v_id;
  INSERT INTO public.talent_service_change_log(talent_service_id,talent_id,changed_by,change_type,old_value,new_value)
  VALUES(v_id,auth.uid(),auth.uid(),'submitted',jsonb_build_object('approval_status','new'),
    jsonb_build_object('approval_status','pending','activity_category_id',p_activity_category_id,'custom_title',trim(p_custom_title),'custom_description',trim(p_custom_description)));
  RETURN v_id;
END; $function$;
