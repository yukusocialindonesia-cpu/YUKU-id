-- Separate private conversation thread for Professional project orders.
-- Project orders are not Activity bookings and must not be written to booking_messages.
BEGIN;

CREATE TABLE IF NOT EXISTS public.professional_project_order_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_order_id uuid NOT NULL REFERENCES public.professional_project_orders(id) ON DELETE RESTRICT,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 4000),
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS professional_project_order_messages_thread_idx
  ON public.professional_project_order_messages(project_order_id, created_at, id);

-- Realtime UPDATE events must retain project_order_id for filtered subscriptions.
ALTER TABLE public.professional_project_order_messages REPLICA IDENTITY FULL;

ALTER TABLE public.professional_project_order_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.professional_project_order_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.professional_project_order_messages TO authenticated;
GRANT INSERT (project_order_id, sender_id, message)
  ON TABLE public.professional_project_order_messages TO authenticated;
GRANT UPDATE (is_read)
  ON TABLE public.professional_project_order_messages TO authenticated;

-- The parent order table intentionally has no direct authenticated SELECT grant.
-- This scoped SECURITY DEFINER predicate lets RLS verify participant and status
-- without exposing order rows or granting broad access to the parent table.
CREATE OR REPLACE FUNCTION public.can_access_professional_project_order_chat(
  p_project_order_id uuid,
  p_for_send boolean DEFAULT false
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $project_chat_access$
  SELECT EXISTS (
    SELECT 1
    FROM public.professional_project_orders o
    WHERE o.id = p_project_order_id
      AND (o.customer_id = auth.uid() OR o.provider_id = auth.uid())
      AND (
        (p_for_send AND o.status IN (
          'in_progress','customer_review','admin_review_required',
          'completion_review','disputed_hold'
        ))
        OR
        (NOT p_for_send AND o.status IN (
          'in_progress','customer_review','admin_review_required',
          'completion_review','disputed_hold','completed','cancelled','refunded','partially_refunded'
        ))
      )
  );
$project_chat_access$;
REVOKE ALL ON FUNCTION public.can_access_professional_project_order_chat(uuid, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_professional_project_order_chat(uuid, boolean)
  TO authenticated;

DROP POLICY IF EXISTS professional_project_order_messages_select_participants
  ON public.professional_project_order_messages;
CREATE POLICY professional_project_order_messages_select_participants
ON public.professional_project_order_messages
FOR SELECT TO authenticated
USING (
  public.can_access_professional_project_order_chat(
    professional_project_order_messages.project_order_id, false
  )
);

DROP POLICY IF EXISTS professional_project_order_messages_insert_participants
  ON public.professional_project_order_messages;
CREATE POLICY professional_project_order_messages_insert_participants
ON public.professional_project_order_messages
FOR INSERT TO authenticated
WITH CHECK (
  sender_id = (SELECT auth.uid())
  AND public.can_access_professional_project_order_chat(
    professional_project_order_messages.project_order_id, true
  )
);

DROP POLICY IF EXISTS professional_project_order_messages_update_read_recipient
  ON public.professional_project_order_messages;
CREATE POLICY professional_project_order_messages_update_read_recipient
ON public.professional_project_order_messages
FOR UPDATE TO authenticated
USING (
  sender_id <> (SELECT auth.uid())
  AND public.can_access_professional_project_order_chat(
    professional_project_order_messages.project_order_id, false
  )
)
WITH CHECK (
  sender_id <> (SELECT auth.uid())
  AND public.can_access_professional_project_order_chat(
    professional_project_order_messages.project_order_id, false
  )
);

CREATE OR REPLACE FUNCTION public.notify_on_professional_project_order_message_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_customer_id uuid;
  v_provider_id uuid;
  v_recipient_id uuid;
  v_order_code text;
  v_route text;
BEGIN
  SELECT o.customer_id, o.provider_id, left(o.id::text, 8)
    INTO v_customer_id, v_provider_id, v_order_code
  FROM public.professional_project_orders o
  WHERE o.id = NEW.project_order_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF NEW.sender_id = v_customer_id THEN
    v_recipient_id := v_provider_id;
    v_route := '/dashboard-jasa-profesional';
  ELSIF NEW.sender_id = v_provider_id THEN
    v_recipient_id := v_customer_id;
    v_route := '/riwayat-booking';
  ELSE
    RETURN NEW;
  END IF;

  PERFORM public.create_in_app_notification(
    v_recipient_id,
    'Pesan Proyek Baru',
    'Anda menerima pesan baru pada pesanan proyek ' || upper(v_order_code) || '. Buka YUKU untuk membaca percakapan.',
    'booking_update'::public.notification_type,
    jsonb_build_object(
      'professional_project_order_id', NEW.project_order_id,
      'message_id', NEW.id,
      'route', v_route
    )
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_professional_project_order_message_insert
  ON public.professional_project_order_messages;
CREATE TRIGGER trg_notify_professional_project_order_message_insert
AFTER INSERT ON public.professional_project_order_messages
FOR EACH ROW EXECUTE FUNCTION public.notify_on_professional_project_order_message_insert();

DO $realtime$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime
        ADD TABLE public.professional_project_order_messages;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END IF;
END;
$realtime$;

COMMENT ON TABLE public.professional_project_order_messages IS
  'Private Customer-provider text conversation for Professional project orders; separate from Activity booking_messages.';
COMMENT ON FUNCTION public.notify_on_professional_project_order_message_insert() IS
  'Routes generic project-order chat notifications to the other order participant without copying private message content.';

COMMIT;
