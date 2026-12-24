ALTER TABLE public.bookings DROP CONSTRAINT bookings_service_id_fkey;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.talent_services(id) ON DELETE SET NULL;
