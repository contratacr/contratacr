-- 814 (2026-12-24): two more areas of the private copy. Needs 813. `colas`, what the queues of the team show (docs/infra/colas-d1.md), points 1 to 3;
-- `contactos`, table reservations and conversations with a business (docs/infra/contactos-d1.md), point 4.
--  1. Twelve views with only what the other areas do not carry. A report leaves its view when it is resolved, and with that the copy: what
--     was written in it, and the e-mail left with it, are only there while someone has to read them. Never sent: the account or the
--     device of whoever reported, who decided a report, and the state of a place before and after a decision.
--  2. The log of decisions, without those states.
--  3. An index for the requests of people to add their business: without it each reading goes through every receipt of dir_place_actions.
--  4. Three views: each reservation without the device of a guest nor the fingerprint of its private link; the revision of the settings of
--     reservations; and each conversation with who has it unread, the first name of the customer and its last message. The rest of the
--     messages stay in the source: opening a conversation marks it read, so the source is asked anyway.
-- No table changes, and nothing changes for the current readers or for the areas already copied. Service role only.
-- Undo: docs/infra/rollback/814_queue_contact_copies.sql (before that of 813).
begin;
set local lock_timeout='5s';

create index if not exists dir_place_actions_owner_create on public.dir_place_actions(actor_id,action_id) where input->>'action'='create' and input->'source'->>'id'='owner';

create view public.dir_open_reports with(security_invoker=true) as
 select id,place_id,kind,message,contact_email,reporter_id is not null signed_in,created_at from public.dir_reports where status='open' and place_id is not null;
create view public.dir_open_review_flags with(security_invoker=true) as select id,review_id,reason,message,created_at from public.dir_review_flags where status='open';
create view public.dir_open_photo_flags with(security_invoker=true) as select id,media_id,reason,message,created_at from public.dir_place_media_flags where status='open';
create view public.dir_open_qa_flags with(security_invoker=true) as select id,target_kind,target_id,reason,message,created_at from public.dir_qa_flags where status='open';
create view public.dir_review_decisions with(security_invoker=true) as select id,moderated_at from public.dir_reviews where moderated_at is not null;
create view public.dir_question_details with(security_invoker=true) as select id,author_id,moderation_reason from public.dir_questions;
create view public.dir_answer_details with(security_invoker=true) as select id,author_id,moderation_reason from public.dir_answers;
create view public.dir_event_details with(security_invoker=true) as select id,moderation_reason,reviewed,revision,updated_at from public.dir_events;
create view public.dir_photo_details with(security_invoker=true) as select id,review_id,width,height,revision from public.dir_place_media where origin<>'seed';
create view public.dir_brand_details with(security_invoker=true) as select b.id,b.wikidata,b.revision,b.name_normalized from public.dir_brands b;
create view public.dir_place_brand_sources with(security_invoker=true) as select place_id,source from public.dir_place_brands;
create view public.dir_place_requests with(security_invoker=true) as
 select a.actor_id,a.action_id,p.id place_id,a.created_at,p.created_at place_created_at from public.dir_place_actions a join public.dir_places p on p.id=public.dir_try_uuid(a.input->>'placeId')
 where a.input->>'action'='create' and a.input->'source'->>'id'='owner';

create view public.dir_reservation_book with(security_invoker=true) as
 select id,place_id,kind,reference,day,slot_time,party_size,name,phone,email,note,customer_id,access_hash is not null has_link,status,revision,created_at from public.dir_reservations;
create view public.dir_reservation_revisions with(security_invoker=true) as select place_id,revision from public.dir_reservation_settings;
create view public.dir_place_inbox with(security_invoker=true) as
 select t.id,t.place_id,t.customer_id,t.kind,t.subject,t.request_group,t.last_message_at,coalesce(nullif(btrim(split_part(c.full_name,' ',1)),''),'Cliente') customer_name,
  t.customer_read_at is null or t.customer_read_at<t.last_message_at customer_unread,t.business_read_at is null or t.business_read_at<t.last_message_at business_unread,m.sender last_sender,m.body last_body
 from public.dir_place_threads t left join public.profiles c on c.id=t.customer_id
 left join lateral(select x.sender,x.body from public.dir_place_thread_messages x where x.thread_id=t.id order by x.created_at desc limit 1) m on true;

insert into public.area_sync_tables(tbl,area,keys,cols) values
 ('dir_reservation_book','contactos','{id}','{id,place_id,kind,reference,day,slot_time,party_size,name,phone,email,note,customer_id,has_link,status,revision,created_at}'),
 ('dir_reservation_revisions','contactos','{place_id}','{place_id,revision}'),
 ('dir_place_inbox','contactos','{id}','{id,place_id,customer_id,kind,subject,request_group,last_message_at,customer_name,customer_unread,business_unread,last_sender,last_body}'),
 ('dir_open_reports','colas','{id}','{id,place_id,kind,message,contact_email,signed_in,created_at}'),
 ('dir_open_review_flags','colas','{id}','{id,review_id,reason,message,created_at}'),
 ('dir_open_photo_flags','colas','{id}','{id,media_id,reason,message,created_at}'),
 ('dir_open_qa_flags','colas','{id}','{id,target_kind,target_id,reason,message,created_at}'),
 ('dir_review_decisions','colas','{id}','{id,moderated_at}'),
 ('dir_question_details','colas','{id}','{id,author_id,moderation_reason}'),
 ('dir_answer_details','colas','{id}','{id,author_id,moderation_reason}'),
 ('dir_event_details','colas','{id}','{id,moderation_reason,reviewed,revision,updated_at}'),
 ('dir_photo_details','colas','{id}','{id,review_id,width,height,revision}'),
 ('dir_brand_details','colas','{id}','{id,wikidata,revision,name_normalized}'),
 ('dir_place_brand_sources','colas','{place_id}','{place_id,source}'),
 ('dir_place_requests','colas','{actor_id,action_id}','{actor_id,action_id,place_id,created_at,place_created_at}'),
 ('dir_moderation_log','colas','{id}','{id,kind,decision,reason,target_id,place_id,actor_id,at}');
insert into public.area_sync_state(area) values('colas'),('contactos');

-- As area_sync_note and area_sync_note_row of 808 and 809, for the views: the name of the view is the first argument, its key the others.
create function public.area_sync_note_view() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare ar text;
begin
 select t.area into ar from public.area_sync_tables t where t.tbl=tg_argv[0];
 if ar is null or not public.area_sync_active(ar) then return null;end if;
 if tg_level='ROW' then
  insert into public.area_sync_log(area,tbl,k) select ar,tg_argv[0],(select jsonb_agg(v.j->x.c order by x.n) from unnest(tg_argv[1:]) with ordinality x(c,n))::text
   from(select case tg_op when 'DELETE' then to_jsonb(old) else to_jsonb(new) end j) v;
 else
  insert into public.area_sync_log(area,tbl,k) select distinct ar,tg_argv[0],(select jsonb_agg(to_jsonb(a)->x.c order by x.n) from unnest(tg_argv[1:]) with ordinality x(c,n))::text from changed a;
 end if;
 return null;
end $$;
-- Whoever changes their name changes it in their conversations.
create function public.area_sync_note_customer() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if public.area_sync_active('contactos') then
  insert into public.area_sync_log(area,tbl,k) select 'contactos','dir_place_inbox',jsonb_build_array(t.id)::text from public.dir_place_threads t where t.customer_id=new.id;end if;
 return null;
end $$;
revoke all on function public.area_sync_note_customer() from public,anon,authenticated;
revoke all on function public.area_sync_note_view() from public,anon,authenticated;

do $$ declare t record;args text;changed text;begin
 for t in select x.src,x.watched::text[] watched,a.tbl,a.keys from(values
   ('dir_reports','{status,place_id,kind,message,contact_email}','dir_open_reports'),
   ('dir_review_flags','{status}','dir_open_review_flags'),
   ('dir_place_media_flags','{status}','dir_open_photo_flags'),
   ('dir_qa_flags','{status}','dir_open_qa_flags'),
   ('dir_reviews','{moderated_at}','dir_review_decisions'),
   ('dir_questions','{author_id,moderation_reason}','dir_question_details'),
   ('dir_answers','{author_id,moderation_reason}','dir_answer_details'),
   ('dir_events','{moderation_reason,reviewed,revision,updated_at}','dir_event_details'),
   ('dir_place_media','{review_id,width,height,revision,origin}','dir_photo_details'),
   ('dir_brands','{wikidata,revision,name_normalized}','dir_brand_details'),
   ('dir_place_brands','{source}','dir_place_brand_sources'),
   ('dir_moderation_log','{kind,decision,reason,target_id,place_id,actor_id,at}','dir_moderation_log'),
   ('dir_reservations','{status,revision}','dir_reservation_book'),
   ('dir_reservation_settings','{revision}','dir_reservation_revisions')) x(src,watched,view) join public.area_sync_tables a on a.tbl=x.view loop
  select quote_literal(t.tbl)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
  select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.watched) with ordinality x(c,n);
  -- A new review has no decision yet.
  if t.src<>'dir_reviews' then execute format('create trigger area_sync_queue_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note_view(%s)',t.src,args);end if;
  execute format('create trigger area_sync_queue_update after update on public.%I for each row when (%s) execute function public.area_sync_note_view(%s)',t.src,changed,args);
  execute format('create trigger area_sync_queue_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note_view(%s)',t.src,args);
 end loop;
 -- The receipts of every other action, those of the importers included, are not noted.
 foreach changed in array array['insert','delete'] loop
  execute format($f$create trigger area_sync_queue_%1$s after %1$s on public.dir_place_actions for each row when (%2$s.input->>'action'='create' and %2$s.input->'source'->>'id'='owner') execute function public.area_sync_note_view('dir_place_requests','actor_id','action_id')$f$,changed,case changed when 'insert' then 'new' else 'old' end);
 end loop;
 -- A conversation: opening again one that was already read is not a change.
 foreach changed in array array['insert','delete'] loop
  execute format('create trigger area_sync_queue_%1$s after %1$s on public.dir_place_threads referencing %2$s table as changed for each statement execute function public.area_sync_note_view(''dir_place_inbox'',''id'')',changed,case changed when 'insert' then 'new' else 'old' end);
  execute format('create trigger area_sync_queue_%1$s after %1$s on public.dir_place_thread_messages referencing %2$s table as changed for each statement execute function public.area_sync_note_view(''dir_place_inbox'',''thread_id'')',changed,case changed when 'insert' then 'new' else 'old' end);
 end loop;
 for t in select a.tbl from public.area_sync_tables a where a.area in('colas','contactos') and a.tbl<>'dir_moderation_log' loop
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t.tbl);execute format('grant select on public.%I to service_role',t.tbl);
 end loop;
end $$;
create trigger area_sync_queue_update after update on public.dir_place_threads for each row when(
 (old.place_id,old.customer_id,old.kind,old.subject,old.request_group,old.last_message_at,old.customer_read_at is null or old.customer_read_at<old.last_message_at,old.business_read_at is null or old.business_read_at<old.last_message_at)
 is distinct from (new.place_id,new.customer_id,new.kind,new.subject,new.request_group,new.last_message_at,new.customer_read_at is null or new.customer_read_at<new.last_message_at,new.business_read_at is null or new.business_read_at<new.last_message_at))
 execute function public.area_sync_note_view('dir_place_inbox','id');
create trigger area_sync_queue_update after update on public.dir_place_thread_messages for each row execute function public.area_sync_note_view('dir_place_inbox','thread_id');
create trigger area_sync_queue_customer after update of full_name on public.profiles for each row when(old.full_name is distinct from new.full_name) execute function public.area_sync_note_customer();
notify pgrst,'reload schema';
commit;
