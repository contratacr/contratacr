-- Undo 840 (docs/infra/envio-una-vez.md). The application may stay as it is: without the function it sends as before. No message is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.send_direct_message_once(uuid,uuid,uuid,text,text,jsonb,text,integer);
drop table if exists public.direct_message_sends;
-- The three functions of the conversations with a business, as in 581.
create or replace function public.dir_place_message_send(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare aid uuid;k text;body text;subj text;origin public.dir_places;targets uuid[];t uuid;th uuid;out jsonb:='[]';also jsonb;s text;cand jsonb;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object'
  or exists(select 1 from jsonb_object_keys(p_input) x where x not in('actionId','slug','kind','subject','body','alsoSlugs')) then
  raise exception 'Invalid message' using errcode='22023';end if;
 aid:=public.dir_try_uuid(p_input->>'actionId');k:=p_input->>'kind';body:=btrim(coalesce(p_input->>'body',''));subj:=nullif(btrim(coalesce(p_input->>'subject','')),'');
 if aid is null or k not in('message','quote') or not public.dir_place_text_ok(body,2000) or (subj is not null and not public.dir_place_text_ok(subj,120))
  or (k='quote' and subj is null) then raise exception 'Invalid message' using errcode='22023';end if;
 -- Same action again: the same receipt.
 if exists(select 1 from public.dir_place_thread_messages m where m.action_id=aid and m.author_id=p_actor) then
  return jsonb_build_object('replayed',true,'threads',(select jsonb_agg(jsonb_build_object('threadId',th2.id,'slug',p.slug,'name',p.name) order by p.name)
   from public.dir_place_thread_messages m join public.dir_place_threads th2 on th2.id=m.thread_id join public.dir_places p on p.id=th2.place_id
   where m.action_id=aid and m.author_id=p_actor));end if;
 select * into origin from public.dir_places where slug=p_input->>'slug';
 if not found or not public.dir_place_messaging_ok(origin.id) then raise exception 'Place does not take messages' using errcode='42501',hint='dir_message_unavailable';end if;
 if exists(select 1 from public.dir_place_managers m where m.place_id=origin.id and m.user_id=p_actor and m.status='active') then
  raise exception 'Own place' using errcode='42501',hint='dir_message_own_place';end if;
 -- 20 new conversations a day per person; 60 messages a day.
 if (select count(*) from public.dir_place_threads where customer_id=p_actor and created_by='customer' and created_at>clock_timestamp()-interval '1 day')>=20
  or (select count(*) from public.dir_place_thread_messages where author_id=p_actor and created_at>clock_timestamp()-interval '1 day')>=60 then
  raise exception 'Daily limit' using errcode='42501',hint='dir_message_limit';end if;
 targets:=array[origin.id];
 also:=coalesce(p_input->'alsoSlugs','[]');
 if jsonb_typeof(also)<>'array' or (k='message' and jsonb_array_length(also)>0) or jsonb_array_length(also)>4 then raise exception 'Invalid message' using errcode='22023';end if;
 if jsonb_array_length(also)>0 then
  cand:=public.dir_place_quote_candidates(origin.slug,p_actor);
  for s in select jsonb_array_elements_text(also) loop
   if not exists(select 1 from jsonb_array_elements(cand) c where c->>'slug'=s) then raise exception 'Not a candidate' using errcode='22023',hint='dir_message_candidate';end if;
   select id into t from public.dir_places where slug=s;
   if t=any(targets) then raise exception 'Invalid message' using errcode='22023';end if;
   targets:=targets||t;
  end loop;
 end if;
 foreach t in array targets loop
  if k='message' then
   select id into th from public.dir_place_threads where place_id=t and customer_id=p_actor and kind='message';
   if th is null then insert into public.dir_place_threads(place_id,customer_id,kind,subject,created_by) values(t,p_actor,'message',subj,'customer') returning id into th;end if;
  else
   insert into public.dir_place_threads(place_id,customer_id,kind,subject,request_group,created_by) values(t,p_actor,'quote',subj,aid,'customer') returning id into th;
  end if;
  insert into public.dir_place_thread_messages(thread_id,action_id,sender,author_id,body) values(th,aid,'customer',p_actor,body);
  update public.dir_place_threads set last_message_at=clock_timestamp(),customer_read_at=clock_timestamp() where id=th;
  perform public.dir_place_thread_notify(th,'business',case k when 'quote' then 'dir_quote_received' else 'dir_message_received' end);
  out:=out||jsonb_build_object('threadId',th,'slug',(select slug from public.dir_places where id=t),'name',(select name from public.dir_places where id=t));
 end loop;
 return jsonb_build_object('replayed',false,'threads',out);
end $$;

create or replace function public.dir_place_message_reply(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare aid uuid;tid uuid;body text;side text;mid uuid;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object'
  or exists(select 1 from jsonb_object_keys(p_input) x where x not in('actionId','threadId','body')) then raise exception 'Invalid message' using errcode='22023';end if;
 aid:=public.dir_try_uuid(p_input->>'actionId');tid:=public.dir_try_uuid(p_input->>'threadId');body:=btrim(coalesce(p_input->>'body',''));
 if aid is null or tid is null or not public.dir_place_text_ok(body,2000) then raise exception 'Invalid message' using errcode='22023';end if;
 side:=public.dir_place_thread_side(p_actor,tid);
 select id into mid from public.dir_place_thread_messages where action_id=aid and thread_id=tid;
 if mid is not null then return jsonb_build_object('messageId',mid,'replayed',true);end if;
 if (select count(*) from public.dir_place_thread_messages where author_id=p_actor and created_at>clock_timestamp()-interval '1 day')>=(case side when 'business' then 300 else 60 end) then
  raise exception 'Daily limit' using errcode='42501',hint='dir_message_limit';end if;
 if side='business' and not exists(select 1 from public.dir_place_threads th join public.dir_places p on p.id=th.place_id where th.id=tid and p.status in('published','hidden','draft')) then
  raise exception 'Place cannot answer' using errcode='42501',hint='dir_message_unavailable';end if;
 insert into public.dir_place_thread_messages(thread_id,action_id,sender,author_id,body) values(tid,aid,side,p_actor,body) returning id into mid;
 if side='business' then update public.dir_place_threads set last_message_at=clock_timestamp(),business_read_at=clock_timestamp() where id=tid;
 else update public.dir_place_threads set last_message_at=clock_timestamp(),customer_read_at=clock_timestamp() where id=tid;end if;
 perform public.dir_place_thread_notify(tid,case side when 'business' then 'customer' else 'business' end,'dir_message_received');
 return jsonb_build_object('messageId',mid,'replayed',false,'sender',side);
end $$;

create or replace function public.dir_place_message_to_reviewer(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare aid uuid;rid uuid;body text;r public.dir_reviews;th uuid;mid uuid;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object'
  or exists(select 1 from jsonb_object_keys(p_input) x where x not in('actionId','reviewId','body')) then raise exception 'Invalid message' using errcode='22023';end if;
 aid:=public.dir_try_uuid(p_input->>'actionId');rid:=public.dir_try_uuid(p_input->>'reviewId');body:=btrim(coalesce(p_input->>'body',''));
 if aid is null or rid is null or not public.dir_place_text_ok(body,2000) then raise exception 'Invalid message' using errcode='22023';end if;
 select * into r from public.dir_reviews where id=rid;
 if not found then raise exception 'Review not found' using errcode='P0002';end if;
 if not exists(select 1 from public.dir_place_managers m where m.place_id=r.place_id and m.user_id=p_actor and m.status='active') then
  raise exception 'Only the business' using errcode='42501',hint='dir_tool_not_manager';end if;
 if r.author_id is null or r.author_id=p_actor or r.moderation_status<>'published' then raise exception 'No private message for this review' using errcode='42501',hint='dir_message_no_author';end if;
 select id into th from public.dir_place_threads where place_id=r.place_id and review_id=r.id and kind='review';
 if th is null then
  insert into public.dir_place_threads(place_id,customer_id,kind,review_id,created_by) values(r.place_id,r.author_id,'review',r.id,'business') returning id into th;
 end if;
 select id into mid from public.dir_place_thread_messages where action_id=aid and thread_id=th;
 if mid is not null then return jsonb_build_object('threadId',th,'messageId',mid,'replayed',true);end if;
 -- One private message per review until the author answers (no follow-up pressure).
 if exists(select 1 from public.dir_place_thread_messages where thread_id=th)
  and not exists(select 1 from public.dir_place_thread_messages where thread_id=th and sender='customer') then
  raise exception 'Wait for the answer' using errcode='42501',hint='dir_message_wait';end if;
 insert into public.dir_place_thread_messages(thread_id,action_id,sender,author_id,body) values(th,aid,'business',p_actor,body) returning id into mid;
 update public.dir_place_threads set last_message_at=clock_timestamp(),business_read_at=clock_timestamp() where id=th;
 perform public.dir_place_thread_notify(th,'customer','dir_message_received');
 return jsonb_build_object('threadId',th,'messageId',mid,'replayed',false);
end $$;
revoke all on function public.dir_place_message_send(uuid,jsonb),public.dir_place_message_reply(uuid,jsonb),public.dir_place_message_to_reviewer(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.dir_place_message_send(uuid,jsonb),public.dir_place_message_reply(uuid,jsonb),public.dir_place_message_to_reviewer(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
