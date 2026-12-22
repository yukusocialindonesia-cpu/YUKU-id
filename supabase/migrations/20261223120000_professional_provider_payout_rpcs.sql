-- Trusted RPCs for Professional Provider payout requests and Admin settlement.
-- Feature branch only. Depends on 20261223110000_professional_provider_finance_phase_a.sql.
-- No external bank transfer is initiated here; Admin records a manual transfer result.

alter table public.professional_provider_payout_requests
  add column if not exists payout_reference text,
  add column if not exists admin_note text;

alter table public.professional_provider_earnings
  drop constraint if exists professional_provider_earnings_status_check;
alter table public.professional_provider_earnings
  add constraint professional_provider_earnings_status_check
  check (status in ('held','available','allocated','partially_allocated','partially_paid','paid','voided'));

create table if not exists public.professional_provider_payout_status_history (
  id uuid primary key default gen_random_uuid(),
  payout_request_id uuid not null references public.professional_provider_payout_requests(id) on delete restrict,
  actor_user_id uuid,
  actor_role text not null check (actor_role in ('provider','admin','system')),
  from_status text,
  to_status text not null,
  transfer_reference text,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists professional_provider_payout_history_request_idx
  on public.professional_provider_payout_status_history(payout_request_id, created_at desc);

grant select on public.professional_provider_earnings,
  public.professional_provider_payout_requests,
  public.professional_provider_payout_allocations,
  public.professional_provider_payout_status_history
to authenticated;


alter table public.professional_provider_payout_status_history enable row level security;

drop policy if exists professional_provider_payout_history_owner_or_finance_read
  on public.professional_provider_payout_status_history;
create policy professional_provider_payout_history_owner_or_finance_read
  on public.professional_provider_payout_status_history for select to authenticated
  using (
    exists (
      select 1
      from public.professional_provider_payout_requests p
      where p.id = payout_request_id
        and p.provider_id = (select auth.uid())
    )
    or public.has_admin_permission('finance')
  );

create or replace function public.request_professional_provider_payout(
  p_amount bigint,
  p_bank_name text,
  p_bank_account_number text,
  p_bank_account_holder_name text,
  p_idempotency_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_profile public.professional_provider_profiles%rowtype;
  v_existing public.professional_provider_payout_requests%rowtype;
  v_payout_id uuid;
  v_payout_number text;
  v_remaining bigint;
  v_earning record;
  v_take bigint;
begin
  if v_actor is null then
    raise exception 'Authentication required.';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Nominal pencairan harus lebih besar dari nol.';
  end if;
  if p_idempotency_key is null then
    raise exception 'Kunci idempotensi wajib tersedia.';
  end if;
  if char_length(trim(coalesce(p_bank_name, ''))) not between 2 and 100
     or char_length(trim(coalesce(p_bank_account_number, ''))) not between 5 and 40
     or char_length(trim(coalesce(p_bank_account_holder_name, ''))) not between 2 and 150 then
    raise exception 'Data rekening bank tidak valid.';
  end if;

  select * into v_profile
  from public.professional_provider_profiles
  where user_id = v_actor
  for update;

  if not found
     or v_profile.review_status <> 'approved'
     or v_profile.is_profile_complete is not true
     or not exists (
       select 1
       from public.users u
       join public.user_identities ui on ui.id = u.id
       where u.id = v_actor
         and u.account_status::text = 'active'
         and u.is_verified_18 is true
         and lower(trim(ui.full_legal_name)) = lower(trim(p_bank_account_holder_name))
     ) then
    raise exception 'Hanya penyedia Jasa Profesional aktif dan disetujui yang dapat meminta pencairan.';
  end if;

  select * into v_existing
  from public.professional_provider_payout_requests
  where provider_id = v_actor
    and idempotency_key = p_idempotency_key
  for update;

  if found then
    if v_existing.amount <> p_amount
       or v_existing.bank_name <> trim(p_bank_name)
       or v_existing.bank_account_number <> trim(p_bank_account_number)
       or v_existing.bank_account_holder_name <> trim(p_bank_account_holder_name) then
      raise exception 'Kunci idempotensi sudah digunakan untuk permintaan yang berbeda.';
    end if;
    return v_existing.id;
  end if;

  select coalesce(sum(available_amount), 0)::bigint
  into v_remaining
  from public.professional_provider_earnings
  where provider_id = v_actor
    and status in ('available', 'partially_allocated', 'partially_paid')
    and available_amount > 0;

  if p_amount > v_remaining then
    raise exception 'Saldo tersedia tidak mencukupi. Tersedia Rp%, diminta Rp%.', v_remaining, p_amount;
  end if;

  v_payout_number := 'YKPP' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));

  insert into public.professional_provider_payout_requests (
    payout_number, provider_id, amount, bank_name,
    bank_account_number, bank_account_holder_name, idempotency_key
  ) values (
    v_payout_number, v_actor, p_amount, trim(p_bank_name),
    trim(p_bank_account_number), trim(p_bank_account_holder_name), p_idempotency_key
  )
  returning id into v_payout_id;

  v_remaining := p_amount;

  for v_earning in
    select id, available_amount
    from public.professional_provider_earnings
    where provider_id = v_actor
      and status in ('available', 'partially_allocated', 'partially_paid')
      and available_amount > 0
    order by created_at asc, id asc
    for update
  loop
    exit when v_remaining = 0;
    v_take := least(v_remaining, v_earning.available_amount);

    insert into public.professional_provider_payout_allocations (
      payout_request_id, earning_id, allocated_amount, status
    ) values (
      v_payout_id, v_earning.id, v_take, 'reserved'
    );

    update public.professional_provider_earnings
    set available_amount = available_amount - v_take,
        allocated_amount = allocated_amount + v_take,
        status = case
          when available_amount - v_take > 0 then 'partially_allocated'
          when paid_amount > 0 then 'partially_paid'
          else 'allocated'
        end,
        updated_at = now()
    where id = v_earning.id;

    v_remaining := v_remaining - v_take;
  end loop;

  if v_remaining <> 0 then
    raise exception 'Saldo berubah saat alokasi; permintaan pencairan dibatalkan.';
  end if;

  insert into public.professional_provider_payout_status_history (
    payout_request_id, actor_user_id, actor_role, from_status, to_status, note
  ) values (
    v_payout_id, v_actor, 'provider', null, 'requested', 'Permintaan pencairan diajukan.'
  );

  return v_payout_id;
end;
$function$;

create or replace function public.admin_process_professional_provider_payout(
  p_payout_request_id uuid,
  p_decision text,
  p_transfer_reference text default null,
  p_admin_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_payout public.professional_provider_payout_requests%rowtype;
  v_allocation record;
  v_booking record;
  v_old_status text;
begin
  if v_actor is null or not public.has_admin_permission('finance') then
    raise exception 'Akses ditolak: hak Finance Admin diperlukan.';
  end if;

  if p_decision is null or p_decision not in ('processing', 'completed', 'rejected', 'failed') then
    raise exception 'Keputusan pencairan tidak valid.';
  end if;
  if p_decision in ('rejected', 'failed')
     and char_length(trim(coalesce(p_admin_note, ''))) < 10 then
    raise exception 'Catatan penolakan/kegagalan minimal 10 karakter.';
  end if;
  if p_decision = 'completed'
     and char_length(trim(coalesce(p_transfer_reference, ''))) < 4 then
    raise exception 'Referensi transfer wajib diisi untuk pencairan selesai.';
  end if;

  select * into v_payout
  from public.professional_provider_payout_requests
  where id = p_payout_request_id
  for update;

  if not found then
    raise exception 'Permintaan pencairan tidak ditemukan.';
  end if;

  v_old_status := v_payout.payout_status;

  if v_old_status = p_decision then
    return v_payout.id;
  end if;

  if v_old_status not in ('requested', 'processing')
     or (p_decision = 'processing' and v_old_status <> 'requested')
     or (p_decision = 'completed' and v_old_status <> 'processing') then
    raise exception 'Perubahan status pencairan tidak diizinkan dari status % ke %.', v_old_status, p_decision;
  end if;

  if p_decision = 'completed' then
    if (
      select coalesce(sum(a.allocated_amount), 0)
      from public.professional_provider_payout_allocations a
      where a.payout_request_id = v_payout.id
        and a.status = 'reserved'
    ) <> v_payout.amount then
      raise exception 'Total alokasi saldo tidak sama dengan nominal pencairan.';
    end if;

    -- Lock source bookings first, matching dispute handlers' booking-first order.
    for v_booking in
      select b.id, b.status, b.booking_kind,
             b.professional_provider_id_snapshot,
             e.provider_id as earning_provider_id,
             s.provider_id as service_provider_id
      from public.bookings b
      join public.professional_provider_earnings e
        on e.booking_id = b.id
      join public.professional_provider_payout_allocations a
        on a.earning_id = e.id
      join public.professional_talent_services s
        on s.id = b.professional_talent_service_id
      where a.payout_request_id = v_payout.id
        and a.status = 'reserved'
      order by b.id
      for update of b
    loop
      if v_booking.booking_kind::text <> 'professional_service'
         or v_booking.professional_provider_id_snapshot <> v_payout.provider_id
         or v_booking.earning_provider_id <> v_payout.provider_id
         or v_booking.service_provider_id <> v_payout.provider_id then
        raise exception 'Identitas booking dan penyedia pada alokasi pencairan tidak cocok.';
      elsif v_booking.status::text = 'disputed_hold'
         or exists (
           select 1
           from public.reports_complaints rc
           where rc.booking_id = v_booking.id
             and rc.status::text in ('open', 'investigating')
         ) then
        raise exception 'Pencairan ditahan karena booking terkait sedang disengketakan.';
      elsif v_booking.status::text <> 'completed' then
        raise exception 'Pencairan ditahan karena pekerjaan belum berstatus selesai.';
      end if;
    end loop;

    for v_allocation in
      select a.id, a.earning_id, a.allocated_amount, e.provider_id,
             e.allocated_amount as earning_allocated, e.provider_share_amount, e.status as earning_status
      from public.professional_provider_payout_allocations a
      join public.professional_provider_earnings e on e.id = a.earning_id
      where a.payout_request_id = v_payout.id
        and a.status = 'reserved'
      order by a.earning_id
      for update of e, a
    loop
      if v_allocation.provider_id <> v_payout.provider_id
         or v_allocation.earning_allocated < v_allocation.allocated_amount
         or v_allocation.earning_status not in ('allocated', 'partially_allocated', 'partially_paid') then
        raise exception 'Alokasi saldo tidak konsisten; pencairan dibatalkan.';
      end if;

      update public.professional_provider_earnings
      set allocated_amount = allocated_amount - v_allocation.allocated_amount,
          paid_amount = paid_amount + v_allocation.allocated_amount,
          status = case
            when held_amount > 0 then 'held'
            when available_amount > 0 or allocated_amount - v_allocation.allocated_amount > 0 then 'partially_allocated'
            when paid_amount + v_allocation.allocated_amount >= provider_share_amount then 'paid'
            else 'partially_paid'
          end,
          updated_at = now()
      where id = v_allocation.earning_id;

      update public.professional_provider_payout_allocations
      set status = 'paid'
      where id = v_allocation.id;
    end loop;

  elsif p_decision in ('rejected', 'failed') then
    for v_allocation in
      select a.id, a.earning_id, a.allocated_amount, e.provider_id,
             e.allocated_amount as earning_allocated
      from public.professional_provider_payout_allocations a
      join public.professional_provider_earnings e on e.id = a.earning_id
      where a.payout_request_id = v_payout.id
        and a.status = 'reserved'
      order by a.earning_id
      for update of e, a
    loop
      if v_allocation.provider_id <> v_payout.provider_id
         or v_allocation.earning_allocated < v_allocation.allocated_amount then
        raise exception 'Alokasi saldo tidak konsisten; pelepasan pencairan dibatalkan.';
      end if;

      update public.professional_provider_earnings
      set allocated_amount = allocated_amount - v_allocation.allocated_amount,
          available_amount = available_amount + v_allocation.allocated_amount,
          status = case
            when held_amount > 0 then 'held'
            when allocated_amount - v_allocation.allocated_amount > 0 then 'partially_allocated'
            when available_amount + v_allocation.allocated_amount > 0 and paid_amount > 0 then 'partially_paid'
            when available_amount + v_allocation.allocated_amount > 0 then 'available'
            when paid_amount > 0 then 'paid'
            else 'held'
          end,
          updated_at = now()
      where id = v_allocation.earning_id;

      update public.professional_provider_payout_allocations
      set status = 'released'
      where id = v_allocation.id;
    end loop;
  end if;

  update public.professional_provider_payout_requests
  set payout_status = p_decision,
      payout_reference = case when p_decision = 'completed' then trim(p_transfer_reference) else payout_reference end,
      admin_note = nullif(trim(coalesce(p_admin_note, '')), ''),
      processed_by_admin_id = v_actor,
      updated_at = now()
  where id = v_payout.id;

  insert into public.professional_provider_payout_status_history (
    payout_request_id, actor_user_id, actor_role, from_status, to_status,
    transfer_reference, note
  ) values (
    v_payout.id, v_actor, 'admin', v_old_status, p_decision,
    nullif(trim(coalesce(p_transfer_reference, '')), ''),
    nullif(trim(coalesce(p_admin_note, '')), '')
  );

  return v_payout.id;
end;
$function$;

revoke all on function public.request_professional_provider_payout(bigint, text, text, text, uuid) from public, anon;
grant execute on function public.request_professional_provider_payout(bigint, text, text, text, uuid) to authenticated;

revoke all on function public.admin_process_professional_provider_payout(uuid, text, text, text) from public, anon;
grant execute on function public.admin_process_professional_provider_payout(uuid, text, text, text) to authenticated;

-- No payout is initiated automatically. Admin must confirm an external bank transfer.
