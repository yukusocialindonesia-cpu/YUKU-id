-- Reassert the registration identity guard after legacy numbered migrations.
-- Legacy migration files (28..999) sort after timestamped migrations during a
-- full Supabase replay. Migration 70 replaces this trigger function and would
-- otherwise drop the registration_type immutability check and Talent exception.
-- Keep this final reassertion after all legacy migrations.

CREATE OR REPLACE FUNCTION public.prevent_user_security_column_tampering()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_self_service_talent_upgrade boolean :=
    auth.uid() IS NOT NULL
    AND auth.uid() = OLD.id
    AND NEW.id = OLD.id
    AND OLD.role = 'customer'::public.user_role_type
    AND NEW.role = 'talent'::public.user_role_type
    AND NEW.email IS NOT DISTINCT FROM OLD.email
    AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
    AND NEW.is_verified_18 IS NOT DISTINCT FROM OLD.is_verified_18
    AND NEW.account_status IS NOT DISTINCT FROM OLD.account_status
    AND NEW.registration_type IS NOT DISTINCT FROM OLD.registration_type;
BEGIN
  IF session_user IN ('postgres', 'supabase_admin')
     OR COALESCE(auth.jwt() ->> 'role', '') = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF (NEW.id IS DISTINCT FROM OLD.id
      OR NEW.email IS DISTINCT FROM OLD.email
      OR NEW.created_at IS DISTINCT FROM OLD.created_at)
     AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Kolom identitas sistem hanya dapat diubah oleh Super Admin.';
  END IF;

  IF NEW.registration_type IS DISTINCT FROM OLD.registration_type
     AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Jalur pendaftaran awal tidak dapat diubah oleh pengguna.';
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role
     AND NOT public.is_super_admin()
     AND NOT v_self_service_talent_upgrade THEN
    RAISE EXCEPTION 'Perubahan role hanya dapat dilakukan oleh Super Admin atau melalui pendaftaran Talent milik akun sendiri.';
  END IF;

  IF (NEW.is_verified_18 IS DISTINCT FROM OLD.is_verified_18
      OR NEW.account_status IS DISTINCT FROM OLD.account_status)
     AND NOT public.can_admin_access_ktp(NEW.id) THEN
    RAISE EXCEPTION 'Perubahan status verifikasi memerlukan izin KTP sesuai jenis akun.';
  END IF;

  RETURN NEW;
END;
$function$;

ALTER FUNCTION public.prevent_user_security_column_tampering() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.prevent_user_security_column_tampering()
  FROM PUBLIC, anon, authenticated, service_role;
