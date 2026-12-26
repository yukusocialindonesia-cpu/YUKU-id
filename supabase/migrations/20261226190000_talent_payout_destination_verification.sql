BEGIN;
CREATE TABLE IF NOT EXISTS public.talent_payout_destinations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 talent_id uuid NOT NULL REFERENCES public.talent_profiles(id) ON DELETE RESTRICT,
 bank_name varchar(100) NOT NULL,
 bank_account_number varchar(40) NOT NULL,
 bank_account_holder_name varchar(150) NOT NULL,
 ownership_proof_path text NOT NULL,
 status text NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review','verified','rejected','superseded')),
 rejection_reason text,
 submitted_at timestamptz NOT NULL DEFAULT now(),
 reviewed_at timestamptz,
 reviewed_by_admin_id uuid REFERENCES public.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT talent_payout_destination_account_number_check CHECK(bank_account_number ~ '^[0-9]{5,40}$')
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_talent_payout_destinations_one_pending ON public.talent_payout_destinations(talent_id) WHERE status='pending_review';
CREATE UNIQUE INDEX IF NOT EXISTS idx_talent_payout_destinations_one_verified ON public.talent_payout_destinations(talent_id) WHERE status='verified';
CREATE INDEX IF NOT EXISTS idx_talent_payout_destinations_reviewed_by ON public.talent_payout_destinations(reviewed_by_admin_id);
ALTER TABLE public.payout_requests ADD COLUMN IF NOT EXISTS talent_payout_destination_id uuid;
DO $fk$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.payout_requests'::regclass AND conname='payout_requests_talent_payout_destination_id_fkey') THEN
  ALTER TABLE public.payout_requests ADD CONSTRAINT payout_requests_talent_payout_destination_id_fkey FOREIGN KEY(talent_payout_destination_id) REFERENCES public.talent_payout_destinations(id) ON DELETE RESTRICT;
 END IF;
END; $fk$;
CREATE INDEX IF NOT EXISTS idx_payout_requests_talent_destination ON public.payout_requests(talent_payout_destination_id) WHERE talent_payout_destination_id IS NOT NULL;
ALTER TABLE public.talent_payout_destinations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.talent_payout_destinations FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.talent_payout_destinations TO service_role;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES('talent-payout-verification-documents','talent-payout-verification-documents',false,5242880,ARRAY['image/jpeg','image/png','image/webp','application/pdf']::text[]) ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=5242880,allowed_mime_types=EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS talent_payout_proof_owner_upload ON storage.objects;
CREATE POLICY talent_payout_proof_owner_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK(
 bucket_id='talent-payout-verification-documents' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text AND (storage.foldername(name))[2]='ownership'
 AND EXISTS(SELECT 1 FROM public.users u JOIN public.talent_profiles tp ON tp.id=u.id WHERE u.id=(SELECT auth.uid()) AND u.role='talent'::public.user_role_type AND u.account_status='active'::public.account_status_type AND u.is_verified_18 IS TRUE AND tp.is_approved IS TRUE)
);
DROP POLICY IF EXISTS talent_payout_proof_owner_or_finance_read ON storage.objects;
CREATE POLICY talent_payout_proof_owner_or_finance_read ON storage.objects FOR SELECT TO authenticated USING(
 bucket_id='talent-payout-verification-documents' AND ((storage.foldername(name))[1]=(SELECT auth.uid())::text OR public.has_admin_permission('finance'))
);
CREATE OR REPLACE FUNCTION public.submit_talent_payout_destination(p_bank_name text,p_bank_account_number text,p_bank_account_holder_name text,p_ownership_proof_path text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE actor uuid:=auth.uid(); legal_name text; destination_id uuid;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,0));
 IF char_length(trim(coalesce(p_bank_name,''))) NOT BETWEEN 2 AND 100 OR trim(coalesce(p_bank_account_number,'')) !~ '^[0-9]{5,40}$' OR char_length(trim(coalesce(p_bank_account_holder_name,''))) NOT BETWEEN 2 AND 150 THEN RAISE EXCEPTION 'Data rekening bank tidak valid.' USING ERRCODE='22023'; END IF;
 IF p_ownership_proof_path IS NULL OR (storage.foldername(p_ownership_proof_path))[1] IS DISTINCT FROM actor::text OR (storage.foldername(p_ownership_proof_path))[2] IS DISTINCT FROM 'ownership' THEN RAISE EXCEPTION 'Bukti rekening harus berada di folder pribadi Anda.' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.talent_profiles tp JOIN public.users u ON u.id=tp.id WHERE tp.id=actor AND tp.is_approved IS TRUE AND u.role='talent'::public.user_role_type AND u.account_status='active'::public.account_status_type AND u.is_verified_18 IS TRUE FOR UPDATE OF tp;
 IF NOT FOUND THEN RAISE EXCEPTION 'Talent harus aktif, berusia 18+, dan disetujui Admin.' USING ERRCODE='42501'; END IF;
 SELECT ui.full_legal_name INTO legal_name FROM public.user_identities ui WHERE ui.id=actor AND ui.ktp_verification_status='verified'::public.ktp_status_type;
 IF NULLIF(trim(legal_name),'') IS NULL THEN RAISE EXCEPTION 'KTP harus terverifikasi sebelum rekening diajukan.' USING ERRCODE='42501'; END IF;
 IF upper(regexp_replace(trim(p_bank_account_holder_name),'[^[:alnum:]]','','g'))<>upper(regexp_replace(trim(legal_name),'[^[:alnum:]]','','g')) THEN RAISE EXCEPTION 'Nama pemilik rekening harus sama dengan nama legal KTP terverifikasi.' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='talent-payout-verification-documents' AND o.name=p_ownership_proof_path AND o.owner_id=actor::text) THEN RAISE EXCEPTION 'Bukti kepemilikan rekening tidak ditemukan pada penyimpanan pribadi.' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.talent_payout_destinations d WHERE d.talent_id=actor AND d.status='pending_review') THEN RAISE EXCEPTION 'Pengajuan rekening masih menunggu pemeriksaan Finance.' USING ERRCODE='55000'; END IF;
 INSERT INTO public.talent_payout_destinations(talent_id,bank_name,bank_account_number,bank_account_holder_name,ownership_proof_path) VALUES(actor,trim(p_bank_name),trim(p_bank_account_number),trim(p_bank_account_holder_name),p_ownership_proof_path) RETURNING id INTO destination_id;
 RETURN destination_id;
END; $function$;
CREATE OR REPLACE FUNCTION public.get_my_talent_payout_destination()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE actor uuid:=auth.uid(); result jsonb;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000'; END IF;
 SELECT jsonb_build_object('id',d.id,'bank_name',d.bank_name,'account_holder_name',d.bank_account_holder_name,'masked_account_number',CASE WHEN length(d.bank_account_number)<=4 THEN d.bank_account_number ELSE repeat('•',length(d.bank_account_number)-4)||right(d.bank_account_number,4) END,'status',d.status,'rejection_reason',d.rejection_reason,'submitted_at',d.submitted_at,'reviewed_at',d.reviewed_at) INTO result
 FROM public.talent_payout_destinations d WHERE d.talent_id=actor ORDER BY d.submitted_at DESC LIMIT 1;
 RETURN coalesce(result,'{}'::jsonb);
END; $function$;
CREATE OR REPLACE FUNCTION public.admin_list_talent_payout_destinations()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance.' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.submitted_at),'[]'::jsonb) INTO result FROM(
  SELECT d.id,d.talent_id,tp.display_name AS talent_display_name,tp.city AS talent_city,ui.full_legal_name AS verified_legal_name,d.bank_name,d.bank_account_number,d.bank_account_holder_name,d.ownership_proof_path,d.status,d.rejection_reason,d.submitted_at,d.reviewed_at,d.reviewed_by_admin_id
  FROM public.talent_payout_destinations d JOIN public.talent_profiles tp ON tp.id=d.talent_id JOIN public.user_identities ui ON ui.id=d.talent_id WHERE d.status='pending_review' ORDER BY d.submitted_at ASC LIMIT 100
 ) q;
 RETURN result;
END; $function$;
CREATE OR REPLACE FUNCTION public.admin_review_talent_payout_destination(p_destination_id uuid,p_decision text,p_review_note text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE d public.talent_payout_destinations%ROWTYPE; legal_name text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance.' USING ERRCODE='42501'; END IF;
 IF p_decision NOT IN('verified','rejected') OR char_length(trim(coalesce(p_review_note,'')))<5 THEN RAISE EXCEPTION 'Keputusan dan catatan pemeriksaan minimal 5 karakter wajib diisi.' USING ERRCODE='22023'; END IF;
 SELECT * INTO d FROM public.talent_payout_destinations WHERE id=p_destination_id FOR UPDATE;
 IF NOT FOUND OR d.status<>'pending_review' THEN RAISE EXCEPTION 'Pengajuan rekening tidak ditemukan atau sudah diperiksa.' USING ERRCODE='55000'; END IF;
 IF d.talent_id=auth.uid() THEN RAISE EXCEPTION 'Pemeriksa tidak boleh menyetujui rekening miliknya sendiri.' USING ERRCODE='42501'; END IF;
 IF p_decision='verified' THEN
  SELECT ui.full_legal_name INTO legal_name FROM public.user_identities ui JOIN public.users u ON u.id=ui.id JOIN public.talent_profiles tp ON tp.id=ui.id
  WHERE ui.id=d.talent_id AND ui.ktp_verification_status='verified'::public.ktp_status_type AND u.role='talent'::public.user_role_type AND u.account_status='active'::public.account_status_type AND u.is_verified_18 IS TRUE AND tp.is_approved IS TRUE;
  IF legal_name IS NULL OR upper(regexp_replace(trim(d.bank_account_holder_name),'[^[:alnum:]]','','g'))<>upper(regexp_replace(trim(legal_name),'[^[:alnum:]]','','g')) THEN RAISE EXCEPTION 'Nama pemilik rekening tidak cocok dengan KTP terverifikasi.' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='talent-payout-verification-documents' AND o.name=d.ownership_proof_path AND o.owner_id=d.talent_id::text) THEN RAISE EXCEPTION 'Bukti kepemilikan rekening tidak tersedia.' USING ERRCODE='23514'; END IF;
  UPDATE public.talent_payout_destinations SET status='superseded',updated_at=now() WHERE talent_id=d.talent_id AND status='verified';
  UPDATE public.talent_payout_destinations SET status='verified',reviewed_by_admin_id=auth.uid(),reviewed_at=now(),rejection_reason=NULL,updated_at=now() WHERE id=p_destination_id;
 ELSE
  UPDATE public.talent_payout_destinations SET status='rejected',reviewed_by_admin_id=auth.uid(),reviewed_at=now(),rejection_reason=trim(p_review_note),updated_at=now() WHERE id=p_destination_id;
 END IF;
 INSERT INTO public.admin_audit_logs(admin_user_id,action_type,target_table,target_id,old_data,new_data) VALUES(auth.uid(),'talent_payout_destination_review','talent_payout_destinations',p_destination_id::text,jsonb_build_object('talent_id',d.talent_id,'status',d.status),jsonb_build_object('status',p_decision));
 RETURN TRUE;
END; $function$;
CREATE OR REPLACE FUNCTION public.guard_shared_talent_payout_destination()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $function$
DECLARE d public.talent_payout_destinations%ROWTYPE;
BEGIN
 IF NEW.beneficiary_kind<>'talent' THEN RETURN NEW; END IF;
 IF NEW.talent_payout_destination_id IS NULL THEN RAISE EXCEPTION 'Payout Talent wajib memakai rekening yang telah diverifikasi Finance.' USING ERRCODE='23514'; END IF;
 SELECT * INTO d FROM public.talent_payout_destinations WHERE id=NEW.talent_payout_destination_id FOR SHARE;
 IF NOT FOUND OR d.talent_id IS DISTINCT FROM NEW.talent_id OR d.status<>'verified' OR d.bank_name IS DISTINCT FROM NEW.bank_name OR d.bank_account_number IS DISTINCT FROM NEW.bank_account_number OR d.bank_account_holder_name IS DISTINCT FROM NEW.bank_account_holder_name THEN RAISE EXCEPTION 'Snapshot rekening tidak cocok dengan rekening Talent yang diverifikasi Finance.' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $function$;
DROP TRIGGER IF EXISTS trg_guard_shared_talent_payout_destination ON public.payout_requests;
CREATE TRIGGER trg_guard_shared_talent_payout_destination BEFORE INSERT OR UPDATE OF talent_payout_destination_id,talent_id,beneficiary_kind,bank_name,bank_account_number,bank_account_holder_name ON public.payout_requests FOR EACH ROW EXECUTE FUNCTION public.guard_shared_talent_payout_destination();
CREATE OR REPLACE FUNCTION public.request_talent_payout(p_amount bigint,p_bank_name text,p_bank_account_number text,p_bank_account_holder_name text,p_idempotency_key uuid DEFAULT gen_random_uuid())
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE actor uuid:=auth.uid(); d public.talent_payout_destinations%ROWTYPE; existing public.payout_requests%ROWTYPE; payout_id uuid; payout_number text; legal_name text;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Authentication required.' USING ERRCODE='28000'; END IF;
 IF p_amount IS NULL OR p_amount<100000 THEN RAISE EXCEPTION 'Minimal pencairan saldo adalah Rp100.000.' USING ERRCODE='22023'; END IF;
 IF p_idempotency_key IS NULL THEN RAISE EXCEPTION 'Kunci idempotensi wajib tersedia.' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,0));
 SELECT * INTO d FROM public.talent_payout_destinations WHERE talent_id=actor AND status='verified' ORDER BY reviewed_at DESC,id DESC LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Rekening harus diajukan dan disetujui Finance sebelum pencairan.' USING ERRCODE='42501'; END IF;
 IF trim(coalesce(p_bank_name,'')) IS DISTINCT FROM d.bank_name OR trim(coalesce(p_bank_account_number,'')) IS DISTINCT FROM d.bank_account_number OR trim(coalesce(p_bank_account_holder_name,'')) IS DISTINCT FROM d.bank_account_holder_name THEN RAISE EXCEPTION 'Data rekening harus sama dengan rekening yang sudah diverifikasi Finance.' USING ERRCODE='22023'; END IF;
 SELECT ui.full_legal_name INTO legal_name FROM public.user_identities ui WHERE ui.id=actor AND ui.ktp_verification_status='verified'::public.ktp_status_type;
 IF legal_name IS NULL OR upper(regexp_replace(trim(d.bank_account_holder_name),'[^[:alnum:]]','','g'))<>upper(regexp_replace(trim(legal_name),'[^[:alnum:]]','','g')) THEN RAISE EXCEPTION 'Nama rekening tidak lagi cocok dengan KTP terverifikasi.' USING ERRCODE='42501'; END IF;
 SELECT * INTO existing FROM public.payout_requests WHERE idempotency_key=p_idempotency_key FOR UPDATE;
 IF FOUND THEN
  IF existing.beneficiary_kind IS DISTINCT FROM 'talent' OR existing.talent_id IS DISTINCT FROM actor OR existing.amount<>p_amount OR existing.talent_payout_destination_id IS DISTINCT FROM d.id OR existing.bank_name IS DISTINCT FROM d.bank_name OR existing.bank_account_number IS DISTINCT FROM d.bank_account_number OR existing.bank_account_holder_name IS DISTINCT FROM d.bank_account_holder_name THEN RAISE EXCEPTION 'Kunci idempotensi sudah digunakan untuk permintaan pencairan berbeda.' USING ERRCODE='23505'; END IF;
  RETURN existing.id;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.users u JOIN public.talent_profiles tp ON tp.id=u.id WHERE u.id=actor AND u.role='talent'::public.user_role_type AND u.account_status='active'::public.account_status_type AND u.is_verified_18 IS TRUE AND tp.is_approved IS TRUE) THEN RAISE EXCEPTION 'Hanya Talent aktif yang sudah lolos verifikasi dan persetujuan dapat mengajukan pencairan.' USING ERRCODE='42501'; END IF;
 payout_number:='YK'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,18));
 INSERT INTO public.payout_requests(payout_number,talent_id,beneficiary_kind,professional_provider_user_id,amount,bank_name,bank_account_number,bank_account_holder_name,idempotency_key,talent_payout_destination_id)
 VALUES(payout_number,actor,'talent',NULL,p_amount,d.bank_name,d.bank_account_number,d.bank_account_holder_name,p_idempotency_key,d.id)
 ON CONFLICT(idempotency_key) DO NOTHING RETURNING id INTO payout_id;
 IF payout_id IS NULL THEN
  SELECT * INTO existing FROM public.payout_requests WHERE idempotency_key=p_idempotency_key FOR UPDATE;
  IF NOT FOUND OR existing.beneficiary_kind IS DISTINCT FROM 'talent' OR existing.talent_id IS DISTINCT FROM actor OR existing.amount<>p_amount OR existing.talent_payout_destination_id IS DISTINCT FROM d.id OR existing.bank_name IS DISTINCT FROM d.bank_name OR existing.bank_account_number IS DISTINCT FROM d.bank_account_number OR existing.bank_account_holder_name IS DISTINCT FROM d.bank_account_holder_name THEN RAISE EXCEPTION 'Konflik kunci idempotensi payout Talent.' USING ERRCODE='23505'; END IF;
  RETURN existing.id;
 END IF;
 RETURN payout_id;
END; $function$;
REVOKE ALL ON FUNCTION public.submit_talent_payout_destination(text,text,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.get_my_talent_payout_destination() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.admin_list_talent_payout_destinations() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.admin_review_talent_payout_destination(uuid,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.request_talent_payout(bigint,text,text,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.submit_talent_payout_destination(text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_talent_payout_destination() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_talent_payout_destinations() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_talent_payout_destination(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_talent_payout(bigint,text,text,text,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.guard_shared_talent_payout_destination() FROM PUBLIC,anon,authenticated;
COMMIT;