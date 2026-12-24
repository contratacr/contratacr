-- 814 (2026-12-24): what the queues of the team show, in one more area of the private copy (docs/infra/colas-d1.md). Needs 813.
--  1. Twelve views with only what the other areas do not carry. A report leaves its view when it is resolved, and with that the copy: what
--     was written in it, and the e-mail left with it, are only there while someone has to read them. Never sent: the account or the
--     device of whoever reported, who decided a report, and the state of a place before and after a decision.
--  2. The log of decisions, without those states.
--  3. An index for the requests of people to add their business: without it each reading goes through every receipt of dir_place_actions.
-- No table changes, and nothing changes for the current readers or for the areas already copied. Service role only.
-- Undo: docs/infra/rollback/814_queue_copies.sql (before that of 813).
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

insert into public.area_sync_tables(tbl,area,keys,cols) values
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
insert into public.area_sync_state(area) values('colas');

-- As area_sync_note and area_sync_note_row of 808 and 809, for the views: the name of the view is the first argument, its key the others.
create function public.area_sync_note_view() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not public.area_sync_active('colas') then return null;end if;
 if tg_level='ROW' then
  insert into public.area_sync_log(area,tbl,k) select 'colas',tg_argv[0],(select jsonb_agg(v.j->x.c order by x.n) from unnest(tg_argv[1:]) with ordinality x(c,n))::text
   from(select case tg_op when 'DELETE' then to_jsonb(old) else to_jsonb(new) end j) v;
 else
  insert into public.area_sync_log(area,tbl,k) select 'colas',tg_argv[0],(select jsonb_agg(to_jsonb(a)->x.c order by x.n) from unnest(tg_argv[1:]) with ordinality x(c,n))::text from changed a;
 end if;
 return null;
end $$;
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
   ('dir_moderation_log','{kind,decision,reason,target_id,place_id,actor_id,at}','dir_moderation_log')) x(src,watched,view) join public.area_sync_tables a on a.tbl=x.view loop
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
 for t in select a.tbl from public.area_sync_tables a where a.area='colas' and a.tbl<>'dir_moderation_log' loop
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t.tbl);execute format('grant select on public.%I to service_role',t.tbl);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
