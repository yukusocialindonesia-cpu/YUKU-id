CREATE OR REPLACE FUNCTION public.review_talent_service(
  p_service_id uuid,
  p_decision text,
  p_note text DEFAULT NULL::text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_row public.talent_services%ROWTYPE;
BEGIN
  IF NOT public.has_admin_permission('talent') THEN
    RAISE EXCEPTION 'Admin only';
  END IF;

  IF p_decision IS NULL OR p_decision NOT IN ('approved','rejected','disabled_by_admin') THEN
    RAISE EXCEPTION 'Keputusan tidak valid';
  END IF;

  SELECT * INTO v_row
  FROM public.talent_services
  WHERE id = p_service_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengajuan layanan tidak ditemukan';
  END IF;

  IF p_decision IN ('approved','rejected')
     AND v_row.approval_status NOT IN ('pending','disabled_by_admin','rejected') THEN
    RAISE EXCEPTION 'Layanan tidak berada pada status yang dapat ditinjau';
  END IF;

  IF p_decision = 'disabled_by_admin'
     AND v_row.approval_status <> 'approved' THEN
    RAISE EXCEPTION 'Hanya layanan yang disetujui yang dapat dinonaktifkan Admin';
  END IF;

  IF p_decision = 'approved'
     AND NOT private.is_talent_profile_publicly_visible(v_row.talent_id) THEN
    RAISE EXCEPTION 'Talent belum lolos verifikasi identitas dan persetujuan profil. Selesaikan Verifikasi Talent terlebih dahulu.';
  END IF;

  UPDATE public.talent_services
  SET approval_status = p_decision,
      is_active = (p_decision = 'approved'),
      reviewed_by = auth.uid(),
      reviewed_at = NOW(),
      review_note = NULLIF(trim(COALESCE(p_note, '')), ''),
      updated_at = NOW()
  WHERE id = p_service_id;

  INSERT INTO public.talent_service_change_log(
    talent_service_id, talent_id, changed_by, change_type, old_value, new_value
  ) VALUES (
    v_row.id, v_row.talent_id, auth.uid(), p_decision,
    jsonb_build_object('approval_status', v_row.approval_status, 'is_active', v_row.is_active),
    jsonb_build_object('approval_status', p_decision, 'is_active', (p_decision = 'approved'), 'note', p_note)
  );
END;
$function$;
