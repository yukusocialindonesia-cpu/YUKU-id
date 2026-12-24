
revoke select on table public.talent_services from public, anon, authenticated;

grant select (
  id,
  talent_id,
  activity_category_id,
  created_at,
  approval_status,
  is_active,
  custom_title,
  custom_description,
  updated_at
) on table public.talent_services to anon, authenticated;

comment on table public.talent_services is
  'Public clients may select only marketplace-safe service columns. Internal pricing and review metadata are available only through authorized SECURITY DEFINER RPCs.';
