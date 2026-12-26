DO $contract$
DECLARE v_def text;
BEGIN
  SELECT pg_get_functiondef('public.admin_review_qris_payment(uuid,boolean,text,text,text)'::regprocedure) INTO v_def;
  IF NOT has_column_privilege('authenticated','public.qris_payment_submissions','customer_message','SELECT')
     OR has_column_privilege('authenticated','public.qris_payment_submissions','admin_notes','SELECT')
     OR has_column_privilege('authenticated','public.qris_payment_submissions','admin_user_id','SELECT') THEN
    RAISE EXCEPTION 'Customer QRIS feedback must be readable without exposing internal Finance notes or Admin identity';
  END IF;
  IF v_def NOT LIKE '%customer_message%'
     OR v_def NOT LIKE '%Alasan yang ditampilkan kepada Customer wajib diisi.%' THEN
    RAISE EXCEPTION 'Finance rejection must include a customer-facing explanation';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.qris_payment_submissions'::regclass
      AND tgname='trg_notify_qris_proof_rejected'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Customer rejection notification trigger is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy
    WHERE polrelid='storage.objects'::regclass
      AND polname='qris_proof_upload_own_booking'
  ) THEN
    RAISE EXCEPTION 'Customer QRIS proof upload policy is missing';
  END IF;
END;
$contract$;
SELECT 'qris_customer_feedback_contract: PASS' AS result;
