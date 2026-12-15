-- Prevent duplicate Admin alerts when one Talent submits multiple services
-- in the same database transaction.
--
-- Keep one notification per Talent + transaction while preserving independent
-- review records for every talent_services row. Separate submissions in
-- separate transactions still generate separate notifications.

CREATE OR REPLACE FUNCTION public.notify_admin_talent_service_pending()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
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
      -- A multi-row INSERT/UPDATE fires this row trigger once per service.
      -- Use the transaction ID and Talent ID as an idempotency key so the
      -- same submission only creates one Admin alert.
      v_event_key := txid_current()::text || ':talent-service-pending:' || NEW.talent_id::text;

      -- Serialize concurrent trigger invocations for the same event key.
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
$$;

COMMENT ON FUNCTION public.notify_admin_talent_service_pending() IS
  'Creates one Admin notification per Talent submission transaction, even when multiple talent_services rows are inserted or moved to pending together.';
