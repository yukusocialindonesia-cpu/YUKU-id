CREATE OR REPLACE FUNCTION public.notify_talent_payout_requested()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  recipient uuid;
  route text;
  label text;
BEGIN
  recipient := CASE
    WHEN NEW.beneficiary_kind='professional' THEN NEW.professional_provider_user_id
    ELSE NEW.talent_id
  END;
  route := CASE
    WHEN NEW.beneficiary_kind='professional' THEN '/dashboard-jasa-profesional'
    ELSE '/dashboard-talent'
  END;
  label := CASE
    WHEN NEW.beneficiary_kind='professional' THEN 'Penyedia Profesional'
    ELSE 'Talent'
  END;

  IF recipient IS NOT NULL THEN
    PERFORM public.create_in_app_notification(
      recipient,
      'Permintaan Pencairan Diterima',
      'Permintaan pencairan '||NEW.payout_number||
        ' sebesar Rp '||replace(to_char(NEW.amount,'FM999,999,999,999'),',','.')||
        ' berhasil diterima dan menunggu pemeriksaan Finance.',
      'payout_status'::public.notification_type,
      jsonb_build_object('payout_id',NEW.id,'payout_number',NEW.payout_number,'route',route,'beneficiary',label)
    );
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.notify_talent_payout_requested() FROM PUBLIC,anon,authenticated;

DROP TRIGGER IF EXISTS trg_notify_talent_payout_requested ON public.payout_requests;
CREATE TRIGGER trg_notify_talent_payout_requested
AFTER INSERT ON public.payout_requests
FOR EACH ROW EXECUTE FUNCTION public.notify_talent_payout_requested();
