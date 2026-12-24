-- Restore indexes from the Production migration after the QRIS tables exist.
-- The original FK-index migration sorts earlier than the timestamped QRIS foundation.
CREATE INDEX IF NOT EXISTS idx_qris_audit_actor_user_id ON public.qris_payment_audit_logs (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_qris_audit_booking_id ON public.qris_payment_audit_logs (booking_id);
CREATE INDEX IF NOT EXISTS idx_qris_audit_submission_id ON public.qris_payment_audit_logs (submission_id);
CREATE INDEX IF NOT EXISTS idx_qris_settings_updated_by ON public.qris_payment_settings (updated_by);
