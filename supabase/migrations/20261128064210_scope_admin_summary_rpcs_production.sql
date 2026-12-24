CREATE OR REPLACE FUNCTION public.get_admin_user_summaries(p_user_ids uuid[])
RETURNS TABLE(id uuid,email varchar,full_name varchar,account_status public.account_status_type,is_verified_18 boolean,role public.user_role_type)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_super_admin() OR public.has_admin_permission('talent') OR public.has_admin_permission('support')) THEN
    RAISE EXCEPTION 'Akses ditolak: izin Talent atau Support diperlukan.';
  END IF;
  RETURN QUERY
  SELECT u.id,u.email,u.full_name,u.account_status,u.is_verified_18,u.role
  FROM public.users u
  WHERE u.id=ANY(COALESCE(p_user_ids,ARRAY[]::uuid[]))
    AND (
      public.is_super_admin()
      OR (public.has_admin_permission('talent') AND u.role='talent'::public.user_role_type AND EXISTS (SELECT 1 FROM public.talent_profiles tp WHERE tp.id=u.id))
      OR (
        public.has_admin_permission('support')
        AND u.role IN ('customer'::public.user_role_type,'talent'::public.user_role_type)
        AND (
          (u.role='customer'::public.user_role_type AND EXISTS (SELECT 1 FROM public.user_identities ui WHERE ui.id=u.id))
          OR EXISTS (SELECT 1 FROM public.reports_complaints r WHERE r.reporter_id=u.id OR r.reported_user_id=u.id)
        )
      )
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_admin_report_booking_summaries(p_booking_ids uuid[])
RETURNS TABLE(id uuid,booking_code varchar,status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('support') THEN
    RAISE EXCEPTION 'Akses ditolak: izin Support diperlukan.';
  END IF;
  RETURN QUERY
  SELECT b.id,b.booking_code,b.status::text FROM public.bookings b
  WHERE b.id=ANY(COALESCE(p_booking_ids,ARRAY[]::uuid[]))
    AND EXISTS (SELECT 1 FROM public.reports_complaints r WHERE r.booking_id=b.id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_admin_talent_labels(p_talent_ids uuid[])
RETURNS TABLE(id uuid,display_name varchar,city varchar)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: izin Keuangan diperlukan.';
  END IF;
  RETURN QUERY
  SELECT tp.id,tp.display_name,tp.city FROM public.talent_profiles tp
  WHERE tp.id=ANY(COALESCE(p_talent_ids,ARRAY[]::uuid[]))
    AND EXISTS (SELECT 1 FROM public.payout_requests pr WHERE pr.talent_id=tp.id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_admin_customer_labels(p_customer_ids uuid[])
RETURNS TABLE(id uuid,display_name varchar)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: izin Keuangan diperlukan.';
  END IF;
  RETURN QUERY
  SELECT cp.id,cp.display_name FROM public.customer_profiles cp
  WHERE cp.id=ANY(COALESCE(p_customer_ids,ARRAY[]::uuid[]))
    AND (
      EXISTS (SELECT 1 FROM public.refunds rf WHERE rf.customer_id=cp.id)
      OR EXISTS (SELECT 1 FROM public.customer_cancellation_cases cc WHERE cc.customer_id=cp.id)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_admin_finance_booking_labels(p_booking_ids uuid[])
RETURNS TABLE(id uuid,booking_code varchar)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: izin Keuangan diperlukan.';
  END IF;
  RETURN QUERY
  SELECT b.id,b.booking_code FROM public.bookings b
  WHERE b.id=ANY(COALESCE(p_booking_ids,ARRAY[]::uuid[]))
    AND (
      EXISTS (SELECT 1 FROM public.refunds rf WHERE rf.booking_id=b.id)
      OR EXISTS (SELECT 1 FROM public.customer_cancellation_cases cc WHERE cc.booking_id=b.id)
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_admin_user_summaries(uuid[]) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.get_admin_report_booking_summaries(uuid[]) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.get_admin_talent_labels(uuid[]) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.get_admin_customer_labels(uuid[]) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.get_admin_finance_booking_labels(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_admin_user_summaries(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_report_booking_summaries(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_talent_labels(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_customer_labels(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_finance_booking_labels(uuid[]) TO authenticated;
