begin;
create or replace function public.decline_professional_quote_request(p_quote_request_id uuid,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' set row_security='off' as $f$
declare v_quote public.professional_service_quote_requests%rowtype;
begin
 if auth.uid() is null then raise exception 'Login diperlukan.' using errcode='28000'; end if;
 select * into v_quote from public.professional_service_quote_requests where id=p_quote_request_id for update;
 if not found then raise exception 'Permintaan penawaran tidak ditemukan.' using errcode='P0002'; end if;
 if v_quote.provider_id<>auth.uid() then raise exception 'Hanya penyedia yang dituju yang dapat menolak permintaan.' using errcode='42501'; end if;
 if v_quote.status<>'requested' then raise exception 'Permintaan tidak lagi menunggu keputusan penyedia.' using errcode='55000'; end if;
 update public.professional_service_quote_requests set status='declined',updated_at=now() where id=p_quote_request_id;
 insert into public.professional_service_quote_events(quote_request_id,actor_id,event_type,event_data)
 values(p_quote_request_id,auth.uid(),'declined',jsonb_build_object('reason',nullif(trim(coalesce(p_reason,'')),'')));
 return jsonb_build_object('success',true,'status','declined');
end;$f$;
create or replace function public.withdraw_professional_quote_request(p_quote_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' set row_security='off' as $f$
declare v_quote public.professional_service_quote_requests%rowtype;
begin
 if auth.uid() is null then raise exception 'Login diperlukan.' using errcode='28000'; end if;
 select * into v_quote from public.professional_service_quote_requests where id=p_quote_request_id for update;
 if not found then raise exception 'Permintaan penawaran tidak ditemukan.' using errcode='P0002'; end if;
 if v_quote.customer_id<>auth.uid() then raise exception 'Hanya customer peminta yang dapat membatalkan permintaan.' using errcode='42501'; end if;
 if v_quote.status not in ('requested','offered') then raise exception 'Permintaan tidak dapat dibatalkan pada status ini.' using errcode='55000'; end if;
 update public.professional_service_quote_requests set status='withdrawn',updated_at=now() where id=p_quote_request_id;
 insert into public.professional_service_quote_events(quote_request_id,actor_id,event_type,event_data) values(p_quote_request_id,auth.uid(),'withdrawn','{}'::jsonb);
 return jsonb_build_object('success',true,'status','withdrawn');
end;$f$;
revoke all on function public.decline_professional_quote_request(uuid,text) from public,anon;
revoke all on function public.withdraw_professional_quote_request(uuid) from public,anon;
grant execute on function public.decline_professional_quote_request(uuid,text) to authenticated;
grant execute on function public.withdraw_professional_quote_request(uuid) to authenticated;
commit;
