-- Route new-booking alerts through the scoped Admin notification fan-out.
-- Super Admins receive all events; scoped Admins with booking permission receive these alerts.
CREATE OR REPLACE FUNCTION public.notify_all_admins(
  p_title character varying,
  p_message text,
  p_type public.notification_type,
  p_metadata jsonb DEFAULT NULL::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_permission_key text;
  v_super_admin_only boolean := false;
BEGIN
  v_permission_key := CASE p_title
    WHEN 'Booking Baru YUKU' THEN 'booking'
    WHEN 'Uang Masuk: Bukti QRIS Menunggu Verifikasi' THEN 'finance'
    WHEN 'Uang Masuk: Bukti Transfer Bank Menunggu Verifikasi' THEN 'finance'
    WHEN 'Uang Masuk: Pembayaran Xendit Diterima' THEN 'finance'
    WHEN 'Permintaan Pencairan Dana Baru' THEN 'finance'
    WHEN 'Permintaan Refund Baru' THEN 'finance'
    WHEN 'e-KTP Baru Menunggu Verifikasi' THEN 'talent'
    WHEN 'Pengajuan Layanan Talent Baru' THEN 'talent'
    WHEN 'Laporan Insiden Baru' THEN 'support'
    WHEN 'Pengajuan Merchant Partner Baru' THEN NULL
    WHEN 'Promo Merchant Baru Menunggu Review' THEN NULL
    ELSE NULL
  END;

  IF p_title IN ('Pengajuan Merchant Partner Baru', 'Promo Merchant Baru Menunggu Review') THEN
    v_super_admin_only := true;
  END IF;

  IF v_permission_key IS NULL AND NOT v_super_admin_only THEN
    RAISE EXCEPTION 'No Admin permission mapping for notification title: %', p_title;
  END IF;

  INSERT INTO public.notifications (user_id, title, message, type, metadata)
  SELECT u.id, p_title, p_message, p_type, p_metadata
  FROM public.users u
  WHERE u.role = 'admin'::public.user_role_type
    AND private.is_active_admin(u.id)
    AND (
      (v_super_admin_only AND private.is_super_admin(u.id))
      OR
      (
        NOT v_super_admin_only
        AND (
          private.is_super_admin(u.id)
          OR EXISTS (
            SELECT 1
            FROM private.admin_permissions ap
            WHERE ap.admin_user_id = u.id
              AND ap.permission_key = v_permission_key
          )
        )
      )
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_admin_on_new_booking()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  PERFORM public.notify_all_admins(
    'Booking Baru YUKU',
    'Ada booking baru dengan kode ' || COALESCE(NEW.booking_code, NEW.id::text) || '. Silakan periksa dashboard Admin.',
    'booking_update'::public.notification_type,
    jsonb_build_object(
      'booking_id', NEW.id,
      'booking_code', NEW.booking_code,
      'route', '/admin'
    )
  );
  RETURN NEW;
END;
$function$;
