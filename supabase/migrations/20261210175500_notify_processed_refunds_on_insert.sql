-- Notify Customers when a Finance workflow inserts a refund directly as processed.
-- The existing trigger only handled UPDATE transitions, so retained-amount refunds
-- created by admin_resolve_customer_cancellation_case() were silent.
--
-- Safe to replay: the trigger is replaced, and each notification carries refund_id
-- so the function can avoid creating a second notification for the same refund.

CREATE OR REPLACE FUNCTION public.notify_refund_processed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code TEXT;
BEGIN
  IF NEW.status::TEXT <> 'processed' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.status::TEXT IS NOT DISTINCT FROM 'processed' THEN
    RETURN NEW;
  END IF;

  SELECT booking_code
  INTO v_code
  FROM public.bookings
  WHERE id = NEW.booking_id;

  -- Refund IDs are stable across retries. Do not create a duplicate notification
  -- if the same refund transition is observed again.
  IF EXISTS (
    SELECT 1
    FROM public.notifications n
    WHERE n.user_id = NEW.customer_id
      AND n.type = 'payment_status'::public.notification_type
      AND n.metadata ->> 'refund_id' = NEW.id::TEXT
  ) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (user_id, title, message, type, metadata)
  VALUES (
    NEW.customer_id,
    'Refund Telah Diproses',
    'Refund Rp ' || replace(to_char(NEW.refund_amount, 'FM999,999,999,999'), ',', '.') ||
      ' untuk booking ' || COALESCE(v_code, '') || ' telah dikembalikan.',
    'payment_status'::public.notification_type,
    jsonb_build_object(
      'refund_id', NEW.id,
      'booking_id', NEW.booking_id,
      'booking_code', v_code,
      'route', '/riwayat-booking'
    )
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_refund_processed ON public.refunds;
CREATE TRIGGER trg_notify_refund_processed
AFTER INSERT OR UPDATE ON public.refunds
FOR EACH ROW
EXECUTE FUNCTION public.notify_refund_processed();

COMMENT ON FUNCTION public.notify_refund_processed() IS
'Creates one Customer in-app notification when a refund is inserted as processed or transitions to processed. Uses refund_id metadata to deduplicate retries.';
