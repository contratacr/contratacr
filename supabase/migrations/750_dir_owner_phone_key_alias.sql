-- 2026-12-12 (e2e local): dir_owner_phone_send_code and dir_owner_phone_verify (migration 680) declared a variable
-- `k` and also used `k` as the alias of jsonb_object_keys(p_input), so every call failed with 42702 «column reference
-- "k" is ambiguous» (the routes answered 503). Same bodies, the key alias renamed to input_key.
create or replace function public.dir_owner_phone_send_code(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare pid uuid;p public.dir_places;k public.dir_place_phone_checks;dest text;exp timestamptz;sent smallint;
begin
 pid:=public.dir_try_uuid(p_input->>'placeId');
 if p_actor is null or pid is null or coalesce(p_input->>'codeHash','')!~'^[a-f0-9]{64}$'
  or exists(select 1 from jsonb_object_keys(p_input) input_key where input_key not in('placeId','codeHash')) then
  raise exception 'Invalid code request' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('dir-place:'||pid::text,0));
 if public.dir_owner_created_claim(p_actor,pid) is null then raise exception 'Place not found' using errcode='P0002';end if;
 select * into p from public.dir_places where id=pid;
 if p.status<>'draft' then raise exception 'Place already published or closed' using errcode='22023',hint='dir_owner_phone_not_pending';end if;
 -- Same double switch as the claim by SMS (272): DIR_CLAIM_SMS_ENABLED on the server AND dir_claim_settings.sms_enabled.
 if not public.dir_claim_sms_enabled() then raise exception 'Codes by SMS are off' using errcode='22023',hint='dir_claim_sms_disabled';end if;
 dest:=coalesce(p.phone,p.attributes->>'whatsapp');
 if dest is null then raise exception 'No phone on this place' using errcode='22023',hint='dir_claim_phone_unavailable';end if;
 insert into public.dir_place_phone_checks(place_id,user_id) values(pid,p_actor) on conflict(place_id) do nothing;
 select * into k from public.dir_place_phone_checks where place_id=pid for update;
 if k.user_id<>p_actor then raise exception 'Place not found' using errcode='P0002';end if;
 if k.verified_at is not null then raise exception 'Already verified' using errcode='22023',hint='dir_owner_phone_not_pending';end if;
 if k.window_started_at<=clock_timestamp()-interval '1 day' then
  update public.dir_place_phone_checks set sends=0,window_started_at=clock_timestamp() where place_id=pid returning * into k;end if;
 if k.sends>=3 then raise exception 'No more codes today' using errcode='54000',hint='dir_claim_send_cap';end if;
 if k.last_sent_at>clock_timestamp()-interval '60 seconds' then raise exception 'Wait before asking for another code' using errcode='54000',hint='dir_claim_code_cooldown';end if;
 exp:=clock_timestamp()+interval '10 minutes';sent:=k.sends+1;
 update public.dir_place_phone_checks set otp_hash=p_input->>'codeHash',otp_expires_at=exp,otp_attempts=0,sends=sent,last_sent_at=clock_timestamp() where place_id=pid;
 return jsonb_build_object('placeId',pid,'status','code_sent','channel','sms','destination',dest,'destinationMasked',public.dir_mask_destination(dest),'codeExpiresAt',exp,'sendsLeft',3-sent);
end $$;

create or replace function public.dir_owner_phone_verify(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare pid uuid;cid uuid;p public.dir_places;k public.dir_place_phone_checks;tries smallint;pub jsonb;
begin
 pid:=public.dir_try_uuid(p_input->>'placeId');
 if p_actor is null or pid is null or coalesce(p_input->>'codeHash','')!~'^[a-f0-9]{64}$'
  or exists(select 1 from jsonb_object_keys(p_input) input_key where input_key not in('placeId','codeHash')) then
  raise exception 'Invalid code' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('dir-place:'||pid::text,0));
 cid:=public.dir_owner_created_claim(p_actor,pid);
 if cid is null then raise exception 'Place not found' using errcode='P0002';end if;
 select * into k from public.dir_place_phone_checks where place_id=pid and user_id=p_actor for update;
 if not found or k.otp_hash is null then raise exception 'Ask for a code first' using errcode='22023',hint='dir_claim_no_code_sent';end if;
 select * into p from public.dir_places where id=pid;
 if p.status<>'draft' or k.verified_at is not null then raise exception 'Place already published or closed' using errcode='22023',hint='dir_owner_phone_not_pending';end if;
 if k.otp_expires_at<=clock_timestamp() then
  return jsonb_build_object('placeId',pid,'verified',false,'reason','code_expired','attemptsLeft',0);end if;
 tries:=k.otp_attempts+1;
 if k.otp_hash<>p_input->>'codeHash' then
  if tries>=5 then update public.dir_place_phone_checks set otp_attempts=5,otp_hash=null,otp_expires_at=null where place_id=pid;
  else update public.dir_place_phone_checks set otp_attempts=tries where place_id=pid;end if;
  return jsonb_build_object('placeId',pid,'verified',false,'reason','wrong_code','attemptsLeft',greatest(5-tries,0));
 end if;
 update public.dir_place_phone_checks set otp_attempts=tries,otp_hash=null,otp_expires_at=null,verified_at=clock_timestamp() where place_id=pid;
 pub:=public.dir_place_mutate(p_actor,jsonb_build_object('action','status','actionId',public.dir_derived_uuid(pid,'owner-phone-publish'),'placeId',pid,'revision',p.revision,
  'status','published','source',jsonb_build_object('id','owner')));
 perform public.dir_claim_place_set(pid,p_actor,public.dir_derived_uuid(pid,'owner-phone-level'),'claimed','claimed',cid);
 return jsonb_build_object('placeId',pid,'slug',p.slug,'verified',true,'status',pub->>'status');
end $$;
