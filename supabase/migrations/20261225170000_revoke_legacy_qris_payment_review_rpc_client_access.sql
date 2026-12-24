-- The supported client entry point is the Finance wrapper, which checks
-- has_admin_permission('finance') and requires a customer-facing rejection
-- message. Keep the legacy four-argument implementation owner-only.
REVOKE ALL ON FUNCTION public.admin_review_qris_payment(uuid, boolean, text, text)
  FROM PUBLIC, anon, authenticated;

DO $verify$
BEGIN
  IF has_function_privilege(
    'anon',
    'public.admin_review_qris_payment(uuid,boolean,text,text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Legacy QRIS review RPC remains executable by anon';
  END IF;

  IF has_function_privilege(
    'authenticated',
    'public.admin_review_qris_payment(uuid,boolean,text,text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Legacy QRIS review RPC remains executable by authenticated';
  END IF;

  IF NOT has_function_privilege(
    'authenticated',
    'public.admin_review_qris_payment_finance(uuid,boolean,text,text,text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Supported Finance QRIS RPC lost authenticated execution';
  END IF;
END;
$verify$;
