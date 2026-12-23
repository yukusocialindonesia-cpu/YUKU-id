-- Revalidate the provider and project listing at the moment an offer is submitted.
-- A listing may be paused/rejected or an account suspended after the customer request.
-- Quote negotiation remains non-payment and does not create a booking.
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

  -- Lock and revalidate the exact listing captured by the request.
  select s.provider_id into v_listing_provider
  from public.professional_talent_services s
  where s.id = v_quote.service_id
    and s.provider_id = v_quote.provider_id
    and s.approval_status = 'approved'
    and s.is_active is true
    and s.pricing_unit = 'per_project'
  for share;

  if v_listing_provider is null then
    raise exception 'Layanan proyek sudah tidak aktif atau tidak memenuhi syarat.' using errcode = '55000';
  end if;

  if not exists (
    select 1
    from public.professional_provider_profiles p
    join public.users u on u.id = p.user_id
    where p.user_id = v_quote.provider_id
      and p.review_status = 'approved'
      and p.is_profile_complete is true
      and u.account_status::text = 'active'
  ) then
    raise exception 'Akun penyedia belum memenuhi syarat untuk mengirim penawaran.' using errcode = '55000';
  end if;

  update public.professional_service_quote_requests
  set status = 'offered', offer_amount = p_offer_amount,
      offer_message = trim(p_offer_message), offer_expires_at = p_expires_at,
      offered_at = now(), updated_at = now()
  where id = p_quote_request_id;

  insert into public.professional_service_quote_events
    (quote_request_id, actor_id, event_type, event_data)
  values (p_quote_request_id, auth.uid(), 'offered',
    jsonb_build_object('amount',p_offer_amount,'message',trim(p_offer_message),'expires_at',p_expires_at));

  return jsonb_build_object('success',true,'quote_request_id',p_quote_request_id,'status','offered');
end;
$function$;

revoke all on function public.submit_professional_quote_offer(uuid,bigint,text,timestamptz)
  from public, anon;
grant execute on function public.submit_professional_quote_offer(uuid,bigint,text,timestamptz)
  to authenticated;

commit;
