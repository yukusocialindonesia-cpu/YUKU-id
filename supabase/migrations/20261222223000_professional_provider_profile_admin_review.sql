-- Dedicated Admin review workflow for identity changes on independent Professional profiles.
create table if not exists public.professional_provider_profile_review_history (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.professional_provider_profiles(user_id) on delete cascade,
  admin_id uuid not null references auth.users(id) on delete restrict,
  decision text not null check (decision in ('approved','suspended')),
  review_note text not null check (char_length(trim(review_note)) >= 20),
  created_at timestamptz not null default now()
);

create index if not exists idx_professional_provider_profile_review_history_provider
  on public.professional_provider_profile_review_history(provider_id, created_at desc);

alter table public.professional_provider_profile_review_history enable row level security;
revoke all on table public.professional_provider_profile_review_history from public, anon, authenticated;
grant select on table public.professional_provider_profile_review_history to authenticated;

drop policy if exists professional_provider_profile_review_history_admin_read
  on public.professional_provider_profile_review_history;
create policy professional_provider_profile_review_history_admin_read
  on public.professional_provider_profile_review_history
  for select to authenticated
  using (public.is_super_admin() or public.has_admin_permission('talent'));

create or replace function public.admin_review_professional_provider_profile(
  p_provider_id uuid,
  p_decision text,
  p_review_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $function$
declare
  v_profile public.professional_provider_profiles%rowtype;
  v_account_active boolean;
  v_age_verified boolean;
  v_ktp_verified boolean;
begin
  if auth.uid() is null
     or not (public.is_super_admin() or public.has_admin_permission('talent')) then
    raise exception 'Akses admin Talent diperlukan.' using errcode = '42501';
  end if;

  if p_decision not in ('approved','suspended') then
    raise exception 'Keputusan pemeriksaan profil tidak valid.' using errcode = '22023';
  end if;

  if char_length(trim(coalesce(p_review_note,''))) < 20 then
    raise exception 'Catatan pemeriksaan wajib minimal 20 karakter.' using errcode = '22023';
  end if;

  select * into v_profile
    from public.professional_provider_profiles
   where user_id = p_provider_id
   for update;

  if not found then
    raise exception 'Profil penyedia profesional tidak ditemukan.' using errcode = 'P0002';
  end if;

  if v_profile.review_status <> 'pending_review' then
    raise exception 'Profil ini tidak sedang menunggu pemeriksaan ulang.' using errcode = '55000';
  end if;

  if v_profile.is_profile_complete is not true then
    raise exception 'Profil profesional belum lengkap.' using errcode = '55000';
  end if;

  if p_decision = 'approved' then
    select
      u.account_status = 'active'::public.account_status_type,
      u.is_verified_18 is true,
      ui.ktp_verification_status = 'verified'::public.ktp_status_type
    into v_account_active, v_age_verified, v_ktp_verified
    from public.users u
    join public.user_identities ui on ui.id = u.id
    where u.id = p_provider_id;

    if coalesce(v_account_active,false) is not true
       or coalesce(v_age_verified,false) is not true
       or coalesce(v_ktp_verified,false) is not true then
      raise exception 'Akun aktif, verifikasi usia, dan verifikasi KTP wajib sebelum profil disetujui.' using errcode = '55000';
    end if;
  end if;

  update public.professional_provider_profiles
     set review_status = p_decision,
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         updated_at = now()
   where user_id = p_provider_id;

  insert into public.professional_provider_profile_review_history
    (provider_id, admin_id, decision, review_note)
  values
    (p_provider_id, auth.uid(), p_decision, trim(p_review_note));

  return jsonb_build_object(
    'success', true,
    'provider_id', p_provider_id,
    'review_status', p_decision
  );
end;
$function$;

revoke all on function public.admin_review_professional_provider_profile(uuid,text,text)
  from public, anon;
grant execute on function public.admin_review_professional_provider_profile(uuid,text,text)
  to authenticated;

comment on function public.admin_review_professional_provider_profile(uuid,text,text) is
  'Admin-only re-review of a changed Professional provider identity. Does not create or mutate service applications or listings; records every decision in review history.';
