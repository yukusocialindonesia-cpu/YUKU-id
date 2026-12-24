-- Customer/provider quote lifecycle for custom-scope Professional Services.
begin;
create table if not exists public.professional_service_quote_requests (
 id uuid primary key default gen_random_uuid(),
 service_id uuid not null references public.professional_talent_services(id) on delete restrict,
 customer_id uuid not null references auth.users(id) on delete restrict,
 provider_id uuid not null references public.professional_provider_profiles(user_id) on delete restrict,
 customer_brief text not null check (char_length(trim(customer_brief)) between 20 and 5000),
 status text not null default 'requested' check (status in ('requested','offered','accepted','declined','withdrawn','expired')),
 offer_amount bigint, offer_message text, offer_expires_at timestamptz, offered_at timestamptz, accepted_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint professional_quote_offer_consistency check (
 (status in ('offered','accepted') and offer_amount is not null and offer_amount > 0 and offer_message is not null and offered_at is not null)
 or status not in ('offered','accepted'))
);
create index if not exists idx_professional_quote_customer on public.professional_service_quote_requests(customer_id,created_at desc);
create index if not exists idx_professional_quote_provider on public.professional_service_quote_requests(provider_id,status,created_at desc);
create index if not exists idx_professional_quote_service on public.professional_service_quote_requests(service_id,created_at desc);
create table if not exists public.professional_service_quote_events (
 id bigint generated always as identity primary key,
 quote_request_id uuid not null references public.professional_service_quote_requests(id) on delete restrict,
 actor_id uuid references auth.users(id) on delete set null,
 event_type text not null check(event_type in ('requested','offered','offer_accepted','declined','withdrawn','expired')),
 event_data jsonb not null default '{}'::jsonb, created_at timestamptz not null default now());
create index if not exists idx_professional_quote_events_request on public.professional_service_quote_events(quote_request_id,created_at);
alter table public.professional_service_quote_requests enable row level security;
alter table public.professional_service_quote_events enable row level security;
revoke all on public.professional_service_quote_requests from anon,public;
revoke all on public.professional_service_quote_events from anon,public;
grant select on public.professional_service_quote_requests to authenticated;
grant select on public.professional_service_quote_events to authenticated;
drop policy if exists professional_quote_participant_read on public.professional_service_quote_requests;
create policy professional_quote_participant_read on public.professional_service_quote_requests for select to authenticated
 using(customer_id=(select auth.uid()) or provider_id=(select auth.uid()));
drop policy if exists professional_quote_event_participant_read on public.professional_service_quote_events;
create policy professional_quote_event_participant_read on public.professional_service_quote_events for select to authenticated
 using(exists(select 1 from public.professional_service_quote_requests q where q.id=quote_request_id and (q.customer_id=(select auth.uid()) or q.provider_id=(select auth.uid()))));
create or replace function public.create_professional_quote_request(p_service_id uuid,p_customer_brief text)
returns uuid language plpgsql security definer set search_path='' set row_security='off' as $f$
declare v_customer uuid:=auth.uid(); v_provider uuid; v_quote_id uuid;
begin
 if v_customer is null then raise exception 'Login diperlukan.' using errcode='28000'; end if;
 if char_length(trim(coalesce(p_customer_brief,''))) not between 20 and 5000 then raise exception 'Jelaskan kebutuhan minimal 20 karakter.' using errcode='22023'; end if;
 select s.provider_id into v_provider from public.professional_talent_services s
 join public.professional_provider_profiles p on p.user_id=s.provider_id join public.users u on u.id=p.user_id
 where s.id=p_service_id and s.approval_status='approved' and s.is_active is true and s.pricing_unit='per_project'
 and p.review_status='approved' and p.is_profile_complete is true and u.account_status::text='active' for share of s,p;
 if v_provider is null then raise exception 'Layanan profesional tidak tersedia.' using errcode='P0002'; end if;
 if v_provider=v_customer then raise exception 'Penyedia tidak dapat meminta penawaran dari layanannya sendiri.' using errcode='22023'; end if;
 insert into public.professional_service_quote_requests(service_id,customer_id,provider_id,customer_brief)
 values(p_service_id,v_customer,v_provider,trim(p_customer_brief)) returning id into v_quote_id;
 insert into public.professional_service_quote_events(quote_request_id,actor_id,event_type,event_data) values(v_quote_id,v_customer,'requested','{}'::jsonb);
 return v_quote_id;
end;$f$;
create or replace function public.submit_professional_quote_offer(p_quote_request_id uuid,p_offer_amount bigint,p_offer_message text,p_expires_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' set row_security='off' as $f$
declare v_quote public.professional_service_quote_requests%rowtype;
begin
 if auth.uid() is null then raise exception 'Login diperlukan.' using errcode='28000'; end if;
 if p_offer_amount is null or p_offer_amount<=0 or char_length(trim(coalesce(p_offer_message,''))) not between 10 and 2000 then raise exception 'Harga dan rincian penawaran wajib diisi dengan benar.' using errcode='22023'; end if;
 if p_expires_at is not null and p_expires_at<=now() then raise exception 'Masa berlaku penawaran harus di masa depan.' using errcode='22023'; end if;
 select * into v_quote from public.professional_service_quote_requests where id=p_quote_request_id for update;
 if not found then raise exception 'Permintaan penawaran tidak ditemukan.' using errcode='P0002'; end if;
 if v_quote.provider_id<>auth.uid() then raise exception 'Hanya penyedia layanan yang dituju yang dapat memberi penawaran.' using errcode='42501'; end if;
 if v_quote.status<>'requested' then raise exception 'Permintaan ini tidak lagi menunggu penawaran.' using errcode='55000'; end if;
 if not exists(select 1 from public.professional_talent_services s where s.id=v_quote.service_id and s.provider_id=v_quote.provider_id and s.approval_status='approved' and s.is_active is true and s.pricing_unit='per_project' for share) then raise exception 'Layanan proyek sudah tidak aktif atau tidak memenuhi syarat.' using errcode='55000'; end if;
 if not exists(select 1 from public.professional_provider_profiles p join public.users u on u.id=p.user_id where p.user_id=v_quote.provider_id and p.review_status='approved' and p.is_profile_complete is true and u.account_status::text='active') then raise exception 'Akun penyedia belum memenuhi syarat untuk mengirim penawaran.' using errcode='55000'; end if;
 update public.professional_service_quote_requests set status='offered',offer_amount=p_offer_amount,offer_message=trim(p_offer_message),offer_expires_at=p_expires_at,offered_at=now(),updated_at=now() where id=p_quote_request_id;
 insert into public.professional_service_quote_events(quote_request_id,actor_id,event_type,event_data) values(p_quote_request_id,auth.uid(),'offered',jsonb_build_object('amount',p_offer_amount,'message',trim(p_offer_message),'expires_at',p_expires_at));
 return jsonb_build_object('success',true,'quote_request_id',p_quote_request_id,'status','offered');
end;$f$;
create or replace function public.accept_professional_quote_offer(p_quote_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' set row_security='off' as $f$
declare v_quote public.professional_service_quote_requests%rowtype; v_listing_provider uuid;
begin
 if auth.uid() is null then raise exception 'Login diperlukan.' using errcode='28000'; end if;
 select * into v_quote from public.professional_service_quote_requests where id=p_quote_request_id for update;
 if not found then raise exception 'Penawaran tidak ditemukan.' using errcode='P0002'; end if;
 if v_quote.customer_id<>auth.uid() then raise exception 'Hanya customer peminta yang dapat menyetujui penawaran.' using errcode='42501'; end if;
 if v_quote.status<>'offered' then raise exception 'Penawaran tidak sedang menunggu persetujuan.' using errcode='55000'; end if;
 if v_quote.offer_expires_at is not null and v_quote.offer_expires_at<=now() then
 update public.professional_service_quote_requests set status='expired',updated_at=now() where id=p_quote_request_id;
 insert into public.professional_service_quote_events(quote_request_id,actor_id,event_type,event_data) values(p_quote_request_id,auth.uid(),'expired','{}'::jsonb);
 return jsonb_build_object('success',false,'status','expired','message','Penawaran sudah kedaluwarsa.'); end if;
 if not exists(select 1 from public.users u where u.id=auth.uid() and u.account_status::text='active') then raise exception 'Akun pelanggan tidak aktif dan tidak dapat menyetujui penawaran.' using errcode='42501'; end if;
 select s.provider_id into v_listing_provider from public.professional_talent_services s join public.professional_provider_profiles p on p.user_id=s.provider_id join public.users u on u.id=p.user_id
 where s.id=v_quote.service_id and s.provider_id=v_quote.provider_id and s.approval_status='approved' and s.is_active is true and s.pricing_unit='per_project'
 and p.review_status='approved' and p.is_profile_complete is true and u.account_status::text='active' for share of s,p;
 if v_listing_provider is null then raise exception 'Layanan atau akun penyedia sudah tidak tersedia; penawaran tidak dapat disetujui.' using errcode='55000'; end if;
 update public.professional_service_quote_requests set status='accepted',accepted_at=now(),updated_at=now() where id=p_quote_request_id;
 insert into public.professional_service_quote_events(quote_request_id,actor_id,event_type,event_data) values(p_quote_request_id,auth.uid(),'offer_accepted',jsonb_build_object('accepted_amount',v_quote.offer_amount));
 return jsonb_build_object('success',true,'quote_request_id',p_quote_request_id,'status','accepted','agreed_amount',v_quote.offer_amount,'next_step','booking_lifecycle_pending');
end;$f$;
revoke all on function public.create_professional_quote_request(uuid,text) from public,anon;
revoke all on function public.submit_professional_quote_offer(uuid,bigint,text,timestamptz) from public,anon;
revoke all on function public.accept_professional_quote_offer(uuid) from public,anon;
grant execute on function public.create_professional_quote_request(uuid,text) to authenticated;
grant execute on function public.submit_professional_quote_offer(uuid,bigint,text,timestamptz) to authenticated;
grant execute on function public.accept_professional_quote_offer(uuid) to authenticated;
comment on table public.professional_service_quote_requests is 'Negotiation only; accepted offers do not create bookings or authorize payment/payout.';
commit;
