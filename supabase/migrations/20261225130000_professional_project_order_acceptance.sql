-- Persist an immutable project-order snapshot when a customer accepts a quote.
-- This does NOT enable booking payment, QRIS, escrow release, refunds or payouts.
begin;

create table if not exists public.professional_project_orders (
  id uuid primary key default gen_random_uuid(),
  quote_request_id uuid not null unique references public.professional_service_quote_requests(id) on delete restrict,
  service_id uuid not null references public.professional_talent_services(id) on delete restrict,
  customer_id uuid not null references auth.users(id) on delete restrict,
  provider_id uuid not null references auth.users(id) on delete restrict,
  customer_brief text not null,
  agreed_amount bigint not null check (agreed_amount > 0),
  offer_message text not null,
  project_deliverables text[] not null default ARRAY[]::text[],
  included_revisions integer not null default 0 check (included_revisions between 0 and 20),
  acceptance_criteria text,
  customer_response_deadline timestamptz,
  status text not null default 'awaiting_payment_activation'
    check (status in ('awaiting_payment_activation','payment_pending','in_progress','customer_review','admin_review_required','completion_review','disputed_hold','completed','cancelled','refunded')),
  accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint professional_project_orders_distinct_parties check (customer_id <> provider_id)
);

create index if not exists professional_project_orders_customer_created_idx
  on public.professional_project_orders(customer_id, created_at desc);
create index if not exists professional_project_orders_provider_created_idx
  on public.professional_project_orders(provider_id, created_at desc);

alter table public.professional_project_orders enable row level security;
revoke all on public.professional_project_orders from public, anon, authenticated;
grant select, insert, update, delete on public.professional_project_orders to service_role;

create or replace function public.accept_professional_quote_offer(
  p_quote_request_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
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
  if v_quote.offer_amount is null or v_quote.offer_amount <= 0 or coalesce(btrim(v_quote.offer_message),'') = '' then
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
  join public.professional_provider_profiles p on p.user_id = s.provider_id
  join public.users u on u.id = p.user_id
  where s.id = v_quote.service_id
    and s.provider_id = v_quote.provider_id
    and s.approval_status = 'approved'
    and s.is_active is true
    and s.pricing_unit = 'per_project'
    and p.review_status = 'approved'
    and p.is_profile_complete is true
    and u.account_status::text = 'active'
  for share of s, p;

  if v_listing_provider is null then
    raise exception 'Layanan atau akun penyedia sudah tidak tersedia; penawaran tidak dapat disetujui.' using errcode = '55000';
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

revoke all on function public.accept_professional_quote_offer(uuid) from public, anon;
grant execute on function public.accept_professional_quote_offer(uuid) to authenticated;

commit;
