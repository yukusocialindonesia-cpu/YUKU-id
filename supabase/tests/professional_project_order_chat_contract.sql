-- Verify the separate Professional project-order conversation is private and scoped.
DO $test$
DECLARE
  v_policy text;
  v_function text;
  v_access_function text;
BEGIN
  IF to_regclass('public.professional_project_order_messages') IS NULL THEN
    RAISE EXCEPTION 'Professional project-order chat table is missing.';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.professional_project_order_messages'::regclass) THEN
    RAISE EXCEPTION 'Professional project-order chat RLS must be enabled.';
  END IF;

  IF (SELECT relreplident FROM pg_class WHERE oid='public.professional_project_order_messages'::regclass) <> 'f' THEN
    RAISE EXCEPTION 'Project-order chat must retain full row identity for filtered Realtime events.';
  END IF;

  IF has_table_privilege('authenticated','public.professional_project_order_messages','DELETE')
     OR has_table_privilege('authenticated','public.professional_project_order_messages','TRUNCATE') THEN
    RAISE EXCEPTION 'Authenticated users must not delete or truncate project-order messages.';
  END IF;

  SELECT string_agg(coalesce(qual,'') || ' ' || coalesce(with_check,''),' ')
    INTO v_policy
  FROM pg_policies
  WHERE schemaname='public'
    AND tablename='professional_project_order_messages';

  IF v_policy IS NULL
     OR position('can_access_professional_project_order_chat' IN v_policy)=0
     THEN
    RAISE EXCEPTION 'Project-order chat policies must authorize only the order participants and valid lifecycle states.';
  END IF;

  SELECT pg_get_functiondef('public.notify_on_professional_project_order_message_insert()'::regprocedure)
    INTO v_function;

  SELECT pg_get_functiondef('public.can_access_professional_project_order_chat(uuid,boolean)'::regprocedure)
    INTO v_access_function;

  IF v_access_function IS NULL
     OR position('professional_project_orders' IN v_access_function)=0
     OR position('customer_id' IN v_access_function)=0
     OR position('provider_id' IN v_access_function)=0
     OR position('auth.uid' IN v_access_function)=0
     OR position('in_progress' IN v_access_function)=0
     OR position('completed' IN v_access_function)=0
     OR position('disputed_hold' IN v_access_function)=0
     OR position('cancelled' IN v_access_function)=0
     OR has_table_privilege('authenticated','public.professional_project_orders','SELECT') THEN
    RAISE EXCEPTION 'Project-order chat access predicate must securely resolve participants without granting direct parent-order SELECT.';
  END IF;

  IF v_function IS NULL
     OR position('professional_project_order_id' IN v_function)=0
     OR position('/dashboard-jasa-profesional' IN v_function)=0
     OR position('/riwayat-booking' IN v_function)=0
     OR position('Anda menerima pesan baru pada pesanan proyek ' IN v_function)=0 THEN
    RAISE EXCEPTION 'Project-order notification must route participants without exposing message text.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.professional_project_order_messages'::regclass
      AND tgname='trg_notify_professional_project_order_message_insert'
      AND tgenabled<>'D'
  ) THEN
    RAISE EXCEPTION 'Project-order chat notification trigger must be enabled.';
  END IF;
END;
$test$;
