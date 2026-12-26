-- Do not make cancellation compensation payoutable while an incident
-- report for the same booking remains open or under investigation.
DO $migration$
DECLARE
  v_definition text;
  v_anchor text := '  IF p_decision = ''extend_hold'' THEN';
  v_guard text := $guard$
  IF p_decision = 'compensate_talent'
     AND EXISTS (
       SELECT 1
       FROM public.reports_complaints rc
       WHERE rc.booking_id = v_booking.id
         AND rc.status IN (
           'open'::public.report_status_type,
           'investigating'::public.report_status_type
         )
     ) THEN
    RAISE EXCEPTION 'Kompensasi Talent ditahan: masih ada laporan insiden aktif pada booking ini. Selesaikan investigasi terlebih dahulu.'
      USING ERRCODE = '55000';
  END IF;

$guard$;
BEGIN
  SELECT pg_get_functiondef(
    'public.admin_resolve_customer_cancellation_case_legacy(uuid,text,text,text,timestamp with time zone)'::regprocedure
  ) INTO v_definition;

  IF position(v_anchor IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Expected cancellation decision branch not found; migration aborted.';
  END IF;

  IF position('Kompensasi Talent ditahan: masih ada laporan insiden aktif' IN v_definition) = 0 THEN
    v_definition := replace(v_definition, v_anchor, v_guard || v_anchor);
    EXECUTE v_definition;
  END IF;
END;
$migration$;
