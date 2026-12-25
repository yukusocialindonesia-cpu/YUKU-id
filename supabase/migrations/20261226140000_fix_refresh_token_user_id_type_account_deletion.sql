-- Fix the Auth refresh token user_id type mismatch in retention-safe account deletion.
CREATE OR REPLACE FUNCTION public.purge_customer_talent_account(p_actor_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_target public.users%ROWTYPE;
  v_deleted_email text;
  v_log_id uuid;
  v_ktp_path text;
  v_selfie_path text;
BEGIN
  IF coalesce(auth.jwt()->>'role','') <> 'service_role' THEN
    RAISE EXCEPTION 'Akses ditolak.';
  END IF;
  IF p_actor_id IS NULL OR p_user_id IS NULL OR p_actor_id = p_user_id THEN
    RAISE EXCEPTION 'Target penghapusan tidak valid.';
  END IF;
  IF NOT private.is_super_admin(p_actor_id) OR NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = p_actor_id AND u.role = 'admin'::public.user_role_type
      AND u.account_status = 'active' AND u.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Hanya Super Admin aktif yang dapat menghapus akun Customer/Talent.';
  END IF;

  SELECT * INTO v_target FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_target.role NOT IN ('customer'::public.user_role_type, 'talent'::public.user_role_type)
     OR v_target.deleted_at IS NOT NULL
     OR v_target.email LIKE 'deleted+%@accounts.yuku.invalid' THEN
    RAISE EXCEPTION 'Akun Customer/Talent tidak ditemukan atau sudah dihapus.';
  END IF;

  SELECT ui.ktp_storage_path, ui.selfie_storage_path
    INTO v_ktp_path, v_selfie_path
  FROM public.user_identities ui WHERE ui.id = p_user_id;

  v_deleted_email := 'deleted+' || p_user_id::text || '@accounts.yuku.invalid';

  DELETE FROM auth.sessions WHERE user_id = p_user_id;
  -- auth.refresh_tokens.user_id is varchar in this Supabase Auth schema.
  DELETE FROM auth.refresh_tokens WHERE user_id = p_user_id::text;
  DELETE FROM auth.identities WHERE user_id = p_user_id;

  UPDATE auth.users
  SET email = v_deleted_email, phone = NULL, encrypted_password = NULL,
      raw_user_meta_data = '{}'::jsonb, banned_until = '9999-12-31 23:59:59+00',
      email_change = '', phone_change = '', confirmation_token = '',
      recovery_token = '', updated_at = now()
  WHERE id = p_user_id;

  UPDATE public.users
  SET email = v_deleted_email, full_name = 'Anggota yang dihapus',
      phone_number = NULL, account_status = 'banned', is_verified_18 = false,
      deleted_at = now(), updated_at = now()
  WHERE id = p_user_id;

  UPDATE public.customer_profiles
  SET display_name = 'Anggota yang dihapus', avatar_url = NULL,
      city = NULL, gender = NULL, bio = NULL, updated_at = now()
  WHERE id = p_user_id;

  UPDATE public.talent_profiles
  SET display_name = 'Talent yang dihapus', avatar_url = '', city = '',
      headline = '', bio = '', languages = ARRAY[]::text[],
      interests = ARRAY[]::text[],
      referral_code = 'deleted-' || replace(p_user_id::text, '-', ''),
      is_approved = false, is_accepting_bookings = false, updated_at = now()
  WHERE id = p_user_id;

  DELETE FROM public.user_identities WHERE id = p_user_id;
  PERFORM public.hide_deleted_account_community_content(p_user_id);

  INSERT INTO public.admin_audit_logs (
    admin_user_id, action_type, target_table, target_id, old_data, new_data, created_at
  ) VALUES (
    p_actor_id, 'customer_talent_account_deleted', 'public.users', p_user_id::text,
    jsonb_build_object('role', v_target.role, 'account_status', v_target.account_status),
    jsonb_build_object('deleted_at', now(), 'login_disabled', true,
      'personal_profile_anonymized', true, 'identity_record_removed', true,
      'history_preserved', true),
    now()
  ) RETURNING id INTO v_log_id;

  RETURN jsonb_build_object(
    'success', true, 'deleted_accounts', 1, 'deleted_dependent_rows', 0,
    'cleanup_log_id', v_log_id, 'auth_cleanup_complete', true,
    'history_preserved', true,
    'storage_cleanup', jsonb_build_object(
      'bucket', 'ktp-documents',
      'paths', to_jsonb(array_remove(ARRAY[v_ktp_path, v_selfie_path], NULL))
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.purge_customer_talent_account(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_customer_talent_account(uuid, uuid) TO service_role;
