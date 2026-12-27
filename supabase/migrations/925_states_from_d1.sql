-- 925 (2026-12-27): the state of a quote and of a support case, for D1 to be the first to save it (docs/infra/estados-primero-d1.md). Needs 197, 294, 814, 844 and 904.
--  1. quote_states and case_states: one row for each quote that was not deleted, and for each case of an account that is not an identity review, in an area of the private copy of their own
--     (`estados`). Only whose it is, how it is and when it changed. NEVER a name, a phone, an e-mail, an identity number, the code of a public link, a title, a line, a note, a message or a file.
--     They are views: nothing is moved.
--  2. apply_quote_states and apply_case_states, for area_apply: each change that D1 saved, in order. They ask again who may and whether it is still as D1 had it then. Received twice, it is
--     done once. What is not allowed stays as it was. Reopening a case goes through support_reply_once (844), with the key of the send.
-- AFTER the code that knows it is published, and BEFORE 0070 of D1, which is what begins to copy it. No table changes. Service role only. Undo: docs/infra/rollback/925_states_from_d1.sql.
begin;
set local lock_timeout='5s';

-- `pro`: answered by a version or tied to an appointment. Those are only changed in Supabase.
create view public.quote_states with(security_invoker=true) as
 select q.id,q.professional_id,p.profile_id maker_id,q.client_id,q.project_id,q.status,q.valid_until,q.accepted_at,q.declined_at,q.updated_at,
  exists(select 1 from public.pro_request_quotes r where r.quote_id=q.id) or exists(select 1 from public.pro_quote_choices c where c.quote_id=q.id) pro
 from public.quotes q join public.professionals p on p.id=q.professional_id where q.deleted_at is null;
create view public.case_states with(security_invoker=true) as
 select t.id,t.user_id,t.status,coalesce(t.user_confirmed,false) user_confirmed,t.last_reply_at,t.last_reply_role
 from public.support_tickets t where t.user_id is not null and coalesce(t.topic not in('verification_documents','verification_appeal'),true);
revoke all on public.quote_states,public.case_states from public,anon,authenticated,service_role;
grant select on public.quote_states,public.case_states to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('quote_states','estados','{id}'),('case_states','estados','{id}');
insert into public.area_sync_state(area) values('estados');

-- Only a change of a column that the copy carries is noted.
do $$ declare t record;changed text;begin
 for t in select * from(values
   ('quotes','quote_states','{professional_id,client_id,project_id,status,valid_until,accepted_at,declined_at,updated_at,deleted_at}'::text[]),
   ('support_tickets','case_states','{user_id,topic,status,user_confirmed,last_reply_at,last_reply_role}')) x(src,tbl,watched) loop
  select string_agg(format('old.%1$I is distinct from new.%1$I',c),' or ') into changed from unnest(t.watched) c;
  execute format('create trigger area_sync_state_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note_view(%L,''id'')',t.src,t.tbl);
  execute format('create trigger area_sync_state_update after update on public.%I for each row when (%s) execute function public.area_sync_note_view(%L,''id'')',t.src,changed,t.tbl);
  execute format('create trigger area_sync_state_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note_view(%L,''id'')',t.src,t.tbl);
 end loop;
end $$;
create trigger area_sync_state_insert after insert on public.pro_request_quotes for each row execute function public.area_sync_note_view('quote_states','quote_id');
create trigger area_sync_state_delete after delete on public.pro_request_quotes for each row execute function public.area_sync_note_view('quote_states','quote_id');
create trigger area_sync_state_insert after insert on public.pro_quote_choices for each row execute function public.area_sync_note_view('quote_states','quote_id');
create trigger area_sync_state_delete after delete on public.pro_quote_choices for each row execute function public.area_sync_note_view('quote_states','quote_id');
-- A profile that passes to another account takes its quotes with it.
create function public.area_sync_note_maker() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if public.area_sync_active('estados') then
  insert into public.area_sync_log(area,tbl,k) select 'estados','quote_states',jsonb_build_array(q.id)::text from public.quotes q where q.professional_id=new.id;
 end if;
 return null;
end $$;
revoke all on function public.area_sync_note_maker() from public,anon,authenticated;
create trigger area_sync_state_maker after update on public.professionals for each row when(old.profile_id is distinct from new.profile_id) execute function public.area_sync_note_maker();

-- `carried`: [{turn,actor,at,change:{action,seen}}]. `seen`: when the quote had last changed, for D1, when they did it.
create function public.apply_quote_states(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare quote uuid:=(p_key->>0)::uuid;x record;q public.quotes;mine boolean;
begin
 for x in select (s->>'actor')::uuid actor,(s->>'at')::timestamptz moment,s->'change'->>'action' act,(s->'change'->>'seen')::timestamptz seen
   from jsonb_array_elements(case when jsonb_typeof(p_row->'carried')='array' then p_row->'carried' else '[]' end) s order by (s->>'turn')::integer loop
  select * into q from public.quotes where id=quote for update;
  -- Already here: only what this change leaves has its hour.
  if found and q.updated_at=x.moment then continue;end if;
  if not found or q.deleted_at is not null or q.status<>'sent' or q.updated_at is distinct from x.seen or x.moment is null
   or not exists(select 1 from public.profiles where id=x.actor and not coalesce(is_disabled,false))
   or exists(select 1 from public.pro_request_quotes r where r.quote_id=quote) or exists(select 1 from public.pro_quote_choices c where c.quote_id=quote) then exit;end if;
  mine:=exists(select 1 from public.professionals p where p.id=q.professional_id and p.profile_id=x.actor);
  if x.act='withdraw' and mine then update public.quotes set status='withdrawn',updated_at=x.moment where id=quote;
  elsif x.act='detach' and mine and q.project_id is not null then update public.quotes set project_id=null,proposal_id=null,client_id=null,updated_at=x.moment where id=quote;
  elsif x.act='delete' and mine and q.project_id is null then update public.quotes set deleted_at=x.moment,updated_at=x.moment where id=quote;
  elsif x.act in('accept','decline') and q.client_id=x.actor and q.project_id is not null and(q.valid_until is null or q.valid_until>=(x.moment at time zone 'America/Costa_Rica')::date) then
   update public.quotes set status=case x.act when 'accept' then 'accepted' else 'declined' end,accepted_at=case x.act when 'accept' then x.moment else accepted_at end,
    declined_at=case x.act when 'decline' then x.moment else declined_at end,updated_at=x.moment where id=quote;
  else exit;end if;-- it stays as it was, and what came after it was about that change
 end loop;
 return jsonb_build_array(quote)::text;
end $$;

-- The same for a case. `seen`: its last answer, for D1, when they said that it is solved. Reopening asks for nothing to be the same: it is one more message.
create function public.apply_case_states(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare ticket uuid:=(p_key->>0)::uuid;x record;t public.support_tickets;made jsonb;
begin
 for x in select (s->>'actor')::uuid actor,(s->>'at')::timestamptz moment,s->'change'->>'action' act,(s->'change'->>'seen')::timestamptz seen,(s->'change'->>'key')::uuid send,s->'change'->>'content' content
   from jsonb_array_elements(case when jsonb_typeof(p_row->'carried')='array' then p_row->'carried' else '[]' end) s order by (s->>'turn')::integer loop
  select * into t from public.support_tickets where id=ticket for update;
  if not found or x.actor is null or t.user_id is distinct from x.actor or coalesce(t.topic in('verification_documents','verification_appeal'),false) then exit;end if;
  if x.act='confirm' then
   if t.last_reply_at is distinct from x.seen or t.status<>'resolved' then exit;end if;
   update public.support_tickets set user_confirmed=true where id=ticket and user_confirmed is distinct from true;
  elsif x.act='reopen' and x.moment is not null then
   begin
    made:=public.support_reply_once('account',x.actor,null,ticket,x.send,x.content,coalesce((select p.full_name from public.profiles p where p.id=x.actor),t.name),
     'El usuario solicitó reabrir el ticket: el problema continúa.','[]'::jsonb,true,null);
   exception when others then
    -- The key was of another message. Any other error is not an answer: it is tried again.
    if sqlstate not in('22023','P0002') then raise;end if;
    exit;
   end;
   -- The hour that the person was given, and never before what was already answered.
   if not(made->>'replayed')::boolean then update public.support_tickets set last_reply_at=greatest(x.moment,t.last_reply_at) where id=ticket;end if;
  else exit;end if;
 end loop;
 return jsonb_build_array(ticket)::text;
end $$;
do $$ declare f text;begin
 foreach f in array array['apply_quote_states(jsonb,jsonb)','apply_case_states(jsonb,jsonb)'] loop
  execute 'revoke all on function public.'||f||' from public,anon,authenticated';execute 'grant execute on function public.'||f||' to service_role';
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
