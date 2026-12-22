-- Audit only public presentation fields for independent Professional provider profiles.
-- Private identity documents and KTP data are intentionally excluded.
create table if not exists public.professional_provider_profile_change_audit (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.professional_provider_profiles(user_id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  changed_fields text[] not null,
  before_values jsonb not null,
  after_values jsonb not null,
  changed_at timestamptz not null default now(),
  constraint professional_provider_profile_change_audit_fields_check
    check (cardinality(changed_fields) > 0)
);

create index if not exists idx_professional_provider_profile_change_audit_provider
  on public.professional_provider_profile_change_audit(provider_id, changed_at desc);

alter table public.professional_provider_profile_change_audit enable row level security;
revoke all on table public.professional_provider_profile_change_audit from public, anon, authenticated;
grant select on table public.professional_provider_profile_change_audit to authenticated;

drop policy if exists professional_provider_profile_change_audit_admin_read
  on public.professional_provider_profile_change_audit;
create policy professional_provider_profile_change_audit_admin_read
  on public.professional_provider_profile_change_audit
  for select to authenticated
  using (public.is_super_admin() or public.has_admin_permission('talent'));

create or replace function public.audit_professional_provider_profile_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_changed_fields text[] := array[]::text[];
  v_before jsonb := '{}'::jsonb;
  v_after jsonb := '{}'::jsonb;
begin
  if new.display_name is distinct from old.display_name then
    v_changed_fields := array_append(v_changed_fields, 'display_name');
    v_before := v_before || jsonb_build_object('display_name', old.display_name);
    v_after := v_after || jsonb_build_object('display_name', new.display_name);
  end if;
  if new.avatar_url is distinct from old.avatar_url then
    v_changed_fields := array_append(v_changed_fields, 'avatar_url');
    v_before := v_before || jsonb_build_object('avatar_url', old.avatar_url);
    v_after := v_after || jsonb_build_object('avatar_url', new.avatar_url);
  end if;
  if new.city is distinct from old.city then
    v_changed_fields := array_append(v_changed_fields, 'city');
    v_before := v_before || jsonb_build_object('city', old.city);
    v_after := v_after || jsonb_build_object('city', new.city);
  end if;
  if new.headline is distinct from old.headline then
    v_changed_fields := array_append(v_changed_fields, 'headline');
    v_before := v_before || jsonb_build_object('headline', old.headline);
    v_after := v_after || jsonb_build_object('headline', new.headline);
  end if;
  if new.bio is distinct from old.bio then
    v_changed_fields := array_append(v_changed_fields, 'bio');
    v_before := v_before || jsonb_build_object('bio', old.bio);
    v_after := v_after || jsonb_build_object('bio', new.bio);
  end if;

  if cardinality(v_changed_fields) > 0 then
    insert into public.professional_provider_profile_change_audit
      (provider_id, actor_id, changed_fields, before_values, after_values)
    values
      (new.user_id, auth.uid(), v_changed_fields, v_before, v_after);
  end if;

  return new;
end;
$function$;

revoke all on function public.audit_professional_provider_profile_change() from public, anon, authenticated;

drop trigger if exists trg_audit_professional_provider_profile_change
  on public.professional_provider_profiles;
create trigger trg_audit_professional_provider_profile_change
  after update of display_name, avatar_url, city, headline, bio
  on public.professional_provider_profiles
  for each row
  execute function public.audit_professional_provider_profile_change();

comment on table public.professional_provider_profile_change_audit is
  'Admin-only immutable audit snapshots for changes to public Professional profile presentation fields; excludes KTP and private documents.';
