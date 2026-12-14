-- Contract: expired unpaid bookings notify the Customer and Talent copy matches escrow policy.
do $booking_expiry_notification_contract$
declare
  v_definition text;
begin
  v_definition := pg_get_functiondef('public.notify_on_booking_status_change()'::regprocedure);

  if v_definition is null then
    raise exception 'Booking status notification function is missing';
  end if;

  if position('new.status = ''expired'' and old.status = ''pending_payment''' in lower(v_definition)) = 0 then
    raise exception 'Expired booking notification must only run when pending_payment becomes expired';
  end if;

  if position('batas waktu pembayaran 15 menit telah berakhir' in lower(v_definition)) = 0 then
    raise exception 'Expired booking notification does not explain the 15-minute reservation expiry';
  end if;

  if position('jangan lakukan pembayaran ulang' in lower(v_definition)) = 0 then
    raise exception 'Expired booking notification must warn against duplicate payment';
  end if;

  if position('dana 80% akan tersedia di saldo talent setelah pelepasan escrow selesai' in lower(v_definition)) = 0 then
    raise exception 'Talent escrow notification copy is not aligned with the release policy';
  end if;

  if position('masa tunggu 24 jam' in lower(v_definition)) > 0 then
    raise exception 'Stale 24-hour escrow notification copy remains';
  end if;
end;
$booking_expiry_notification_contract$;
