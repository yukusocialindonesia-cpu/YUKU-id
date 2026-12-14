-- Notify the Customer when the existing 15-minute unpaid reservation expires.
-- Correct the Talent completion message to match immediate escrow release policy.
-- Replaces the full trigger function so no deployed function-body string patching is needed.

create or replace function public.notify_on_booking_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'paid_held_in_escrow' then
    perform public.create_in_app_notification(
      new.talent_id,
      'Pesanan Baru Siap Dikonfirmasi',
      'Booking ' || new.booking_code || ' telah dibayar Customer. Segera konfirmasi jadwal di Dashboard Talent.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', new.id, 'booking_code', new.booking_code, 'route', '/dashboard-talent')
    );
    perform public.create_in_app_notification(
      new.customer_id,
      'Pembayaran Diterima (Escrow)',
      'Pembayaran untuk booking ' || new.booking_code || ' telah diamankan di escrow YUKU.',
      'payment_status'::public.notification_type,
      jsonb_build_object('booking_id', new.id, 'booking_code', new.booking_code, 'route', '/riwayat-booking')
    );
  elsif new.status = 'confirmed_by_talent' then
    perform public.create_in_app_notification(
      new.customer_id,
      'Booking Dikonfirmasi Talent',
      'Talent telah mengonfirmasi jadwal untuk booking ' || new.booking_code || '.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', new.id, 'booking_code', new.booking_code, 'route', '/riwayat-booking')
    );
  elsif new.status = 'in_progress' then
    perform public.create_in_app_notification(
      new.customer_id,
      'Sesi Aktivitas Dimulai',
      'Sesi untuk booking ' || new.booking_code || ' sedang berlangsung.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', new.id, 'booking_code', new.booking_code, 'route', '/riwayat-booking')
    );
  elsif new.status = 'completed' then
    perform public.create_in_app_notification(
      new.customer_id,
      'Sesi Selesai — Beri Ulasan',
      'Sesi booking ' || new.booking_code || ' telah selesai. Anda dapat memberikan rating dan ulasan di Riwayat Booking.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', new.id, 'booking_code', new.booking_code, 'route', '/riwayat-booking')
    );
    perform public.create_in_app_notification(
      new.talent_id,
      'Sesi Selesai & Dana Masuk Proses Escrow',
      'Sesi booking ' || new.booking_code || ' selesai. Dana 80% akan tersedia di saldo Talent setelah pelepasan escrow selesai, selama tidak ada laporan aktif.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', new.id, 'booking_code', new.booking_code, 'route', '/dashboard-talent')
    );
  elsif new.status = 'expired' and old.status = 'pending_payment' then
    perform public.create_in_app_notification(
      new.customer_id,
      'Booking Kedaluwarsa',
      'Reservasi booking ' || new.booking_code || ' ditutup otomatis karena batas waktu pembayaran 15 menit telah berakhir. Jika Anda sudah mengirim bukti pembayaran atau saldo terpotong, jangan lakukan pembayaran ulang; hubungi Admin YUKU untuk pemeriksaan.',
      'payment_status'::public.notification_type,
      jsonb_build_object('booking_id', new.id, 'booking_code', new.booking_code, 'route', '/riwayat-booking')
    );
  elsif new.status = 'cancelled_by_talent' then
    perform public.create_in_app_notification(
      new.customer_id,
      'Booking Dibatalkan Talent',
      'Booking ' || new.booking_code || ' dibatalkan oleh Talent.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', new.id, 'booking_code', new.booking_code, 'route', '/riwayat-booking')
    );
  elsif new.status = 'cancelled_by_customer' and old.status <> 'pending_payment' then
    perform public.create_in_app_notification(
      new.talent_id,
      'Booking Dibatalkan Customer',
      'Booking ' || new.booking_code || ' dibatalkan oleh Customer.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', new.id, 'booking_code', new.booking_code, 'route', '/dashboard-talent')
    );
  elsif new.status = 'disputed_hold' then
    perform public.create_in_app_notification(
      new.customer_id,
      'Booking Ditahan untuk Peninjauan',
      'Status booking ' || new.booking_code || ' ditahan sementara oleh Tim Keamanan YUKU.',
      'system_alert'::public.notification_type,
      jsonb_build_object('booking_id', new.id, 'booking_code', new.booking_code, 'route', '/riwayat-booking')
    );
    perform public.create_in_app_notification(
      new.talent_id,
      'Booking Ditahan untuk Peninjauan',
      'Status booking ' || new.booking_code || ' ditahan sementara oleh Tim Keamanan YUKU.',
      'system_alert'::public.notification_type,
      jsonb_build_object('booking_id', new.id, 'booking_code', new.booking_code, 'route', '/dashboard-talent')
    );
  end if;

  return new;
end;
$function$;
