-- Prevent unauthorised callers from probing user existence through admin_review_ktp.
-- Check for either KTP-review capability before reading/locking the target user.
CREATE OR REPLACE FUNCTION public.admin_review_ktp(
  p_user_id uuid,
  p_decision public.ktp_status_type,
  p_reason text DEFAULT NULL::text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_current_status public.ktp_status_type;
  v_target_role public.user_role_type;
  v_old_account_status public.account_status_type;
  v_new_account_status public.account_status_type;
  v_old_is_verified_18 boolean;
  v_new_is_verified_18 boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  -- A caller without either KTP-review permission must receive the same
  -- denial regardless of whether p_user_id exists. Do not lock/read target
  -- users before this coarse-grained capability check.
  IF NOT (
    public.has_admin_permission('talent')
    OR public.has_admin_permission('support')
  ) THEN
    RAISE EXCEPTION 'Akses ditolak: izin Talent atau Support diperlukan untuk pemeriksaan KTP.'
      USING ERRCODE = '42501';
  END IF;

  SELECT u.role, u.account_status, u.is_verified_18
    INTO v_target_role, v_old_account_status, v_old_is_verified_18
  FROM public.users u
  WHERE u.id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengguna tidak ditemukan.';
  END IF;

  -- Keep role-specific least privilege after the target role is known.
  IF v_target_role = 'talent'::public.user_role_type THEN
    IF NOT public.has_admin_permission('talent') THEN
      RAISE EXCEPTION 'Akses ditolak: pemeriksaan KTP Talent memerlukan izin Talent.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF v_target_role = 'customer'::public.user_role_type THEN
    IF NOT public.has_admin_permission('support') THEN
      RAISE EXCEPTION 'Akses ditolak: pemeriksaan KTP Customer memerlukan izin Support.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'Jenis akun ini tidak dapat diproses melalui verifikasi KTP.';
  END IF;

  IF p_decision IS NULL OR p_decision NOT IN (
    'verified'::public.ktp_status_type,
    'rejected'::public.ktp_status_type
  ) THEN
    RAISE EXCEPTION 'Keputusan verifikasi KTP hanya boleh verified atau rejected.';
  END IF;

  SELECT ui.ktp_verification_status
    INTO v_current_status
  FROM public.user_identities ui
  WHERE ui.id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permohonan ditolak: data identitas pengguna tidak ditemukan.';
  END IF;

  IF v_current_status <> 'pending_review'::public.ktp_status_type THEN
    RAISE EXCEPTION 'Permohonan ditolak: verifikasi KTP hanya dapat diproses untuk status pending_review.';
  END IF;

  UPDATE public.user_identities
  SET ktp_verification_status = p_decision,
      ktp_rejection_reason = CASE
        WHEN p_decision = 'rejected'::public.ktp_status_type
          THEN NULLIF(trim(COALESCE(p_reason, '')), '')
        ELSE NULL
      END,
      verified_at = CASE
        WHEN p_decision = 'verified'::public.ktp_status_type THEN now()
        ELSE NULL
      END,
      verified_by_admin_id = CASE
        WHEN p_decision = 'verified'::public.ktp_status_type THEN auth.uid()
        ELSE NULL
      END
  WHERE id = p_user_id;

  IF p_decision = 'verified'::public.ktp_status_type THEN
    UPDATE public.users
    SET is_verified_18 = true,
        account_status = CASE
          WHEN account_status = 'pending_verification'::public.account_status_type
            THEN 'active'::public.account_status_type
          ELSE account_status
        END
    WHERE id = p_user_id;
  ELSE
    UPDATE public.users
    SET is_verified_18 = false
    WHERE id = p_user_id;
  END IF;

  SELECT u.account_status, u.is_verified_18
    INTO v_new_account_status, v_new_is_verified_18
  FROM public.users u
  WHERE u.id = p_user_id;

  INSERT INTO public.admin_audit_logs (
    admin_user_id, action_type, target_table, target_id, old_data, new_data, created_at
  )
  VALUES (
    auth.uid(),
    'admin_review_ktp',
    'user_identities',
    p_user_id::text,
    jsonb_build_object(
      'role', v_target_role,
      'ktp_verification_status', v_current_status,
      'account_status', v_old_account_status,
      'is_verified_18', v_old_is_verified_18
    ),
    jsonb_build_object(
      'role', v_target_role,
      'ktp_verification_status', p_decision,
      'account_status', v_new_account_status,
      'is_verified_18', v_new_is_verified_18,
      'rejection_reason', CASE
        WHEN p_decision = 'rejected'::public.ktp_status_type
          THEN NULLIF(trim(COALESCE(p_reason, '')), '')
        ELSE NULL
      END
    ),
    now()
  );

  RETURN true;
END;
$function$;
