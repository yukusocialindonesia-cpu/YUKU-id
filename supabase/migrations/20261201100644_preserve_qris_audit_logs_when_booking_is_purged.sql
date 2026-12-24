alter table public.qris_payment_audit_logs drop constraint if exists qris_payment_audit_logs_booking_id_fkey;
alter table public.qris_payment_audit_logs add constraint qris_payment_audit_logs_booking_id_fkey foreign key (booking_id) references public.bookings(id) on delete set null;
