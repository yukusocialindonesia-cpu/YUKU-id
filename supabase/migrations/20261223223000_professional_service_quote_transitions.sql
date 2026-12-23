-- Complete the non-payment quote negotiation transitions and revalidate provider eligibility.
begin;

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
  for update;
  if not found then
    raise exception 'Permintaan penawaran tidak ditemukan.' using errcode = 'P0002';
  end if;
  if v_quote.provider_id <> auth.uid() then
    raise exception 'Hanya penyedia layanan yang dituju yang dapat memberi penawaran.' using errcode = '42501';
  end if;
  if v_quote.status <> 'requested' then
    raise exception 'Permintaan ini tidak lagi menunggu penawaran.' using errcode = '55000';
  end if;
  if not exists (
    select 1 from public.professional_provider_profiles p
    join public.users u on u.id=p.user_id
    where p.user_id=auth.uid() and p.review_status='approved'
      and p.is_profile_complete is true and u.account_status::text='active'
  ) then
    raise exception 'Akun penyedia belum memenuhi syarat untuk mengirim penawaran.' using errcode = '55000';
  end if;

  update public.professional_service_quote_requests
  set status='offered', offer_amount=p_offer_amount,
      offer_message=trim(p_offer_message), offer_expires_at=p_expires_at,
      offered_at=now(), updated_at=now()
  where id=p_quote_request_id;

  insert into public.professional_service_quote_events
    (quote_request_id,actor_id,event_type,event_data)
  values (p_quote_request_id,auth.uid(),'offered',
    jsonb_build_object('amount',p_offer_amount,'message',trim(p_offer_message),'expires_at',p_expires_at));

  return jsonb_build_object('success',true,'quote_request_id',p_quote_request_id,'status','offered');
end;
$function$;

create or replace function public.decline_professional_quote_request(
  p_quote_request_id uuid,
  p_reason text default null
) returns jsonb
language plpgsql security definer
set search_path = ''
set row_security = 'off'
as $function$
declare
  v_quote public.professional_service_quote_requests%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Login diperlukan.' using errcode = '28000';
  end if;
  select * into v_quote from public.professional_service_quote_requests
   where id=p_quote_request_id for update;
  if not found then raise exception 'Permintaan penawaran tidak ditemukan.' using errcode='P0002'; end if;
  if v_quote.provider_id <> auth.uid() then
    raise exception 'Hanya penyedia yang dituju yang dapat menolak permintaan.' using errcode='42501';
  end if;
  if v_quote.status <> 'requested' then
    raise exception 'Permintaan tidak lagi menunggu keputusan penyedia.' using errcode='55000';
  end if;
  update public.professional_service_quote_requests
    set status='declined',updated_at=now() where id=p_quote_request_id;
  insert into public.professional_service_quote_events(quote_request_id,actor_id,event_type,event_data)
    values(p_quote_request_id,auth.uid(),'declined',
      jsonb_build_object('reason',nullif(trim(coalesce(p_reason,'')),'')));
  return jsonb_build_object('success',true,'status','declined');
end;
$function$;

create or replace function public.withdraw_professional_quote_request(
  p_quote_request_id uuid
) returns jsonb
language plpgsql security definer
set search_path = ''
set row_security = 'off'
as $function$
declare
  v_quote public.professional_service_quote_requests%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Login diperlukan.' using errcode='28000';
  end if;
  select * into v_quote from public.professional_service_quote_requests
   where id=p_quote_request_id for update;
  if not found then raise exception 'Permintaan penawaran tidak ditemukan.' using errcode='P0002'; end if;
  if v_quote.customer_id <> auth.uid() then
    raise exception 'Hanya customer peminta yang dapat membatalkan permintaan.' using errcode='42501';
  end if;
  if v_quote.status not in ('requested','offered') then
    raise exception 'Permintaan tidak dapat dibatalkan pada status ini.' using errcode='55000';
  end if;
  update public.professional_service_quote_requests
    set status='withdrawn',updated_at=now() where id=p_quote_request_id;
  insert into public.professional_service_quote_events(quote_request_id,actor_id,event_type,event_data)
    values(p_quote_request_id,auth.uid(),'withdrawn','{}'::jsonb);
  return jsonb_build_object('success',true,'status','withdrawn');
end;
$function$;

revoke all on function public.decline_professional_quote_request(uuid,text) from public,anon;
revoke all on function public.withdraw_professional_quote_request(uuid) from public,anon;
grant execute on function public.decline_professional_quote_request(uuid,text) to authenticated;
grant execute on function public.withdraw_professional_quote_request(uuid) to authenticated;

commit;
