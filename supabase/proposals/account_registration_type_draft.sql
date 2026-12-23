-- HISTORICAL DRAFT — superseded by Production migration 20261223164706_registration_type_onboarding_identity.
-- Do not apply this draft separately. The canonical migration is stored under supabase/migrations.
-- Purpose: persist the original signup path separately from the legacy authorization role.
-- Reviewed against Production project sbqvltqzzcsqzijgumld on 2026-12-23.
-- This draft requires staging execution, policy/trigger review, tests and approval first.

begin;

-- 1) Additive, backward-compatible registration identity.
alter table public.users
  add column if not exists registration_type text;

update public.users
   set registration_type = 'legacy'
 where registration_type is null;

alter table public.users
  alter column registration_type set default 'legacy',
  alter column registration_type set not null;

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conrelid = 'public.users'::regclass
       and conname = 'users_registration_type_check'
  ) then
    alter table public.users
      add constraint users_registration_type_check
      check (registration_type in (
        'customer',
        'talent',
        'professional_provider',
        'merchant_partner',
        'legacy'
      ));
  end if;
end;
$$;

comment on column public.users.registration_type is
  'Original YUKU onboarding path; descriptive only and never an authorization grant. Legacy rows are not guessed or backfilled from current role.';

-- 2) Keep original registration identity immutable to ordinary account updates.
-- Preserve the existing role, identity, verification and account-status protections.
create or replace function public.prevent_user_security_column_tampering()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_self_service_talent_upgrade boolean :=
    auth.uid() is not null
    and auth.uid() = old.id
    and new.id = old.id
    and old.role = 'customer'::public.user_role_type
    and new.role = 'talent'::public.user_role_type
    and new.email is not distinct from old.email
    and new.created_at is not distinct from old.created_at
    and new.is_verified_18 is not distinct from old.is_verified_18
    and new.account_status is not distinct from old.account_status
    and new.registration_type is not distinct from old.registration_type;
begin
  if session_user in ('postgres', 'supabase_admin')
     or coalesce(auth.jwt() ->> 'role', '') = 'service_role' then
    return new;
  end if;

  if (new.id is distinct from old.id
      or new.email is distinct from old.email
      or new.created_at is distinct from old.created_at)
     and not public.is_super_admin() then
    raise exception 'Kolom identitas sistem hanya dapat diubah oleh Super Admin.';
  end if;

  if new.registration_type is distinct from old.registration_type
     and not public.is_super_admin() then
    raise exception 'Jalur pendaftaran awal tidak dapat diubah oleh pengguna.';
  end if;

  if new.role is distinct from old.role
     and not public.is_super_admin()
     and not v_self_service_talent_upgrade then
    raise exception 'Perubahan role hanya dapat dilakukan oleh Super Admin atau melalui pendaftaran Talent milik akun sendiri.';
  end if;

  if (new.is_verified_18 is distinct from old.is_verified_18
      or new.account_status is distinct from old.account_status)
     and not public.can_admin_access_ktp(new.id) then
    raise exception 'Perubahan status verifikasi memerlukan izin KTP sesuai jenis akun.';
  end if;

  return new;
end;
$function$;

-- 3) Persist only an allow-listed signup intent.
-- The legacy role remains customer at Auth user creation. Talent continues
-- through the existing become_talent() RPC. Customer profile creation is kept
-- for multi-capability compatibility. No metadata can grant Admin or approval.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_display_name text;
  v_registration_type text;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Pengguna YUKU'
  );

  v_registration_type := case
    when new.raw_user_meta_data->>'onboarding_intent' in (
      'customer',
      'talent',
      'professional_provider',
      'merchant_partner'
    ) then new.raw_user_meta_data->>'onboarding_intent'
    else 'customer'
  end;

  insert into public.users(
    id, email, full_name, phone_number, role,
    is_verified_18, account_status, registration_type
  )
  values (
    new.id,
    new.email,
    v_display_name,
    nullif(trim(coalesce(new.raw_user_meta_data->>'phone_number', '')), ''),
    'customer'::public.user_role_type,
    false,
    'pending_verification'::public.account_status_type,
    v_registration_type
  )
  on conflict (id) do nothing;

  insert into public.customer_profiles(id, display_name, city, gender, bio)
  values (new.id, v_display_name, null, null, 'Pengguna Komunitas YUKU')
  on conflict (id) do nothing;

  return new;
end;
$function$;

-- Keep the existing trigger attachment and EXECUTE grants unchanged.
-- They must be inspected in staging before this proposal is converted to a migration.

commit;

-- REQUIRED BEFORE RELEASE:
-- A. Confirm the actual trigger attachment and function owner/security settings.
-- B. Test customer/talent/professional_provider/merchant_partner signup metadata.
-- C. Confirm Admin metadata cannot create admin role or admin permissions.
-- D. Confirm users cannot update registration_type through the public Data API.
-- E. Confirm the existing customer->talent self-service role transition still works.
-- F. Test Auth duplicate/retry behavior and existing-user updates.
-- G. Run RLS, booking, profile, merchant, professional and Admin regression tests.
-- H. Do not run this file directly in Production.