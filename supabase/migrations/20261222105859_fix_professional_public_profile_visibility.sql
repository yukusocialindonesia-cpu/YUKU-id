-- Restore the single public eligibility gate for Professional provider profiles and listings.
-- The public SELECT policies already call this helper; the helper must also enforce
-- the independent profile's current review state and identity verification.

create or replace function private.professional_provider_has_public_listing(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = 'off'
as $function$
  select
    private.is_professional_talent_publicly_visible(p_user_id)
    and exists (
      select 1
      from public.professional_talent_services pts
      join public.professional_provider_profiles p
        on p.user_id = pts.provider_id
      join public.professional_service_subcategories sc
        on sc.id = pts.subcategory_id
      join public.professional_service_categories c
        on c.id = sc.category_id
      where pts.provider_id = p_user_id
        and pts.approval_status = 'approved'
        and pts.is_active is true
        and p.is_profile_complete is true
        and p.review_status = 'approved'
        and sc.is_active is true
        and c.is_active is true
        and pts.delivery_modes <@ sc.delivery_modes
    );
$function$;

revoke all on function private.professional_provider_has_public_listing(uuid)
  from public;
grant usage on schema private to anon, authenticated;
grant execute on function private.professional_provider_has_public_listing(uuid)
  to anon, authenticated;

comment on function private.professional_provider_has_public_listing(uuid) is
  'Boolean-only public eligibility gate. Requires active account, verified age and KTP, complete approved Professional profile, and at least one approved active listing in an active category.';
