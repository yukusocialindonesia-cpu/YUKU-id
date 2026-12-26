-- Contract check: users can submit only the public report fields.
DO $$
BEGIN
  IF NOT has_column_privilege('authenticated', 'public.reports_complaints', 'reporter_id', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.reports_complaints', 'reported_user_id', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.reports_complaints', 'booking_id', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.reports_complaints', 'category', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.reports_complaints', 'description', 'INSERT') THEN
    RAISE EXCEPTION 'Customer/Talent report submission fields are not granted';
  END IF;

  IF has_table_privilege('authenticated', 'public.reports_complaints', 'SELECT')
     OR has_table_privilege('authenticated', 'public.reports_complaints', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.reports_complaints', 'admin_notes', 'INSERT')
     OR has_column_privilege('authenticated', 'public.reports_complaints', 'status', 'INSERT')
     OR has_column_privilege('authenticated', 'public.reports_complaints', 'resolved_by_admin_id', 'UPDATE') THEN
    RAISE EXCEPTION 'Report table exposes read or moderation write privileges';
  END IF;

  IF NOT has_function_privilege('authenticated', 'public.admin_resolve_report(uuid,public.report_status_type,text,boolean)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.admin_resolve_report(uuid,public.report_status_type,text,boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Admin report moderation RPC grants are incorrect';
  END IF;
END;
$$;

SELECT 'incident_report_submission_contract: PASS' AS result;
