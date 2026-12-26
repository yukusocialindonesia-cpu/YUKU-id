-- Redact historical bank-account PII from payout audit snapshots.
-- Preserve the audit event itself and all non-sensitive fields.
UPDATE public.admin_audit_logs
SET old_data = COALESCE(old_data, '{}'::jsonb) - ARRAY['bank_name','bank_account_number','bank_account_holder_name'],
    new_data = COALESCE(new_data, '{}'::jsonb) - ARRAY['bank_name','bank_account_number','bank_account_holder_name']
WHERE action_type = 'admin_process_payout'
  AND target_table = 'payout_requests'
  AND (
    COALESCE(old_data, '{}'::jsonb) ?| ARRAY['bank_name','bank_account_number','bank_account_holder_name']
    OR COALESCE(new_data, '{}'::jsonb) ?| ARRAY['bank_name','bank_account_number','bank_account_holder_name']
  );
