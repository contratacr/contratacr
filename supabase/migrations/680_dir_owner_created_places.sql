-- «Crear mi negocio» (owner 2026-12-09, Yelp for Business model): a signed-in person whose business is not in the
-- directory creates it and OWNS it at once; the business is published when its phone is verified with a one-time code.
-- * New claim method 'owner_created': the standard claim records of a completed claim (dir_place_claims approved,
--   dir_place_claim_events opened/approved, dir_place_managers owner, dir_places.claim_status 'claimed'), so the place
--   appears in «Mi negocio» with every owner tool. The person created the place, so no reviewer is involved (the
--   reviewer check exempts this method); it never raises the verification level by itself.
-- * dir_place_owner_create: draft place (source 'owner', listed in /admin/directorio «Lugares nuevos» like the requests),
--   optional hours, owner claim. Caps: 3 per account and day, 5 unpublished at once. Exact duplicates (same normalized
--   name in the same canton, any section) of a PUBLISHED place are refused (hint dir_place_possible_duplicate); the
--   person's own draft of the same name answers dir_owner_create_own_pending.
-- * dir_place_phone_checks + dir_owner_phone_send_code / dir_owner_phone_verify: code to the phone (or WhatsApp) the owner
--   typed, only while SMS is on (dir_claim_sms_enabled(), as for phone_listed). Same shape as the claim codes (HMAC hash from the server, 10 minutes, 3 sends a day, 60 s cooldown, 5 tries
--   per code). A correct code publishes the place and raises its level to 'claimed'. Only for places created through
--   dir_place_owner_create by this same person and still in draft: an owner can never self-publish a place the team hid.
-- * «Pendiente de verificación» needs no new column: draft + an approved 'owner_created' claim.
-- Not applied automatically: apply on test before using «Crear mi negocio» (the API answers 503 migration_missing).
begin;

-- ---------------------------------------------------------------- method 'owner_created'
alter table public.dir_place_claims drop constraint if exists dir_place_claims_method_check;
alter table public.dir_place_claims add constraint dir_place_claims_method_check
 check(method in('phone_listed','email_listed','hacienda_juridica','document_review','email_domain','owner_created'));
alter table public.dir_place_claims drop constraint if exists dir_place_claims_reviewer_check;
alter table public.dir_place_claims add constraint dir_place_claims_reviewer_check
 check(status<>'approved' or method in('phone_listed','email_listed','email_domain','owner_created') or reviewed_by is not null);

create or replace function public.dir_claim_evidence_ok(p_method text,p_claim uuid,p_evidence jsonb) returns boolean
language sql stable security invoker set search_path=public,pg_temp as $$
 select jsonb_typeof(p_evidence)='object' and case
  when p_method in('phone_listed','email_listed','email_domain','owner_created') then p_evidence='{}'::jsonb
  when p_method='document_review' then
   not exists(select 1 from jsonb_object_keys(p_evidence) k where k not in('documents'))
   and jsonb_typeof(p_evidence->'documents')='array' and jsonb_array_length(p_evidence->'documents') between 1 and 5
   and not exists(select 1 from jsonb_array_elements(p_evidence->'documents') d where jsonb_typeof(d)<>'object'
    or exists(select 1 from jsonb_object_keys(d) k where k not in('path','kind'))
    or coalesce(d->>'kind','') not in('municipal_license','legal_personhood','health_permit','utility_bill','other')
    or left(coalesce(d->>'path',''),48)<>'dir-claims/'||p_claim::text||'/'
    or coalesce(d->>'path','')!~('^dir-claims/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,100}$'))
  when p_method='hacienda_juridica' then
   not exists(select 1 from jsonb_object_keys(p_evidence) k where k not in('hacienda'))
   and jsonb_typeof(p_evidence->'hacienda')='object'
   and not exists(select 1 from jsonb_object_keys(p_evidence->'hacienda') k where k not in('cedula','officialName','score','matched','provider','checkedAt'))
   and coalesce(p_evidence#>>'{hacienda,cedula}','')~'^3[0-9]{9}$'
   and length(coalesce(p_evidence#>>'{hacienda,officialName}','')) between 2 and 300
   and jsonb_typeof(p_evidence#>'{hacienda,score}')='number' and (p_evidence#>>'{hacienda,score}')::numeric between 0.6 and 1
   and p_evidence#>'{hacienda,matched}'='true'::jsonb and p_evidence#>>'{hacienda,provider}'='hacienda_api'
  else false end $$;

-- ---------------------------------------------------------------- phone check of an owner-created place
create table if not exists public.dir_place_phone_checks(
 place_id uuid primary key references public.dir_places(id),
 user_id uuid not null,
 otp_hash text check(otp_hash~'^[a-f0-9]{64}$'),
 otp_expires_at timestamptz,
 otp_attempts smallint not null default 0 check(otp_attempts between 0 and 5),
 sends smallint not null default 0 check(sends between 0 and 3),
 window_started_at timestamptz not null default clock_timestamp(),
 last_sent_at timestamptz,
 verified_at timestamptz,
 created_at timestamptz not null default clock_timestamp(),
 check((otp_hash is null)=(otp_expires_at is null))
);
alter table public.dir_place_phone_checks enable row level security;
revoke all on public.dir_place_phone_checks from public,anon,authenticated,service_role;
grant select,insert,update on public.dir_place_phone_checks to service_role;

-- The place this person created with «Crear mi negocio» and still owns: its approved 'owner_created' claim.
create or replace function public.dir_owner_created_claim(p_actor uuid,p_place uuid) returns uuid
language sql stable security invoker set search_path=public,pg_temp as $$
 select c.id from public.dir_place_claims c
  join public.dir_place_managers m on m.place_id=c.place_id and m.claim_id=c.id and m.user_id=p_actor and m.role='owner' and m.status='active'
 where c.place_id=p_place and c.claimant_id=p_actor and c.method='owner_created' and c.status='approved' limit 1 $$;

-- ---------------------------------------------------------------- create
-- Input: {actionId, placeId, claimId, place:{slug, vertical, name, ...}, hours?:[{weekday,opens,closes}]}.
-- placeId and claimId are derived by the server from the person and actionId (a retry never creates a second place).
create or replace function public.dir_place_owner_create(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare aid uuid;cid uuid;pid uuid;prior jsonb;pl jsonb:=p_input->'place';created jsonb;rev integer;nm text;result jsonb;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object' then raise exception 'Invalid business' using errcode='22023';end if;
 aid:=public.dir_try_uuid(p_input->>'actionId');cid:=public.dir_try_uuid(p_input->>'claimId');pid:=public.dir_try_uuid(p_input->>'placeId');
 if aid is null or cid is null or pid is null or jsonb_typeof(pl)<>'object'
  or exists(select 1 from jsonb_object_keys(p_input) k where k not in('actionId','claimId','placeId','place','hours'))
  or (p_input ? 'hours' and jsonb_typeof(p_input->'hours')<>'array') then
  raise exception 'Invalid business' using errcode='22023';end if;
 prior:=public.dir_action_receipt(p_actor,aid,p_input);if prior is not null then return prior;end if;
 perform pg_advisory_xact_lock(hashtextextended('dir-owner-create:'||p_actor::text,0));
 if (select count(*) from public.dir_place_claims where claimant_id=p_actor and method='owner_created' and created_at>clock_timestamp()-interval '1 day')>=3 then
  raise exception 'Too many new businesses' using errcode='54000',hint='dir_signup_cap';end if;
 if (select count(*) from public.dir_place_claims c join public.dir_places p on p.id=c.place_id
     where c.claimant_id=p_actor and c.method='owner_created' and p.status='draft')>=5 then
  raise exception 'Too many unpublished businesses' using errcode='54000',hint='dir_signup_open_cap';end if;
 nm:=public.dir_normalize(pl->>'name');
 -- Only PUBLISHED places block (an unverified draft of someone else must never squat a name the real owner needs),
 -- plus this person's own drafts (they already created it: «Mi negocio»).
 if exists(select 1 from public.dir_places x where x.name_normalized=nm and x.status='published' and x.admin_area_2 is not null
   and public.dir_normalize(x.admin_area_2)=public.dir_normalize(pl->>'adminArea2')) then
  raise exception 'This business may already be listed' using errcode='23505',hint='dir_place_possible_duplicate';end if;
 if exists(select 1 from public.dir_places x join public.dir_place_claims c on c.place_id=x.id and c.claimant_id=p_actor and c.method='owner_created'
   where x.name_normalized=nm and x.status='draft' and public.dir_normalize(coalesce(x.admin_area_2,''))=public.dir_normalize(coalesce(pl->>'adminArea2',''))) then
  raise exception 'You already created this business' using errcode='23505',hint='dir_owner_create_own_pending';end if;
 perform pg_advisory_xact_lock(hashtextextended('dir-place:'||pid::text,0));
 created:=public.dir_place_mutate(p_actor,jsonb_build_object('action','create','actionId',public.dir_derived_uuid(aid,'owner-create-place'),'placeId',pid,'revision',0,'place',pl,'source',jsonb_build_object('id','owner')));
 rev:=(created->>'revision')::integer;
 if jsonb_array_length(coalesce(p_input->'hours','[]'::jsonb))>0 then
  created:=public.dir_place_mutate(p_actor,jsonb_build_object('action','hours','actionId',public.dir_derived_uuid(aid,'owner-create-hours'),'placeId',pid,'revision',rev,'hours',p_input->'hours','source',jsonb_build_object('id','owner')));
 end if;
 perform public.dir_claim_insert(p_actor,aid,cid,pid,'owner_created',null,false,false,null,'{}'::jsonb);
 perform public.dir_claim_finish(cid,'approved',p_actor,public.dir_derived_uuid(aid,'owner-approve'),null,null);
 result:=jsonb_build_object('placeId',pid,'slug',created->>'slug','claimId',cid,'placeStatus','draft');
 insert into public.dir_place_actions(actor_id,action_id,input,result) values(p_actor,aid,p_input,result);
 return result;
end $$;

-- ---------------------------------------------------------------- phone code
-- Input: {placeId, codeHash}. codeHash = HMAC-SHA256(server pepper, placeId:code). Result carries the destination for the
-- server-side sender; routes must not echo it to the browser.
create or replace function public.dir_owner_phone_send_code(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare pid uuid;p public.dir_places;k public.dir_place_phone_checks;dest text;exp timestamptz;sent smallint;
begin
 pid:=public.dir_try_uuid(p_input->>'placeId');
 if p_actor is null or pid is null or coalesce(p_input->>'codeHash','')!~'^[a-f0-9]{64}$'
  or exists(select 1 from jsonb_object_keys(p_input) k where k not in('placeId','codeHash')) then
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

-- Input: {placeId, codeHash}. A correct code publishes the place (status action, source 'owner') and marks the level
-- 'claimed'. A wrong code is recorded; after 5 the code is spent and a new one must be requested.
create or replace function public.dir_owner_phone_verify(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare pid uuid;cid uuid;p public.dir_places;k public.dir_place_phone_checks;tries smallint;pub jsonb;
begin
 pid:=public.dir_try_uuid(p_input->>'placeId');
 if p_actor is null or pid is null or coalesce(p_input->>'codeHash','')!~'^[a-f0-9]{64}$'
  or exists(select 1 from jsonb_object_keys(p_input) k where k not in('placeId','codeHash')) then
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

do $$declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
   and p.proname in('dir_claim_evidence_ok','dir_owner_created_claim','dir_place_owner_create','dir_owner_phone_send_code','dir_owner_phone_verify') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;end $$;
notify pgrst,'reload schema';
commit;
