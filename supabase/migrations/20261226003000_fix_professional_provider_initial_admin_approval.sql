-- Allow the authorized Admin review RPC to approve or suspend a first-time
-- Professional provider profile. Direct table updates remain blocked by RLS.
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
     and old.review_status = 'pending_review'
     and new.review_status in ('approved', 'suspended')
     and new.user_id = old.user_id
     and new.display_name is not distinct from old.display_name
     and new.avatar_url is not distinct from old.avatar_url
     and new.city is not distinct from old.city
     and new.headline is not distinct from old.headline
     and new.bio is not distinct from old.bio
     and new.is_profile_complete is not distinct from old.is_profile_complete
     and (public.is_super_admin() or public.has_admin_permission('talent')) then
    -- The SECURITY DEFINER admin_review_professional_provider_profile RPC
    -- performs the eligibility checks and writes the review-history record.
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();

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

  else
    raise exception 'Perubahan profil hanya dapat dilakukan pemilik atau melalui usulan yang disetujui Admin.'
      using errcode = '42501';
  end if;

  new.updated_at := now();
  return new;
end;
$function$;
