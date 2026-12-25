-- 840 (2026-12-25): a message sent twice is saved once (docs/infra/envio-una-vez.md). Needs 581, 660, 776 and 806.
--  1. direct_message_sends: the key the device gave to each send, unique per person and conversation, and which message it became. It is not a column of
--     direct_messages, so the copy of the chat in D1 does not change. Kept two days: a retry never comes later than that.
--  2. send_direct_message_once: with a key already used it gives back the message that was saved, without a second notice, push or count. It has another
--     name on purpose: send_direct_message_atomic and send_direct_voice_message_atomic stay as they are for whoever calls without a key.
--  3. Conversations with a business already had a key (action_id). Two calls at the same instant could still open two quote requests, or answer with an
--     error for a message that was saved: now the second one waits and gets the same receipt. The same key with another text is refused.
-- It may be applied before or after the application: each works without the other. Undo: docs/infra/rollback/840_message_sent_once.sql
begin;
set local lock_timeout='5s';

create table public.direct_message_sends(
 conversation_id uuid not null references public.direct_conversations(id) on delete cascade,
 sender_id uuid not null,
 send_key uuid not null,
 message_id uuid not null unique references public.direct_messages(id) on delete cascade,
 content text not null check(length(content) between 1 and 64),
 created_at timestamptz not null default now(),
 primary key(conversation_id,sender_id,send_key)
);
create index direct_message_sends_created on public.direct_message_sends(created_at);
alter table public.direct_message_sends enable row level security;
revoke all on public.direct_message_sends from public,anon,authenticated;
grant select,insert,update,delete on public.direct_message_sends to service_role;

-- p_content is a digest of what is being sent: it tells a retry from another message that arrived with the same key.
create function public.send_direct_message_once(p_conversation_id uuid,p_sender_id uuid,p_send_key uuid,p_content text,p_body text,p_attachment_urls jsonb default '[]'::jsonb,
 p_voice_key text default null,p_voice_duration_ms integer default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare c public.direct_conversations;s public.direct_message_sends;mid uuid;again boolean:=false;
begin
 if p_send_key is null or p_content is null then raise exception 'Invalid send' using errcode='22023';end if;
 -- The same lock as the send itself: of two calls at once, the second reads after the first one was saved.
 select * into c from public.direct_conversations where id=p_conversation_id for update;
 if not found then raise exception 'Conversation not found' using errcode='P0002';end if;
 if p_sender_id is null or p_sender_id not in(c.client_id,c.professional_profile_id) then raise exception 'Sender is not a participant' using errcode='42501';end if;
 if c.status<>'open' then raise exception 'Conversation is not open' using errcode='42501';end if;
 select * into s from public.direct_message_sends where conversation_id=p_conversation_id and sender_id=p_sender_id and send_key=p_send_key;
 if found then
  if s.content<>p_content then raise exception 'Send key already used' using errcode='22023',hint='send_key_reused';end if;
  mid:=s.message_id;again:=true;
 else
  if p_voice_key is null then select m.id into mid from public.send_direct_message_atomic(p_conversation_id,p_sender_id,p_body,p_attachment_urls) m;
  else select m.id into mid from public.send_direct_voice_message_atomic(p_conversation_id,p_sender_id,p_body,p_voice_key,p_voice_duration_ms) m;end if;
  insert into public.direct_message_sends(conversation_id,sender_id,send_key,message_id,content) values(p_conversation_id,p_sender_id,p_send_key,mid,p_content);
  delete from public.direct_message_sends d where d.ctid=any(array(select o.ctid from public.direct_message_sends o where o.created_at<now()-interval '2 days' order by o.created_at limit 20 for update skip locked));
 end if;
 -- Not whether the other person read it or hid it: the history says that, with its own rules.
 return (select jsonb_build_object('replayed',again,'message',to_jsonb(m)-'read_at'-'hidden_for') from public.direct_messages m where m.id=mid);
end $$;
revoke all on function public.send_direct_message_once(uuid,uuid,uuid,text,text,jsonb,text,integer) from public,anon,authenticated;
grant execute on function public.send_direct_message_once(uuid,uuid,uuid,text,text,jsonb,text,integer) to service_role;

-- Conversations with a business: as in 581, with the wait and the check of the text.
create or replace function public.dir_place_message_send(p_actor uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
<<sending>>
declare aid uuid;k text;body text;subj text;origin public.dir_places;targets uuid[];t uuid;th uuid;out jsonb:='[]';also jsonb;s text;cand jsonb;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object'
  or exists(select 1 from jsonb_object_keys(p_input) x where x not in('actionId','slug','kind','subject','body','alsoSlugs')) then
  raise exception 'Invalid message' using errcode='22023';end if;
 aid:=public.dir_try_uuid(p_input->>'actionId');k:=p_input->>'kind';body:=btrim(coalesce(p_input->>'body',''));subj:=nullif(btrim(coalesce(p_input->>'subject','')),'');
 if aid is null or k not in('message','quote') or not public.dir_place_text_ok(body,2000) or (subj is not null and not public.dir_place_text_ok(subj,120))
  or (k='quote' and subj is null) then raise exception 'Invalid message' using errcode='22023';end if;
 -- The same action sent twice at once waits here, and finds what the first one saved.
 perform pg_advisory_xact_lock(hashtextextended('dir_place_message:'||p_actor||':'||aid,0));
 -- Same action again: the same receipt. With another text it is another message: it is not taken for sent.
 if exists(select 1 from public.dir_place_thread_messages m where m.action_id=aid and m.author_id=p_actor and m.body<>sending.body) then
  raise exception 'Action already used' using errcode='22023',hint='dir_message_reused';end if;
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
declare aid uuid;tid uuid;body text;side text;mid uuid;saved text;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object'
  or exists(select 1 from jsonb_object_keys(p_input) x where x not in('actionId','threadId','body')) then raise exception 'Invalid message' using errcode='22023';end if;
 aid:=public.dir_try_uuid(p_input->>'actionId');tid:=public.dir_try_uuid(p_input->>'threadId');body:=btrim(coalesce(p_input->>'body',''));
 if aid is null or tid is null or not public.dir_place_text_ok(body,2000) then raise exception 'Invalid message' using errcode='22023';end if;
 side:=public.dir_place_thread_side(p_actor,tid);
 -- The same action sent twice at once waits here, and finds what the first one saved.
 perform pg_advisory_xact_lock(hashtextextended('dir_place_message:'||p_actor||':'||aid,0));
 select m.id,m.body into mid,saved from public.dir_place_thread_messages m where m.action_id=aid and m.thread_id=tid and m.author_id=p_actor;
 if mid is not null and saved<>body then raise exception 'Action already used' using errcode='22023',hint='dir_message_reused';end if;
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
declare aid uuid;rid uuid;body text;r public.dir_reviews;th uuid;mid uuid;saved text;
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
 -- The same action sent twice at once waits here, and finds what the first one saved.
 perform pg_advisory_xact_lock(hashtextextended('dir_place_message:'||p_actor||':'||aid,0));
 select id into th from public.dir_place_threads where place_id=r.place_id and review_id=r.id and kind='review';
 if th is null then
  insert into public.dir_place_threads(place_id,customer_id,kind,review_id,created_by) values(r.place_id,r.author_id,'review',r.id,'business') returning id into th;
 end if;
 select m.id,m.body into mid,saved from public.dir_place_thread_messages m where m.action_id=aid and m.thread_id=th and m.author_id=p_actor;
 if mid is not null and saved<>body then raise exception 'Action already used' using errcode='22023',hint='dir_message_reused';end if;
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
