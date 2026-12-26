DO $fix$
DECLARE
  v_def text;
  v_old text := $old$
    ELSE
      IF EXISTS (
        SELECT 1 FROM public.payout_earnings_allocations
        WHERE payout_request_id=p_payout_id
          AND status='reserved'::public.payout_allocation_status_type
          AND professional_earning_id IS NOT NULL
      ) THEN
        RAISE EXCEPTION 'Alokasi penghasilan Profesional tidak dapat digunakan untuk payout Talent.' USING ERRCODE='23514';
      END IF;
$old$;
  v_new text := $new$
    ELSE
      -- Fail closed: every reserved Talent allocation must belong to this Talent.
      IF EXISTS (
        SELECT 1
        FROM public.payout_earnings_allocations a
        LEFT JOIN public.talent_earnings te ON te.id=a.talent_earning_id
        LEFT JOIN public.talent_affiliate_earnings ae ON ae.id=a.affiliate_earning_id
        WHERE a.payout_request_id=p_payout_id
          AND a.status='reserved'::public.payout_allocation_status_type
          AND (
            a.professional_earning_id IS NOT NULL
            OR (a.talent_earning_id IS NOT NULL AND (te.id IS NULL OR te.talent_id IS DISTINCT FROM
                (SELECT talent_id FROM public.payout_requests WHERE id=p_payout_id)))
            OR (a.affiliate_earning_id IS NOT NULL AND (ae.id IS NULL OR ae.talent_id IS DISTINCT FROM
                (SELECT talent_id FROM public.payout_requests WHERE id=p_payout_id)))
            OR (a.talent_earning_id IS NULL AND a.affiliate_earning_id IS NULL)
          )
      ) THEN
        RAISE EXCEPTION 'Alokasi payout Talent tidak sesuai dengan buku penghasilan penerima.' USING ERRCODE='23514';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.payout_earnings_allocations
        WHERE payout_request_id=p_payout_id
          AND status='reserved'::public.payout_allocation_status_type
          AND (talent_earning_id IS NOT NULL OR affiliate_earning_id IS NOT NULL)
      ) THEN
        RAISE EXCEPTION 'Tidak ada alokasi saldo Talent untuk payout ini.' USING ERRCODE='23514';
      END IF;
$new$;
BEGIN
  SELECT pg_get_functiondef('public.admin_process_payout(uuid,public.payout_status_type,text,text)'::regprocedure) INTO v_def;
  IF position(v_new in v_def)>0 THEN
    RETURN;
  END IF;
  IF position(v_old in v_def)=0 THEN
    RAISE EXCEPTION 'Expected Talent payout allocation guard not found; refusing function rewrite.';
  END IF;
  v_def := replace(v_def,v_old,v_new);
  EXECUTE v_def;
END
$fix$;
