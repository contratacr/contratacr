-- 581 (directory, 2026-11-28, Yelp parity rows Y20, Y21, Y33, Y35): conversations between people and claimed
-- businesses inside ContrataCR, the multi-business quote request, the private message of a business to the author of a
-- review, and the owner's «Sobre el negocio» text.
-- * dir_place_threads: one conversation per place and person. kind 'message' (one open general conversation per pair),
--   'quote' (one per request; a request sent to several businesses shares request_group, and every business sees only
--   its own conversation), 'review' (started by the business from a review with an account author; one per review).
-- * dir_place_thread_messages: the messages, idempotent by (action_id, thread_id). Bodies 1-2000 characters.
-- * Only places that are published, claimed and have an active manager receive messages (dir_place_messaging_ok).
-- * A quote request goes to the chosen place plus at most 4 more that the PERSON picks explicitly from
--   dir_place_quote_candidates (same section, messaging enabled, nearest first; never ordered by payment).
-- * Every new message writes an in-app notification for the other side with data.push_suppressed=true (the push outbox
--   trigger marks it 'suppressed'): no e-mail, SMS or push is sent. Types come from migration 580.
-- * dir_place_about: owner text «Sobre el negocio» (1-1500 characters, no links), CAS by revision, shown on the page.
-- RLS on, service_role only, functions security invoker with a pinned search_path. Idempotent.
begin;

create table if not exists public.dir_place_threads(
 id uuid primary key default gen_random_uuid(),
 place_id uuid not null references public.dir_places(id) on delete cascade,
 customer_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check(kind in('message','quote','review')),
 subject text check(subject is null or length(subject) between 1 and 120),
 review_id uuid references public.dir_reviews(id) on delete set null,
 request_group uuid,
 created_by text not null check(created_by in('customer','business')),
 created_at timestamptz not null default clock_timestamp(),
 last_message_at timestamptz not null default clock_timestamp(),
 customer_read_at timestamptz,
 business_read_at timestamptz
);
create unique index if not exists dir_place_threads_message_pair on public.dir_place_threads(place_id,customer_id) where kind='message';
create unique index if not exists dir_place_threads_review on public.dir_place_threads(place_id,review_id) where kind='review';
create index if not exists dir_place_threads_customer on public.dir_place_threads(customer_id,last_message_at desc);
create index if not exists dir_place_threads_place on public.dir_place_threads(place_id,last_message_at desc);
create table if not exists public.dir_place_thread_messages(
 id uuid primary key default gen_random_uuid(),
 thread_id uuid not null references public.dir_place_threads(id) on delete cascade,
 action_id uuid not null,
 sender text not null check(sender in('customer','business')),
 author_id uuid not null,
 body text not null check(length(body) between 1 and 2000),
 created_at timestamptz not null default clock_timestamp(),
 unique(action_id,thread_id)
);
create index if not exists dir_place_thread_messages_thread on public.dir_place_thread_messages(thread_id,created_at);
create index if not exists dir_place_thread_messages_author on public.dir_place_thread_messages(author_id,created_at desc);
create table if not exists public.dir_place_about(
 place_id uuid primary key references public.dir_places(id) on delete cascade,
 about text not null check(length(about) between 1 and 1500),
 revision integer not null default 1,
 updated_by uuid not null,
 updated_at timestamptz not null default clock_timestamp()
);
do $$declare t text;begin foreach t in array array['dir_place_threads','dir_place_thread_messages','dir_place_about'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
end loop;end $$;

create or replace function public.dir_place_messaging_ok(p_place uuid) returns boolean
language sql stable security invoker set search_path=public,pg_temp as $$
 select exists(select 1 from public.dir_places p where p.id=p_place and p.status='published' and p.claim_status='claimed'
  and exists(select 1 from public.dir_place_managers m where m.place_id=p.id and m.status='active')) $$;

create or replace function public.dir_place_text_ok(p_text text,p_max integer) returns boolean
language sql immutable security invoker set search_path=public,pg_temp as $$
 select p_text is not null and length(btrim(p_text)) between 1 and p_max
  and btrim(p_text) !~* '(https?://|www\.|[a-z0-9-]+\.(com|net|org|cr|io|co|info|biz|site|online|shop)(/|\s|$))' $$;

-- In-app notice for every active manager of a place, or for the customer (push suppressed: no push, e-mail or SMS).
create or replace function public.dir_place_thread_notify(p_thread uuid,p_to text,p_type text) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
declare th public.dir_place_threads;pl public.dir_places;
begin
 select * into th from public.dir_place_threads where id=p_thread;
 select * into pl from public.dir_places where id=th.place_id;
 if p_to='business' then
  insert into public.notifications(user_id,type,title,message,data)
  select m.user_id,p_type,case p_type when 'dir_quote_received' then 'Nueva solicitud de cotización' else 'Nuevo mensaje de un cliente' end,
   case p_type when 'dir_quote_received' then format('"%s" recibió una solicitud de cotización.',pl.name) else format('"%s" recibió un mensaje.',pl.name) end,
   jsonb_build_object('link','/dashboard/negocio/mensajes?conversacion='||th.id,'thread_id',th.id,'place_name',pl.name,'place_slug',pl.slug,'audience','business','push_suppressed',true)
  from public.dir_place_managers m join public.profiles pr on pr.id=m.user_id
  where m.place_id=th.place_id and m.status='active' and m.user_id<>th.customer_id;
 else
  insert into public.notifications(user_id,type,title,message,data)
  values(th.customer_id,'dir_message_received','Nuevo mensaje de un negocio',format('"%s" le respondió.',pl.name),
   jsonb_build_object('link','/mis-mensajes?conversacion='||th.id,'thread_id',th.id,'place_name',pl.name,'place_slug',pl.slug,'audience','customer','push_suppressed',true));
 end if;
end $$;

create or replace function public.dir_place_quote_candidates(p_slug text,p_actor uuid) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 with o as(select * from public.dir_places where slug=p_slug and status='published')
 select coalesce(jsonb_agg(jsonb_build_object('slug',c.slug,'name',c.name,'area',coalesce(c.locality,c.admin_area_3,c.admin_area_2,c.admin_area_1),
   'distanceKm',c.km) order by c.km nulls last,c.name),'[]')
 from(select p.slug,p.name,p.locality,p.admin_area_3,p.admin_area_2,p.admin_area_1,
   case when o.lat is not null and p.lat is not null then round((6371*2*asin(sqrt(power(sin(radians(p.lat-o.lat)/2),2)
    +cos(radians(o.lat))*cos(radians(p.lat))*power(sin(radians(p.lng-o.lng)/2),2))))::numeric,1) end km
  from o join public.dir_places p on p.vertical_id=o.vertical_id and p.id<>o.id and p.country_code=o.country_code
  where public.dir_place_messaging_ok(p.id)
   and (p_actor is null or not exists(select 1 from public.dir_place_managers m where m.place_id=p.id and m.user_id=p_actor and m.status='active'))
   and (o.admin_area_1 is null or p.admin_area_1=o.admin_area_1)
  order by km nulls last,p.name limit 5) c $$;

-- p_input {actionId, slug, kind:'message'|'quote', subject?, body, alsoSlugs?:[slug]}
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

-- The side of the actor in a thread: 'customer', 'business' (active manager of the place) or an error.
create or replace function public.dir_place_thread_side(p_actor uuid,p_thread uuid) returns text
language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare th public.dir_place_threads;
begin
 select * into th from public.dir_place_threads where id=p_thread;
 if not found then raise exception 'Conversation not found' using errcode='P0002';end if;
 if exists(select 1 from public.dir_place_managers m where m.place_id=th.place_id and m.user_id=p_actor and m.status='active') then return 'business';end if;
 if th.customer_id=p_actor then return 'customer';end if;
 raise exception 'Not part of this conversation' using errcode='42501',hint='dir_message_not_party';
end $$;

-- p_input {actionId, threadId, body}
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

-- p_input {actionId, reviewId, body}: the business writes privately to the author (with an account) of a review of its place.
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

-- Conversations of the actor: p_side 'customer' (all theirs) or 'business' (of p_place, which they manage).
create or replace function public.dir_place_threads_list(p_actor uuid,p_side text,p_place uuid) returns jsonb
language plpgsql stable security invoker set search_path=public,pg_temp as $$
begin
 if p_actor is null or p_side not in('customer','business') then raise exception 'Invalid list' using errcode='22023';end if;
 if p_side='business' then perform public.dir_tool_authorize(p_actor,null,p_place,'read');end if;
 return coalesce((select jsonb_agg(jsonb_build_object('threadId',th.id,'kind',th.kind,'subject',th.subject,'placeSlug',p.slug,'placeName',p.name,
   'customerName',case when p_side='business' then coalesce(nullif(btrim(split_part(pr.full_name,' ',1)),''),'Cliente') end,
   'lastMessageAt',th.last_message_at,'requestGroup',case when p_side='customer' then th.request_group end,
   'unread',case p_side when 'business' then th.business_read_at is null or th.business_read_at<th.last_message_at else th.customer_read_at is null or th.customer_read_at<th.last_message_at end,
   'last',(select jsonb_build_object('sender',m.sender,'body',m.body) from public.dir_place_thread_messages m where m.thread_id=th.id order by m.created_at desc limit 1))
   order by th.last_message_at desc)
  from public.dir_place_threads th join public.dir_places p on p.id=th.place_id left join public.profiles pr on pr.id=th.customer_id
  where (p_side='customer' and th.customer_id=p_actor) or (p_side='business' and th.place_id=p_place)),'[]');
end $$;

-- One conversation with its messages; marks it read for the actor's side.
create or replace function public.dir_place_thread_read(p_actor uuid,p_thread uuid) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare side text;th public.dir_place_threads;p public.dir_places;r public.dir_reviews;
begin
 side:=public.dir_place_thread_side(p_actor,p_thread);
 if side='business' then update public.dir_place_threads set business_read_at=clock_timestamp() where id=p_thread;
 else update public.dir_place_threads set customer_read_at=clock_timestamp() where id=p_thread;end if;
 select * into th from public.dir_place_threads where id=p_thread;select * into p from public.dir_places where id=th.place_id;
 if th.review_id is not null then select * into r from public.dir_reviews where id=th.review_id;end if;
 return jsonb_build_object('threadId',th.id,'kind',th.kind,'subject',th.subject,'side',side,'placeSlug',p.slug,'placeName',p.name,
  'customerName',case when side='business' then (select coalesce(nullif(btrim(split_part(full_name,' ',1)),''),'Cliente') from public.profiles where id=th.customer_id) end,
  'review',case when r.id is not null then jsonb_build_object('rating',r.rating,'comment',r.comment) end,
  'messages',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'sender',m.sender,'body',m.body,'at',m.created_at) order by m.created_at)
   from public.dir_place_thread_messages m where m.thread_id=th.id),'[]'));
end $$;

-- «Sobre el negocio»
create or replace function public.dir_place_about_public(p_slug text) returns text
language sql stable security invoker set search_path=public,pg_temp as $$
 select a.about from public.dir_place_about a join public.dir_places p on p.id=a.place_id where p.slug=p_slug and p.status in('published','closed_permanently') $$;
create or replace function public.dir_owner_place_about_read(p_actor uuid,p_member uuid,p_place uuid) returns jsonb
language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare p public.dir_places;
begin
 p:=public.dir_tool_authorize(p_actor,p_member,p_place,'read');
 return coalesce((select jsonb_build_object('about',a.about,'revision',a.revision) from public.dir_place_about a where a.place_id=p.id),jsonb_build_object('about',null,'revision',0));
end $$;
-- p_input {actionId, placeId, revision (0 = none yet), about ('' removes it)}
create or replace function public.dir_owner_place_about_write(p_actor uuid,p_member uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare p public.dir_places;pid uuid;rev integer;txt text;cur public.dir_place_about;
begin
 if p_actor is null or jsonb_typeof(p_input)<>'object' or jsonb_typeof(p_input->'revision')<>'number' or jsonb_typeof(p_input->'about')<>'string'
  or exists(select 1 from jsonb_object_keys(p_input) x where x not in('actionId','placeId','revision','about'))
  or public.dir_try_uuid(p_input->>'actionId') is null then raise exception 'Invalid about' using errcode='22023';end if;
 pid:=public.dir_try_uuid(p_input->>'placeId');rev:=(p_input->>'revision')::integer;txt:=btrim(p_input->>'about');
 if pid is null or (txt<>'' and not public.dir_place_text_ok(txt,1500)) then raise exception 'Invalid about' using errcode='22023';end if;
 p:=public.dir_tool_authorize(p_actor,p_member,pid,'listing.publish');
 select * into cur from public.dir_place_about where place_id=pid for update;
 if coalesce(cur.revision,0)<>rev then
  -- The same text again is a replay of a write that already landed.
  if cur.place_id is not null and cur.about=txt and cur.revision=rev+1 then return jsonb_build_object('revision',cur.revision,'replayed',true);end if;
  raise exception 'Stale about' using errcode='40001';end if;
 if txt='' then delete from public.dir_place_about where place_id=pid;return jsonb_build_object('revision',0,'replayed',false);end if;
 insert into public.dir_place_about(place_id,about,revision,updated_by) values(pid,txt,1,p_actor)
  on conflict(place_id) do update set about=excluded.about,revision=public.dir_place_about.revision+1,updated_by=excluded.updated_by,updated_at=clock_timestamp();
 return jsonb_build_object('revision',rev+1,'replayed',false);
end $$;

do $$declare f text;begin
 for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in('dir_place_messaging_ok','dir_place_text_ok','dir_place_thread_notify','dir_place_quote_candidates','dir_place_message_send',
   'dir_place_thread_side','dir_place_message_reply','dir_place_message_to_reviewer','dir_place_threads_list','dir_place_thread_read',
   'dir_place_about_public','dir_owner_place_about_read','dir_owner_place_about_write') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;end $$;
notify pgrst,'reload schema';
commit;
