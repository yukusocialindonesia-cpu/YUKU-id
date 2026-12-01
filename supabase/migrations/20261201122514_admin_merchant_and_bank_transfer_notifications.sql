-- Add Admin notifications for Merchant Partner review queues and manual bank-transfer proofs.
-- Existing Talent service, e-KTP, professional-service and QRIS notifications remain unchanged.

create or replace function public.notify_all_admins(
  p_title character varying,
  p_message text,
  p_type public.notification_type,
  p_metadata jsonb default null::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_permission_key text;
  v_super_admin_only boolean := false;
begin
  v_permission_key := case p_title
    when 'Uang Masuk: Bukti QRIS Menunggu Verifikasi' then 'finance'
    when 'Uang Masuk: Bukti Transfer Bank Menunggu Verifikasi' then 'finance'
    when 'Uang Masuk: Pembayaran Xendit Diterima' then 'finance'
    when 'Permintaan Pencairan Dana Baru' then 'finance'
    when 'Permintaan Refund Baru' then 'finance'
    when 'e-KTP Baru Menunggu Verifikasi' then 'talent'
    when 'Pengajuan Layanan Talent Baru' then 'talent'
    when 'Laporan Insiden Baru' then 'support'
    when 'Pengajuan Merchant Partner Baru' then null
    when 'Promo Merchant Baru Menunggu Review' then null
    else null
  end;

  if p_title in ('Pengajuan Merchant Partner Baru', 'Promo Merchant Baru Menunggu Review') then
    v_super_admin_only := true;
  end if;

  if v_permission_key is null and not v_super_admin_only then
    raise exception 'No Admin permission mapping for notification title: %', p_title;
  end if;

  insert into public.notifications (user_id, title, message, type, metadata)
  select u.id, p_title, p_message, p_type, p_metadata
  from public.users u
  where u.role = 'admin'::public.user_role_type
    and private.is_active_admin(u.id)
    and (
      (v_super_admin_only and private.is_super_admin(u.id))
      or
      (
        not v_super_admin_only
        and (
          private.is_super_admin(u.id)
          or exists (
            select 1
            from private.admin_permissions ap
            where ap.admin_user_id = u.id
              and ap.permission_key = v_permission_key
          )
        )
      )
    );
end;
$function$;

create or replace function public.notify_admin_merchant_business_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.review_status = 'pending_review'
     and (
       case when tg_op = 'INSERT'
         then true
         else old.review_status is distinct from new.review_status
       end
     ) then
    perform public.notify_all_admins(
      'Pengajuan Merchant Partner Baru',
      'Ada pengajuan bisnis Merchant Partner yang menunggu pemeriksaan.',
      'system_alert'::public.notification_type,
      jsonb_build_object(
        'route', '/admin/merchant-partners',
        'business_id', new.id,
        'event', 'merchant_business_submitted'
      )
    );
  end if;
  return new;
exception when others then
  raise warning 'notify_admin_merchant_business_pending failed: %', sqlerrm;
  return new;
end;
$function$;

revoke all on function public.notify_admin_merchant_business_pending() from public, anon, authenticated;

drop trigger if exists trg_notify_admin_merchant_business_pending on public.merchant_businesses;
create trigger trg_notify_admin_merchant_business_pending
after insert or update of review_status on public.merchant_businesses
for each row execute function public.notify_admin_merchant_business_pending();

create or replace function public.notify_admin_merchant_offer_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_business_name text;
begin
  if new.status = 'pending_review'
     and (
       case when tg_op = 'INSERT'
         then true
         else old.status is distinct from new.status
       end
     ) then
    select mb.business_name
      into v_business_name
      from public.merchant_businesses mb
     where mb.id = new.business_id;

    perform public.notify_all_admins(
      'Promo Merchant Baru Menunggu Review',
      'Ada promo/penawaran baru dari Merchant Partner ' || coalesce(v_business_name, '') || ' yang menunggu pemeriksaan.',
      'system_alert'::public.notification_type,
      jsonb_build_object(
        'route', '/admin/merchant-partners',
        'business_id', new.business_id,
        'offer_id', new.id,
        'event', 'merchant_offer_submitted'
      )
    );
  end if;
  return new;
exception when others then
  raise warning 'notify_admin_merchant_offer_pending failed: %', sqlerrm;
  return new;
end;
$function$;

revoke all on function public.notify_admin_merchant_offer_pending() from public, anon, authenticated;

drop trigger if exists trg_notify_admin_merchant_offer_pending on public.merchant_offers;
create trigger trg_notify_admin_merchant_offer_pending
after insert or update of status on public.merchant_offers
for each row execute function public.notify_admin_merchant_offer_pending();

create or replace function public.notify_admin_bank_transfer_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_booking_code text;
begin
  if new.status = 'pending_review'
     and (
       case when tg_op = 'INSERT'
         then true
         else old.status is distinct from new.status
       end
     ) then
    select b.booking_code
      into v_booking_code
      from public.bookings b
     where b.id = new.booking_id;

    perform public.notify_all_admins(
      'Uang Masuk: Bukti Transfer Bank Menunggu Verifikasi',
      'Customer mengunggah bukti transfer bank untuk booking ' || coalesce(v_booking_code, '-') || '. Segera periksa dan verifikasi.',
      'payment_status'::public.notification_type,
      jsonb_build_object(
        'route', '/admin',
        'booking_id', new.booking_id,
        'booking_code', v_booking_code,
        'submission_id', new.id,
        'event', 'bank_transfer_proof_submitted'
      )
    );
  end if;
  return new;
exception when others then
  raise warning 'notify_admin_bank_transfer_pending failed: %', sqlerrm;
  return new;
end;
$function$;

revoke all on function public.notify_admin_bank_transfer_pending() from public, anon, authenticated;

drop trigger if exists trg_notify_admin_bank_transfer_pending on public.bank_transfer_submissions;
create trigger trg_notify_admin_bank_transfer_pending
after insert or update of status on public.bank_transfer_submissions
for each row execute function public.notify_admin_bank_transfer_pending();
