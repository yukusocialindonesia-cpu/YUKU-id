-- Make incident holds automatic for every open/investigating report,
-- including reports reopened by Support. Restore booking and ledgers only
-- after the final active report is closed.
CREATE OR REPLACE FUNCTION public.admin_resolve_report(
  p_report_id uuid,
  p_new_status public.report_status_type,
  p_admin_notes text DEFAULT NULL,
  p_hold_booking boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_report public.reports_complaints%ROWTYPE;
BEGIN
  IF NOT public.has_admin_permission('support') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin YUKU yang dapat memproses laporan.';
  END IF;

  SELECT * INTO v_report
  FROM public.reports_complaints
  WHERE id = p_report_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Laporan insiden tidak ditemukan.';
  END IF;

  UPDATE public.reports_complaints
  SET status = p_new_status,
      admin_notes = NULLIF(trim(COALESCE(p_admin_notes, '')), ''),
      resolved_by_admin_id = auth.uid()
  WHERE id = p_report_id;

  IF v_report.booking_id IS NOT NULL THEN
    IF p_new_status IN (
      'open'::public.report_status_type,
      'investigating'::public.report_status_type
    ) THEN
      UPDATE public.bookings
      SET status_before_dispute = COALESCE(status_before_dispute, status),
          status = 'disputed_hold'::public.booking_status_type,
          updated_at = NOW()
      WHERE id = v_report.booking_id
        AND status IN (
          'paid_held_in_escrow'::public.booking_status_type,
          'confirmed_by_talent'::public.booking_status_type,
          'in_progress'::public.booking_status_type,
          'completed'::public.booking_status_type
        );

      UPDATE public.talent_earnings
      SET status_before_dispute = COALESCE(status_before_dispute, status),
          status = 'disputed_hold'::public.talent_earning_status_type
      WHERE booking_id = v_report.booking_id
        AND status IN (
          'available_for_payout'::public.talent_earning_status_type,
          'partially_paid_out'::public.talent_earning_status_type
        );

      UPDATE public.referral_rewards
      SET status_before_dispute = COALESCE(status_before_dispute, status),
          status = 'pending_completion'::public.referral_reward_status_type
      WHERE booking_id = v_report.booking_id
        AND status = 'credited'::public.referral_reward_status_type;

    ELSIF NOT EXISTS (
      SELECT 1 FROM public.reports_complaints rc
      WHERE rc.booking_id = v_report.booking_id
        AND rc.status IN (
          'open'::public.report_status_type,
          'investigating'::public.report_status_type
        )
    ) THEN
      UPDATE public.bookings
      SET status = status_before_dispute,
          status_before_dispute = NULL,
          updated_at = NOW()
      WHERE id = v_report.booking_id
        AND status = 'disputed_hold'::public.booking_status_type
        AND status_before_dispute IS NOT NULL;

      UPDATE public.talent_earnings
      SET status = COALESCE(status_before_dispute, 'held_in_escrow'::public.talent_earning_status_type),
          status_before_dispute = NULL
      WHERE booking_id = v_report.booking_id
        AND status = 'disputed_hold'::public.talent_earning_status_type;

      UPDATE public.referral_rewards
      SET status = COALESCE(status_before_dispute, 'pending_completion'::public.referral_reward_status_type),
          status_before_dispute = NULL
      WHERE booking_id = v_report.booking_id
        AND status_before_dispute IS NOT NULL;
    END IF;
  END IF;

  INSERT INTO public.admin_audit_logs (
    admin_user_id, action_type, target_table, target_id, old_data, new_data
  ) VALUES (
    auth.uid(),
    'admin_resolve_report',
    'reports_complaints',
    p_report_id::TEXT,
    jsonb_build_object('status', v_report.status, 'admin_notes', v_report.admin_notes),
    jsonb_build_object(
      'status', p_new_status,
      'admin_notes', p_admin_notes,
      'hold_booking_requested', p_hold_booking,
      'booking_held_while_report_active', p_new_status IN (
        'open'::public.report_status_type,
        'investigating'::public.report_status_type
      )
    )
  );

  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_resolve_report(uuid, public.report_status_type, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_report(uuid, public.report_status_type, text, boolean) TO authenticated;
