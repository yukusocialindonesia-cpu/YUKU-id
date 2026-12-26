-- Restore the Customer/Talent incident-report submission path without granting
-- direct reads or moderation writes on the reports table.
GRANT INSERT (reporter_id, reported_user_id, booking_id, category, description)
ON TABLE public.reports_complaints TO authenticated;

COMMENT ON TABLE public.reports_complaints IS
  'Incident reports. Authenticated users may submit only reporter/target/booking/category/description fields; reads and moderation remain policy/RPC controlled.';
