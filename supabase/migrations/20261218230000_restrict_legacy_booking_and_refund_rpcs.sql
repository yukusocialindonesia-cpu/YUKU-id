-- Close legacy direct RPC entry points after all supported clients moved to
-- the service-aware booking RPC and method-aware Finance refund wrapper.
-- SECURITY DEFINER wrappers are owned by postgres, so their internal calls remain valid.

REVOKE ALL ON FUNCTION public.create_booking(
  uuid, text, public.booking_mode_type, timestamptz, numeric, text, text
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_process_refund(
  uuid, public.refund_status_type, text, text
) FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.create_booking(
  uuid, text, public.booking_mode_type, timestamptz, numeric, text, text
) IS
'Internal booking creation primitive. Client applications must call create_booking_for_service so approved service selection and service snapshot guards are applied.';

COMMENT ON FUNCTION public.admin_process_refund(
  uuid, public.refund_status_type, text, text
) IS
'Internal Finance refund primitive. Client applications must call admin_process_refund_with_method so refund method is recorded before processing.';
