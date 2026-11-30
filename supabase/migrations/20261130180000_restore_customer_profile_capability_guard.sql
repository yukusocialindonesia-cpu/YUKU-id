-- Restore the Customer profile requirement in the account capability snapshot.
-- The merchant foundation migration accidentally marked every active account
-- as Customer-capable, even when no Customer profile exists.
create or replace function public.get_my_account_access_snapshot()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $merchant$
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
      select 1
        from public.customer_profiles cp
       where cp.id = v_user_id
    );

  select case when tp.is_approved is true then 'approved' else 'pending_review' end
    into v_talent_status
    from public.talent_profiles tp
   where tp.id = v_user_id;

  select pp.review_status
    into v_professional_status
    from public.professional_provider_profiles pp
   where pp.user_id = v_user_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'businessId', mb.id,
        'businessName', mb.business_name,
        'role', mm.member_role,
        'status', mm.membership_status,
        'businessStatus', mb.review_status
      ) order by mm.created_at
    ),
    '[]'::jsonb
  )
    into v_merchant_memberships
    from public.merchant_memberships mm
    join public.merchant_businesses mb on mb.id = mm.business_id
   where mm.user_id = v_user_id
     and mm.membership_status in ('active','pending_invitation');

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
$merchant$;

revoke all on function public.get_my_account_access_snapshot()
  from public, anon;
grant execute on function public.get_my_account_access_snapshot()
  to authenticated;

comment on function public.get_my_account_access_snapshot() is
  'Returns authenticated account capabilities; Customer availability requires an existing Customer profile.';
