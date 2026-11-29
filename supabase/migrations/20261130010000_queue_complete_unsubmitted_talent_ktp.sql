-- Ensure complete Talent KTP evidence is queued for Admin review even when
-- the identity row was initially created by a trusted backend.
CREATE OR REPLACE FUNCTION public.protect_and_verify_user_identities()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_is_customer boolean := false;
  v_can_review boolean :=
    session_user in ('postgres', 'supabase_admin')
    or coalesce(auth.jwt() ->> 'role', '') = 'service_role'
    or public.can_admin_access_ktp(new.id);
  v_has_required_evidence boolean;
begin
  -- A former Customer keeps their customer_profiles row after becoming Talent.
  -- Apply selfie evidence only to accounts whose current role is Customer.
  select (u.role = 'customer'::public.user_role_type)
    into v_is_customer
    from public.users u
   where u.id = new.id;

  v_has_required_evidence :=
    new.ktp_number is not null
    and nullif(trim(coalesce(new.ktp_storage_path, '')), '') is not null
    and (
      not coalesce(v_is_customer, false)
      or nullif(trim(coalesce(new.selfie_storage_path, '')), '') is not null
    );

  if tg_op = 'INSERT' then
    if not v_can_review then
      if v_has_required_evidence then
        new.ktp_verification_status := 'pending_review'::public.ktp_status_type;
      else
        new.ktp_verification_status := 'unsubmitted'::public.ktp_status_type;
      end if;
      new.ktp_rejection_reason := null;
      new.verified_at := null;
      new.verified_by_admin_id := null;
    end if;

  elsif tg_op = 'UPDATE' then
    if (
      new.ktp_verification_status is distinct from old.ktp_verification_status
      or new.ktp_rejection_reason is distinct from old.ktp_rejection_reason
      or new.verified_at is distinct from old.verified_at
      or new.verified_by_admin_id is distinct from old.verified_by_admin_id
    ) and not v_can_review then
      raise exception 'Akses Ditolak: Keputusan verifikasi KTP memerlukan izin Talent atau Support sesuai jenis akun.';
    end if;

    if not v_can_review
       and old.ktp_verification_status in (
         'pending_review'::public.ktp_status_type,
         'verified'::public.ktp_status_type
       ) then
      if new.full_legal_name is distinct from old.full_legal_name
         or new.date_of_birth is distinct from old.date_of_birth
         or new.ktp_number is distinct from old.ktp_number
         or new.ktp_storage_path is distinct from old.ktp_storage_path
         or new.selfie_storage_path is distinct from old.selfie_storage_path then
        raise exception 'Akses Ditolak: Data identitas legal yang sedang diproses atau sudah terverifikasi tidak dapat diubah sepihak.';
      end if;
    end if;

    if not v_can_review
       and old.ktp_verification_status = 'rejected'::public.ktp_status_type
       and (
         new.ktp_number is distinct from old.ktp_number
         or new.ktp_storage_path is distinct from old.ktp_storage_path
         or new.selfie_storage_path is distinct from old.selfie_storage_path
       ) then
      if v_has_required_evidence then
        new.ktp_verification_status := 'pending_review'::public.ktp_status_type;
        new.ktp_rejection_reason := null;
        new.verified_at := null;
        new.verified_by_admin_id := null;
      end if;
    end if;

    -- Complete evidence must enter the Admin queue even when a trusted
    -- backend created the original unsubmitted identity row.
    if old.ktp_verification_status = 'unsubmitted'::public.ktp_status_type
       and new.ktp_verification_status = old.ktp_verification_status
       and v_has_required_evidence then
      new.ktp_verification_status := 'pending_review'::public.ktp_status_type;
    end if;
  end if;

  return new;
end;
$function$;


-- Re-evaluate complete Talent applications that were left unsubmitted because
-- their old customer_profiles row was mistaken for a current Customer role.
update public.user_identities ui
   set emergency_contact_phone = ui.emergency_contact_phone
  from public.users u
 where u.id = ui.id
   and u.role = 'talent'::public.user_role_type
   and u.account_status = 'pending_verification'
   and ui.ktp_verification_status = 'unsubmitted'
   and ui.ktp_number is not null
   and nullif(trim(coalesce(ui.ktp_storage_path, '')), '') is not null;
