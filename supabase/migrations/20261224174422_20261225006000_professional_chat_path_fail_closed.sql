-- Keep legacy booking chat isolated to Activity bookings.
-- Professional chat remains disabled until its participant and notification lifecycle is released.
BEGIN;

CREATE OR REPLACE FUNCTION public.guard_activity_only_booking_message_path()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking_id uuid;
  v_booking_kind text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_booking_id := OLD.booking_id;
  ELSE
    v_booking_id := NEW.booking_id;
  END IF;

  SELECT b.booking_kind
    INTO v_booking_kind
  FROM public.bookings AS b
  WHERE b.id = v_booking_id;

  IF NOT FOUND THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Booking chat tidak ditemukan.';
  END IF;

  IF v_booking_kind IS DISTINCT FROM 'activity' THEN
    RAISE EXCEPTION 'Jalur chat Jasa Profesional belum tersedia.';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_activity_only_booking_message_path()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_activity_only_booking_message_rows ON public.booking_messages;
CREATE TRIGGER trg_guard_activity_only_booking_message_rows
BEFORE INSERT OR UPDATE OR DELETE
ON public.booking_messages
FOR EACH ROW
EXECUTE FUNCTION public.guard_activity_only_booking_message_path();

DROP POLICY IF EXISTS booking_messages_select_participants ON public.booking_messages;
CREATE POLICY booking_messages_select_participants
ON public.booking_messages
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id = booking_messages.booking_id
      AND b.booking_kind = 'activity'
      AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid()))
      AND b.status IN (
        'paid_held_in_escrow',
        'confirmed_by_talent',
        'in_progress',
        'completed',
        'disputed_hold'
      )
  )
);

DROP POLICY IF EXISTS booking_messages_insert_participants ON public.booking_messages;
CREATE POLICY booking_messages_insert_participants
ON public.booking_messages
FOR INSERT
TO authenticated
WITH CHECK (
  sender_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id = booking_messages.booking_id
      AND b.booking_kind = 'activity'
      AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid()))
      AND b.status IN (
        'paid_held_in_escrow',
        'confirmed_by_talent',
        'in_progress'
      )
  )
);

DROP POLICY IF EXISTS booking_messages_update_read_recipient ON public.booking_messages;
CREATE POLICY booking_messages_update_read_recipient
ON public.booking_messages
FOR UPDATE
TO authenticated
USING (
  sender_id <> (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id = booking_messages.booking_id
      AND b.booking_kind = 'activity'
      AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid()))
      AND b.status IN (
        'paid_held_in_escrow',
        'confirmed_by_talent',
        'in_progress',
        'completed',
        'disputed_hold'
      )
  )
)
WITH CHECK (
  sender_id <> (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id = booking_messages.booking_id
      AND b.booking_kind = 'activity'
      AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid()))
      AND b.status IN (
        'paid_held_in_escrow',
        'confirmed_by_talent',
        'in_progress',
        'completed',
        'disputed_hold'
      )
  )
);

COMMENT ON FUNCTION public.guard_activity_only_booking_message_path() IS
  'Fail-closed guard for Professional booking messages. Activity chat remains unchanged until the Professional participant and notification lifecycle is released.';

COMMIT;
