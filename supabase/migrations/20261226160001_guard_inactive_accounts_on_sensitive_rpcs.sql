-- Block suspended/banned accounts from sensitive authenticated RPCs.
-- private.is_current_user_active() intentionally permits pending_verification
-- so identity and talent onboarding can continue while verification is pending.
DO $migration$
DECLARE
  v record;
  v_def text;
  v_new text;
  v_names text[] := ARRAY[
    'become_talent',
    'claim_booking_payment_route',
    'confirm_booking_completion',
    'request_customer_cancellation',
    'request_talent_cancellation',
    'submit_bank_transfer_payment_proof',
    'submit_qris_payment_proof',
    'submit_talent_identity',
    'submit_talent_profile'
  ];
BEGIN
  FOR v IN
    SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = ANY(v_names)
      AND p.prosecdef
      AND p.prokind = 'f'
  LOOP
    v_def := pg_get_functiondef(v.oid);
    IF position('private.is_current_user_active()' IN v_def) > 0 THEN
      CONTINUE;
    END IF;
    IF position('BEGIN' IN v_def) = 0 THEN
      RAISE EXCEPTION 'Tidak menemukan BEGIN pada %.%', v.proname, v.args;
    END IF;
    v_new := regexp_replace(
      v_def,
      'BEGIN[[:space:]]*',
      E'BEGIN\n  IF NOT private.is_current_user_active() THEN\n    RAISE EXCEPTION ''Akun tidak aktif.'' USING ERRCODE = ''42501'';\n  END IF;\n',
      'i'
    );
    IF v_new = v_def THEN
      RAISE EXCEPTION 'Guard gagal disisipkan pada %.%', v.proname, v.args;
    END IF;
    EXECUTE v_new;
  END LOOP;
END
$migration$;

DO $verify$
DECLARE
  v_name text;
BEGIN
  FOREACH v_name IN ARRAY ARRAY[
    'become_talent','claim_booking_payment_route','confirm_booking_completion',
    'request_customer_cancellation','request_talent_cancellation',
    'submit_bank_transfer_payment_proof','submit_qris_payment_proof',
    'submit_talent_identity','submit_talent_profile'
  ] LOOP
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname=v_name AND p.prosecdef
        AND position('private.is_current_user_active()' IN pg_get_functiondef(p.oid))=0
    ) THEN
      RAISE EXCEPTION 'Verifikasi guard gagal untuk %', v_name;
    END IF;
  END LOOP;
END
$verify$;
