-- Keep approved public profile data live while edits wait for Admin review.
create table if not exists public.professional_provider_profile_pending_changes (
  provider_id uuid primary key references public.professional_provider_profiles(user_id) on delete cascade,
  display_name text not null,
  city text not null,
  headline text not null,
  bio text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint professional_provider_profile_pending_changes_name_check check (char_length(trim(display_name)) between 2 and 100),
  constraint professional_provider_profile_pending_changes_city_check check (char_length(trim(city)) between 2 and 100),
  constraint professional_provider_profile_pending_changes_headline_check check (char_length(trim(headline)) between 3 and 200),
  constraint professional_provider_profile_pending_changes_bio_check check (char_length(trim(bio)) between 20 and 2000)
);

alter table public.professional_provider_profile_pending_changes enable row level security;
revoke all on table public.professional_provider_profile_pending_changes from public, anon, authenticated;
grant select on table public.professional_provider_profile_pending_changes to authenticated;

drop policy if exists professional_provider_profile_pending_changes_admin_read
  on public.professional_provider_profile_pending_changes;
create policy professional_provider_profile_pending_changes_admin_read
  on public.professional_provider_profile_pending_changes
  for select to authenticated
  using (public.is_super_admin() or public.has_admin_permission('talent'));


drop policy if exists professional_provider_profile_pending_changes_owner_read
  on public.professional_provider_profile_pending_changes;
create policy professional_provider_profile_pending_changes_owner_read
  on public.professional_provider_profile_pending_changes
  for select to authenticated
  using (provider_id = auth.uid());

-- Preserve the approved live profile only when an authorized Admin applies
-- the exact pending proposal. Owner edits continue to force pending_review.
create or replace function public.guard_professional_provider_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() = old.user_id then
    if new.user_id <> old.user_id then
      raise exception 'ID penyedia tidak dapat diubah.' using errcode = '42501';
    end if;

    if new.display_name is distinct from old.display_name
       or new.avatar_url is distinct from old.avatar_url
       or new.city is distinct from old.city
       or new.headline is distinct from old.headline
       or new.bio is distinct from old.bio
       or new.is_profile_complete is distinct from old.is_profile_complete then
      new.review_status := 'pending_review';
      new.reviewed_by := null;
      new.reviewed_at := null;
    else
      new.review_status := old.review_status;
      new.reviewed_by := old.reviewed_by;
      new.reviewed_at := old.reviewed_at;
    end if;
  elsif auth.uid() is not null
     and old.review_status = 'approved'
     and new.review_status = 'approved'
     and (public.is_super_admin() or public.has_admin_permission('talent'))
     and exists (
       select 1
         from public.professional_provider_profile_pending_changes pc
        where pc.provider_id = old.user_id
          and pc.display_name is not distinct from new.display_name
          and pc.city is not distinct from new.city
          and pc.headline is not distinct from new.headline
          and pc.bio is not distinct from new.bio
     ) then
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  elsif auth.uid() is not null
     and not (public.is_super_admin() or public.has_admin_permission('talent')) then
    raise exception 'Perubahan profil hanya dapat dilakukan pemilik atau Admin berwenang.' using errcode = '42501';
  end if;

  new.updated_at := now();
  return new;
end;
$function$;

create table if not exists public.professional_provider_profile_pending_change_history (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.professional_provider_profiles(user_id) on delete cascade,
  admin_id uuid not null references auth.users(id) on delete restrict,
  decision text not null check (decision in ('approved','rejected')),
  review_note text not null check (char_length(trim(review_note)) >= 20),
  proposed_values jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_professional_provider_profile_pending_change_history_provider
  on public.professional_provider_profile_pending_change_history(provider_id, created_at desc);
alter table public.professional_provider_profile_pending_change_history enable row level security;
revoke all on table public.professional_provider_profile_pending_change_history from public, anon, authenticated;
grant select on table public.professional_provider_profile_pending_change_history to authenticated;
drop policy if exists professional_provider_profile_pending_change_history_admin_read
  on public.professional_provider_profile_pending_change_history;
create policy professional_provider_profile_pending_change_history_admin_read
  on public.professional_provider_profile_pending_change_history
  for select to authenticated
  using (public.is_super_admin() or public.has_admin_permission('talent'));

create or replace function public.submit_professional_provider_profile_change(
  p_display_name text,
  p_city text,
  p_headline text,
  p_bio text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $function$
declare
  v_profile public.professional_provider_profiles%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Silakan masuk ke akun YUKU.' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_display_name,''))) not between 2 and 100
     or char_length(trim(coalesce(p_city,''))) not between 2 and 100
     or char_length(trim(coalesce(p_headline,''))) not between 3 and 200
     or char_length(trim(coalesce(p_bio,''))) not between 20 and 2000 then
    raise exception 'Periksa kembali nama, kota, judul keahlian, dan bio profil.' using errcode = '22023';
  end if;

  select * into v_profile
    from public.professional_provider_profiles
   where user_id = auth.uid()
   for update;
  if not found then
    raise exception 'Profil penyedia belum dibuat. Gunakan alur pendaftaran terlebih dahulu.' using errcode = 'P0002';
  end if;
  if v_profile.review_status <> 'approved' or v_profile.is_profile_complete is not true then
    raise exception 'Perubahan profil hanya tersedia untuk profil yang sudah disetujui.' using errcode = '55000';
  end if;
  if not exists (
    select 1 from public.users u
    join public.user_identities ui on ui.id = u.id
    where u.id = auth.uid()
      and u.account_status = 'active'::public.account_status_type
      and u.is_verified_18 is true
      and ui.ktp_verification_status = 'verified'::public.ktp_status_type
  ) then
    raise exception 'Akun aktif, verifikasi usia, dan KTP wajib tetap valid.' using errcode = '55000';
  end if;

  insert into public.professional_provider_profile_pending_changes
    (provider_id, display_name, city, headline, bio, created_at, updated_at)
  values
    (auth.uid(), trim(p_display_name), trim(p_city), trim(p_headline), trim(p_bio), now(), now())
  on conflict (provider_id) do update
    set display_name = excluded.display_name,
        city = excluded.city,
        headline = excluded.headline,
        bio = excluded.bio,
        updated_at = now();

  return jsonb_build_object('success', true, 'status', 'pending_review');
end;
$function$;
revoke all on function public.submit_professional_provider_profile_change(text,text,text,text) from public, anon;
grant execute on function public.submit_professional_provider_profile_change(text,text,text,text) to authenticated;

create or replace function public.admin_review_professional_provider_profile_change(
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
  v_pending public.professional_provider_profile_pending_changes%rowtype;
  v_profile public.professional_provider_profiles%rowtype;
begin
  if auth.uid() is null
     or not (public.is_super_admin() or public.has_admin_permission('talent')) then
    raise exception 'Akses admin Talent diperlukan.' using errcode = '42501';
  end if;
  if p_decision not in ('approved','rejected') then
    raise exception 'Keputusan pemeriksaan perubahan profil tidak valid.' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_review_note,''))) < 20 then
    raise exception 'Catatan pemeriksaan wajib minimal 20 karakter.' using errcode = '22023';
  end if;

  select * into v_pending
    from public.professional_provider_profile_pending_changes
   where provider_id = p_provider_id
   for update;
  if not found then
    raise exception 'Tidak ada perubahan profil yang menunggu pemeriksaan.' using errcode = 'P0002';
  end if;
  select * into v_profile
    from public.professional_provider_profiles
   where user_id = p_provider_id
   for update;
  if not found or v_profile.review_status <> 'approved' then
    raise exception 'Profil utama tidak lagi berstatus disetujui.' using errcode = '55000';
  end if;

  if p_decision = 'approved' then
    if not exists (
      select 1 from public.users u
      join public.user_identities ui on ui.id = u.id
      where u.id = p_provider_id
        and u.account_status = 'active'::public.account_status_type
        and u.is_verified_18 is true
        and ui.ktp_verification_status = 'verified'::public.ktp_status_type
    ) then
      raise exception 'Akun aktif, verifikasi usia, dan KTP wajib sebelum perubahan disetujui.' using errcode = '55000';
    end if;
    update public.professional_provider_profiles
       set display_name = v_pending.display_name,
           city = v_pending.city,
           headline = v_pending.headline,
           bio = v_pending.bio,
           is_profile_complete = true,
           review_status = 'approved',
           reviewed_by = auth.uid(),
           reviewed_at = now(),
           updated_at = now()
     where user_id = p_provider_id;
  end if;

  insert into public.professional_provider_profile_pending_change_history
    (provider_id, admin_id, decision, review_note, proposed_values)
  values
    (p_provider_id, auth.uid(), p_decision, trim(p_review_note),
     jsonb_build_object('display_name',v_pending.display_name,'city',v_pending.city,'headline',v_pending.headline,'bio',v_pending.bio));

  delete from public.professional_provider_profile_pending_changes
   where provider_id = p_provider_id;

  return jsonb_build_object('success', true, 'provider_id', p_provider_id, 'decision', p_decision);
end;
$function$;
revoke all on function public.admin_review_professional_provider_profile_change(uuid,text,text) from public, anon;
grant execute on function public.admin_review_professional_provider_profile_change(uuid,text,text) to authenticated;

comment on table public.professional_provider_profile_pending_changes is
  'One pending proposal per approved Professional provider; public profile remains unchanged until Admin approval.';
