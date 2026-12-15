-- Apply the final Super Admin-only audit-log read scope after the legacy
-- migration 39 creates the baseline policy. The numeric legacy migration
-- filename replays after timestamped migrations in a clean local database.
ALTER POLICY admin_audit_logs_select_admin
  ON public.admin_audit_logs
  USING (public.is_super_admin());
