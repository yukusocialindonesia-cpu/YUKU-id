-- Require an active customer account before opening a professional project quote.
-- Keeps quote creation fail-closed for suspended/disabled accounts.
begin;

create or replace function public.create_professional_quote_request(
  p_service_id uuid,
  p_customer_brief text
) returns uuid
language plpgsql security definer
set search_path = ''
set row_security = 'off'
as $function$
declare
  v_customer uuid := auth.uid();
  v_provider uuid;
  v_quote_id uuid;
begin
  if v_customer is null then
    raise exception 'Login diperlukan.' using errcode = '28000';
  end if;
  if not exists (
    select 1
    from public.users u
    where u.id = v_customer
      and u.account_status::text = 'active'
  ) then
    raise exception 'Akun pelanggan tidak aktif dan tidak dapat mengajukan penawaran.' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_customer_brief,''))) not between 20 and 5000 then
    raise exception 'Jelaskan kebutuhan minimal 20 karakter.' using errcode = '22023';
  end if;

  select s.provider_id into v_provider
  from public.professional_talent_services s
  join public.professional_provider_profiles p on p.user_id = s.provider_id
  join public.users u on u.id = p.user_id
  where s.id = p_service_id
    and s.approval_status = 'approved' and s.is_active is true
    and s.pricing_unit = 'per_project'
    and p.review_status = 'approved'
    and p.is_profile_complete is true
    and u.account_status::text = 'active'
  for share of s, p;

  if v_provider is null then
    raise exception 'Layanan profesional tidak tersedia.' using errcode = 'P0002';
  end if;
  if v_provider = v_customer then
    raise exception 'Penyedia tidak dapat meminta penawaran dari layanannya sendiri.' using errcode = '22023';
  end if;

  insert into public.professional_service_quote_requests
    (service_id, customer_id, provider_id, customer_brief)
  values (p_service_id, v_customer, v_provider, trim(p_customer_brief))
  returning id into v_quote_id;

  insert into public.professional_service_quote_events
    (quote_request_id, actor_id, event_type, event_data)
  values (v_quote_id, v_customer, 'requested', '{}'::jsonb);

  return v_quote_id;
end;
$function$;

revoke all on function public.create_professional_quote_request(uuid,text) from public, anon;
grant execute on function public.create_professional_quote_request(uuid,text) to authenticated;

commit;
