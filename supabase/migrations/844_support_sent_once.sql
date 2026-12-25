-- 844 (2026-12-25): a support case opened or answered twice is saved once (docs/infra/envio-una-vez.md, section 7). Independent of 843; uses the idea of 840.
--  1. support_sends: the key the device gave to each send, and what it became. The key only counts for who sent it: the side (account, guest or team),
--     the sender and the place (a new case, or one case). The same key from anyone else is another send, and answers nothing of the first.
--  2. support_open_once and support_open_pro_once: the case with its first messages, or the case that key had already opened.
--  3. support_reply_once: the message and the state of the case together, or the message already saved. The permission is checked before the key.
--     For the team it also leaves the notice to the person, in the same transaction: one per answer, never lost.
-- Nobody calls them without a key: pages and apps from before keep writing as always. Kept two days. Service role only.
-- It may be applied before or after the application. Undo: docs/infra/rollback/844_support_sent_once.sql
begin;
set local lock_timeout='5s';

create table public.support_sends(
 side text not null check(side in('account','guest','team')),
 sender text not null check(length(sender) between 1 and 64),
 place text not null check(length(place) between 1 and 36),
 send_key uuid not null,
 account_id uuid references auth.users(id) on delete cascade,
 ticket_id uuid not null references public.support_tickets(id) on delete cascade,
 message_id uuid references public.support_ticket_messages(id) on delete cascade,
 content text not null check(length(content) between 1 and 64),
 created_at timestamptz not null default now(),
 primary key(side,sender,place,send_key),
 check((side='guest')=(account_id is null))
);
create index support_sends_created on public.support_sends(created_at);
create index support_sends_ticket on public.support_sends(ticket_id);
create index support_sends_message on public.support_sends(message_id);
create index support_sends_account on public.support_sends(account_id);
alter table public.support_sends enable row level security;
revoke all on public.support_sends from public,anon,authenticated;
grant select,insert,update,delete on public.support_sends to service_role;

-- The keys of more than two days: a retry never comes later than that.
create function public.support_sends_clean() returns void language sql security invoker set search_path='' as $$
 delete from public.support_sends d where d.ctid=any(array(select o.ctid from public.support_sends o where o.created_at<now()-interval '2 days' order by o.created_at limit 20 for update skip locked)) $$;

-- p_user: the account that opens it, or null with p_guest: a digest of the address and of all that is sent, so that a key alone finds nothing.
-- p_content: a digest of what is being sent. p_case: the columns of the case. p_reply: the acknowledgement that goes in the thread.
create function public.support_open_once(p_user uuid,p_guest text,p_send_key uuid,p_content text,p_case jsonb,p_reply text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare v_side text:=case when p_user is null then 'guest' else 'account' end;who text:=coalesce(p_user::text,p_guest);s public.support_sends;t public.support_tickets;mid uuid;again boolean:=false;
begin
 if p_send_key is null or p_content is null or who is null or jsonb_typeof(p_case) is distinct from 'object' or nullif(p_reply,'') is null then raise exception 'Invalid send' using errcode='22023';end if;
 -- Of two calls at once, the second waits here and reads what the first one saved.
 perform pg_advisory_xact_lock(hashtextextended('support_send:'||v_side||':'||who||':'||p_send_key,0));
 select * into s from public.support_sends x where x.side=v_side and x.sender=who and x.place='new' and x.send_key=p_send_key;
 if found then
  if s.content<>p_content then raise exception 'Send key already used' using errcode='22023',hint='send_key_reused';end if;
  select * into t from public.support_tickets where id=s.ticket_id;again:=true;
 else
  insert into public.support_tickets(user_id,name,email,subject,message,topic,last_reply_at,last_reply_role,created_source_host,created_app_environment,created_supabase_project_ref)
   values(p_user,p_case->>'name',p_case->>'email',p_case->>'subject',p_case->>'message',p_case->>'topic',clock_timestamp(),'user',p_case->>'created_source_host',p_case->>'created_app_environment',p_case->>'created_supabase_project_ref') returning * into t;
  insert into public.support_ticket_messages(ticket_id,sender_role,sender_id,sender_name,body) values(t.id,'user',p_user,p_case->>'name',p_case->>'message') returning id into mid;
  insert into public.support_ticket_messages(ticket_id,sender_role,sender_name,body,created_at) values(t.id,'admin','Soporte ContrataCR',p_reply,now()+interval '1 millisecond');
  insert into public.support_sends(side,sender,place,send_key,account_id,ticket_id,message_id,content) values(v_side,who,'new',p_send_key,p_user,t.id,mid,p_content);
  perform public.support_sends_clean();
 end if;
 return jsonb_build_object('replayed',again,'case',jsonb_build_object('id',t.id,'created_at',t.created_at,'case_number',t.case_number));
end $$;

-- The same for a case of the Pro space: what it checks and saves stays in pro_support_create.
create function public.support_open_pro_once(p_actor uuid,p_send_key uuid,p_content text,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare s public.support_sends;made jsonb;
begin
 if p_actor is null or p_send_key is null or p_content is null then raise exception 'Invalid send' using errcode='22023';end if;
 if not coalesce(public.pro_private_work_tools_enabled(p_actor),false) then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('support_send:account:'||p_actor||':'||p_send_key,0));
 select * into s from public.support_sends x where x.side='account' and x.sender=p_actor::text and x.place='pro' and x.send_key=p_send_key;
 if found then
  if s.content<>p_content then raise exception 'Send key already used' using errcode='22023',hint='send_key_reused';end if;
  return(select jsonb_build_object('id',t.id,'caseNumber',t.case_number,'dueAt',t.first_response_due_at) from public.support_tickets t where t.id=s.ticket_id);
 end if;
 made:=public.pro_support_create(p_actor,p_input);
 insert into public.support_sends(side,sender,place,send_key,account_id,ticket_id,content) values('account',p_actor::text,'pro',p_send_key,p_actor,(made->>'id')::uuid,p_content);
 perform public.support_sends_clean();
 return made;
end $$;

-- p_side 'account': the owner of the case. 'team': p_sender is who answers; the route has already checked that it is of the team. 'guest': the case still has
-- no account, is about access, and p_email is its address, as its private link says. p_reopen: the person asks to go on with it.
-- p_notice: {title,message,data} for the owner of the case, only from the team.
create function public.support_reply_once(p_side text,p_sender uuid,p_email text,p_ticket uuid,p_send_key uuid,p_content text,p_name text,p_body text,
 p_attachments jsonb default '[]'::jsonb,p_reopen boolean default false,p_notice jsonb default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare t public.support_tickets;s public.support_sends;m public.support_ticket_messages;who text:=case when p_side='guest' then 'guest' else p_sender::text end;again boolean:=false;at timestamptz;
begin
 if p_side is null or p_side not in('account','guest','team') or p_send_key is null or p_content is null or p_body is null or (p_side='guest')<>(p_sender is null)
  or (p_side<>'team' and p_notice is not null) or (p_side='team' and p_reopen) then raise exception 'Invalid send' using errcode='22023';end if;
 -- One at a time in each case: of two calls at once, the second reads after the first one was saved.
 select * into t from public.support_tickets where id=p_ticket for update;
 if not found or (p_side='account' and t.user_id is distinct from p_sender)
  or (p_side='guest' and (t.user_id is not null or t.topic is distinct from 'subject1' or t.email is distinct from p_email)) then raise exception 'Case not found' using errcode='P0002';end if;
 select * into s from public.support_sends x where x.side=p_side and x.sender=who and x.place=p_ticket::text and x.send_key=p_send_key;
 if found then
  if s.content<>p_content then raise exception 'Send key already used' using errcode='22023',hint='send_key_reused';end if;
  select * into m from public.support_ticket_messages where id=s.message_id;again:=true;
 else
  at:=clock_timestamp();
  insert into public.support_ticket_messages(ticket_id,sender_role,sender_id,sender_name,body,attachments,created_at)
   values(p_ticket,case when p_side='team' then 'admin' else 'user' end,p_sender,p_name,p_body,coalesce(p_attachments,'[]'),at) returning * into m;
  if p_side='team' then
   update public.support_tickets set status='in_progress',user_confirmed=false,last_reply_at=at,last_reply_role='admin',handled_by=p_sender,handled_by_name=p_name,handled_at=at where id=p_ticket returning * into t;
   if p_notice is not null and t.user_id is not null then
    insert into public.notifications(user_id,type,title,message,data) values(t.user_id,'support_reply',p_notice->>'title',p_notice->>'message',p_notice->'data');end if;
  else
   update public.support_tickets set status=case when p_reopen or status='resolved' then 'in_progress' else status end,user_confirmed=false,last_reply_at=at,last_reply_role='user' where id=p_ticket returning * into t;
  end if;
  insert into public.support_sends(side,sender,place,send_key,account_id,ticket_id,message_id,content) values(p_side,who,p_ticket::text,p_send_key,p_sender,p_ticket,m.id,p_content);
  perform public.support_sends_clean();
 end if;
 return jsonb_build_object('replayed',again,'message',to_jsonb(m),'status',t.status);
end $$;

do $$ declare f text;begin
 foreach f in array array['support_sends_clean()','support_open_once(uuid,text,uuid,text,jsonb,text)','support_open_pro_once(uuid,uuid,text,jsonb)',
  'support_reply_once(text,uuid,text,uuid,uuid,text,text,text,jsonb,boolean,jsonb)'] loop
  execute 'revoke all on function public.'||f||' from public,anon,authenticated';execute 'grant execute on function public.'||f||' to service_role';
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
