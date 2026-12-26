CREATE OR REPLACE FUNCTION public.notify_admin_talent_service_pending()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_event_key text;
BEGIN
  BEGIN
    IF NEW.approval_status = 'pending'
       AND (
         CASE
           WHEN TG_OP = 'INSERT' THEN TRUE
           ELSE OLD.approval_status IS DISTINCT FROM NEW.approval_status
         END
       ) THEN
      -- A stable key per service row prevents duplicate alerts for the same
      -- submission while keeping separate services from the same Talent distinct.
      v_event_key := 'talent-service-pending:' || NEW.id::text;
      PERFORM pg_advisory_xact_lock(hashtextextended(v_event_key, 0));

      IF NOT EXISTS (
        SELECT 1
        FROM public.notifications n
        WHERE n.metadata ->> 'event_key' = v_event_key
      ) THEN
        PERFORM public.notify_all_admins(
          'Pengajuan Layanan Talent Baru',
          'Ada layanan talent yang menunggu persetujuan Admin.',
          'system_alert'::public.notification_type,
          jsonb_build_object(
            'talent_id', NEW.talent_id,
            'talent_service_id', NEW.id,
            'route', '/admin',
            'event', 'talent_service_pending',
            'event_key', v_event_key
          )
        );
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'notify_admin_talent_service_pending gagal: %', SQLERRM;
  END;

  RETURN NEW;
END;
$function$;
