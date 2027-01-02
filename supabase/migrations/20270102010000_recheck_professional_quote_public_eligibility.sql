-- Re-check public provider eligibility at every professional quote transition.
-- Keeps quote negotiation and project-order activation separate from booking/payment.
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
    select 1 from public.users u
    where u.id = v_customer and u.account_status::text = 'active'
  ) then
    raise exception 'Akun pelanggan tidak aktif dan tidak dapat mengajukan penawaran.' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_customer_brief,''))) not between 20 and 5000 then
    raise exception 'Jelaskan kebutuhan minimal 20 karakter.' using errcode = '22023';
  end if;

  select s.provider_id into v_provider
  from public.professional_talent_services s
  join public.professional_service_subcategories sc on sc.id = s.subcategory_id
  join public.professional_service_categories c on c.id = sc.category_id
  join public.professional_provider_profiles p on p.user_id = s.provider_id
  where s.id = p_service_id
    and s.approval_status = 'approved'
    and s.is_active is true
    and s.pricing_unit = 'per_project'
    and sc.is_active is true
    and c.is_active is true
    and private.is_professional_talent_publicly_visible(s.provider_id)
  for share of s, sc, c, p;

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

create or replace function public.submit_professional_quote_offer(
  p_quote_request_id uuid,
  p_offer_amount bigint,
  p_offer_message text,
  p_expires_at timestamptz default null
) returns jsonb
language plpgsql security definer
set search_path = ''
set row_security = 'off'
as $function$
declare
  v_quote public.professional_service_quote_requests%rowtype;
  v_listing_provider uuid;
begin
  if auth.uid() is null then
    raise exception 'Login diperlukan.' using errcode = '28000';
  end if;
  if p_offer_amount is null or p_offer_amount <= 0
     or char_length(trim(coalesce(p_offer_message,''))) not between 10 and 2000 then
    raise exception 'Harga dan rincian penawaran wajib diisi dengan benar.' using errcode = '22023';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'Masa berlaku penawaran harus di masa depan.' using errcode = '22023';
  end if;

  select * into v_quote
  from public.professional_service_quote_requests
  where id = p_quote_request_id
    and provider_id = auth.uid()
  for update;
  if not found then
    raise exception 'Permintaan penawaran tidak ditemukan atau bukan ditujukan kepada akun ini.'
      using errcode = '42501';
  end if;
  if v_quote.status <> 'requested' then
    raise exception 'Permintaan ini tidak lagi menunggu penawaran.' using errcode = '55000';
  end if;

  select s.provider_id into v_listing_provider
  from public.professional_talent_services s
  join public.professional_service_subcategories sc on sc.id = s.subcategory_id
  join public.professional_service_categories c on c.id = sc.category_id
  where s.id = v_quote.service_id
    and s.provider_id = v_quote.provider_id
    and s.approval_status = 'approved'
    and s.is_active is true
    and s.pricing_unit = 'per_project'
    and sc.is_active is true
    and c.is_active is true
    and private.is_professional_talent_publicly_visible(s.provider_id)
  for share of s, sc, c;
  if v_listing_provider is null then
    raise exception 'Layanan atau akun penyedia sudah tidak memenuhi syarat untuk mengirim penawaran.'
      using errcode = '55000';
  end if;

  update public.professional_service_quote_requests
  set status = 'offered',
      offer_amount = p_offer_amount,
      offer_message = trim(p_offer_message),
      offer_expires_at = p_expires_at,
      offered_at = now(),
      updated_at = now()
  where id = p_quote_request_id;

  insert into public.professional_service_quote_events
    (quote_request_id, actor_id, event_type, event_data)
  values (p_quote_request_id, auth.uid(), 'offered',
    jsonb_build_object('amount',p_offer_amount,'message',trim(p_offer_message),'expires_at',p_expires_at));

  return jsonb_build_object('success',true,'quote_request_id',p_quote_request_id,'status','offered');
end;
$function$;

create or replace function public.accept_professional_quote_offer(
  p_quote_request_id uuid
) returns jsonb
language plpgsql security definer
set search_path = ''
set row_security = 'off'
as $function$
declare
  v_quote public.professional_service_quote_requests%rowtype;
  v_listing_provider uuid;
  v_project_deliverables text[];
  v_included_revisions integer;
  v_acceptance_criteria text;
  v_order_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Login diperlukan.' using errcode = '28000';
  end if;

  select * into v_quote
  from public.professional_service_quote_requests
  where id = p_quote_request_id
  for update;
  if not found then
    raise exception 'Penawaran tidak ditemukan.' using errcode = 'P0002';
  end if;
  if v_quote.customer_id <> auth.uid() then
    raise exception 'Hanya customer peminta yang dapat menyetujui penawaran.' using errcode = '42501';
  end if;
  if v_quote.status <> 'offered' then
    raise exception 'Penawaran tidak sedang menunggu persetujuan.' using errcode = '55000';
  end if;
  if v_quote.offer_amount is null or v_quote.offer_amount <= 0
     or coalesce(btrim(v_quote.offer_message),'') = '' then
    raise exception 'Penawaran belum memiliki nilai dan rincian yang sah.' using errcode = '22023';
  end if;

  if v_quote.offer_expires_at is not null and v_quote.offer_expires_at <= now() then
    update public.professional_service_quote_requests
      set status = 'expired', updated_at = now()
      where id = p_quote_request_id;
    insert into public.professional_service_quote_events
      (quote_request_id, actor_id, event_type, event_data)
    values (p_quote_request_id, auth.uid(), 'expired', '{}'::jsonb);
    return jsonb_build_object('success',false,'status','expired','message','Penawaran sudah kedaluwarsa.');
  end if;

  if not exists (
    select 1 from public.users u
    where u.id = auth.uid() and u.account_status::text = 'active'
  ) then
    raise exception 'Akun pelanggan tidak aktif dan tidak dapat menyetujui penawaran.' using errcode = '42501';
  end if;

  select s.provider_id, s.project_deliverables, s.included_revisions,
         s.project_acceptance_criteria
    into v_listing_provider, v_project_deliverables, v_included_revisions,
         v_acceptance_criteria
  from public.professional_talent_services s
  join public.professional_service_subcategories sc on sc.id = s.subcategory_id
  join public.professional_service_categories c on c.id = sc.category_id
  where s.id = v_quote.service_id
    and s.provider_id = v_quote.provider_id
    and s.approval_status = 'approved'
    and s.is_active is true
    and s.pricing_unit = 'per_project'
    and sc.is_active is true
    and c.is_active is true
    and private.is_professional_talent_publicly_visible(s.provider_id)
  for share of s, sc, c;

  if v_listing_provider is null then
    raise exception 'Layanan atau akun penyedia sudah tidak tersedia; penawaran tidak dapat disetujui.'
      using errcode = '55000';
  end if;

  update public.professional_service_quote_requests
  set status = 'accepted', accepted_at = now(), updated_at = now()
  where id = p_quote_request_id;

  insert into public.professional_project_orders
    (quote_request_id, service_id, customer_id, provider_id, customer_brief, agreed_amount, offer_message,
     project_deliverables, included_revisions, acceptance_criteria, status)
  values
    (v_quote.id, v_quote.service_id, v_quote.customer_id, v_quote.provider_id,
     v_quote.customer_brief, v_quote.offer_amount, v_quote.offer_message,
     coalesce(v_project_deliverables, ARRAY[]::text[]), coalesce(v_included_revisions,0),
     v_acceptance_criteria, 'awaiting_payment_activation')
  on conflict (quote_request_id) do update
    set quote_request_id = excluded.quote_request_id
  returning id into v_order_id;

  insert into public.professional_service_quote_events
    (quote_request_id, actor_id, event_type, event_data)
  values (p_quote_request_id, auth.uid(), 'offer_accepted',
    jsonb_build_object('accepted_amount',v_quote.offer_amount,'project_order_id',v_order_id));

  return jsonb_build_object(
    'success',true,
    'quote_request_id',p_quote_request_id,
    'project_order_id',v_order_id,
    'status','accepted',
    'agreed_amount',v_quote.offer_amount,
    'next_step','booking_lifecycle_pending',
    'payment_status','payment_not_enabled'
  );
end;
$function$;

revoke all on function public.create_professional_quote_request(uuid,text) from public, anon;
revoke all on function public.submit_professional_quote_offer(uuid,bigint,text,timestamptz) from public, anon;
revoke all on function public.accept_professional_quote_offer(uuid) from public, anon;
grant execute on function public.create_professional_quote_request(uuid,text) to authenticated;
grant execute on function public.submit_professional_quote_offer(uuid,bigint,text,timestamptz) to authenticated;
grant execute on function public.accept_professional_quote_offer(uuid) to authenticated;

commit;
