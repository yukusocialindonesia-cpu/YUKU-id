-- Restore the account-access RPC without requiring the not-yet-deployed
-- Professional Provider or Merchant tables. Optional capabilities are read only
-- when their complete schema exists. This keeps legacy Production login stable
-- while the migration history is reconciled and newer domains are staged.
create or replace function public.get_my_account_access_snapshot()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_account_status text;
  v_customer_available boolean := false;
  v_talent_status text;
  v_professional_status text;
  v_merchant_memberships jsonb := '[]'::jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select u.account_status::text
    into v_account_status
    from public.users u
   where u.id = v_user_id;

  if not found then
    raise exception 'Account record not found' using errcode = 'P0002';
  end if;

  v_customer_available := v_account_status in ('active','pending_verification')
    and exists (
      select 1 from public.customer_profiles cp where cp.id = v_user_id
    );

  select case when tp.is_approved is true then 'approved' else 'pending_review' end
    into v_talent_status
    from public.talent_profiles tp
   where tp.id = v_user_id;

  -- These domains are optional until their reviewed migration stack is deployed.
  if pg_catalog.to_regclass('public.professional_provider_profiles') is not null then
    execute
      'select pp.review_status::text
         from public.professional_provider_profiles pp
        where pp.user_id = $1'
      into v_professional_status
      using v_user_id;
  end if;

  if pg_catalog.to_regclass('public.merchant_memberships') is not null
     and pg_catalog.to_regclass('public.merchant_businesses') is not null then
    execute
      'select coalesce(
         jsonb_agg(
           jsonb_build_object(
             ''businessId'', mb.id,
             ''businessName'', mb.business_name,
             ''role'', mm.member_role,
             ''status'', mm.membership_status,
             ''businessStatus'', mb.review_status
           ) order by mm.created_at
         ),
         ''[]''::jsonb
       )
       from public.merchant_memberships mm
       join public.merchant_businesses mb on mb.id = mm.business_id
       where mm.user_id = $1
         and mm.membership_status in (''active'',''pending_invitation'')'
      into v_merchant_memberships
      using v_user_id;
  end if;

  return jsonb_build_object(
    'accountStatus', v_account_status,
    'capabilities', jsonb_build_object(
      'customer', jsonb_build_object('available', v_customer_available),
      'talent', case when v_talent_status is null then null
        else jsonb_build_object('status', v_talent_status) end,
      'professionalProvider', case when v_professional_status is null then null
        else jsonb_build_object('status', v_professional_status) end,
      'merchantMemberships', v_merchant_memberships
    )
  );
end;
$function$;

revoke all on function public.get_my_account_access_snapshot()
  from public, anon;
grant execute on function public.get_my_account_access_snapshot()
  to authenticated;

comment on function public.get_my_account_access_snapshot() is
  'Returns only the authenticated user account capabilities. Optional Professional Provider and Merchant capabilities are included only when their complete schema is deployed.';
