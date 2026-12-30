-- 961 (2026-12-30): what D1 saved first of a support case that is opened, and of what its account writes in it (docs/infra/soporte-primero-d1.md). Needs 844. Independent of 955, 960 and the rest.
--  1. support_open_once takes the id of the case when it comes in p_case. Nobody sends it until its variable is on: without it, everything is as before.
--  2. support_first_apply makes one of those two calls through the same functions as always, which ask whose the case is and keep the key of the send: received twice, it is done once.
--  * What the function does not allow comes back as an answer ({ok:false, code, hint}). Any other error (a lock, the database) is raised: it is tried again.
--  * `p_until`: a request that arrives after that does nothing.
--  * An account that is gone saves nothing. A closed or suspended one may write to support, as always. The name and the address of an account are those of its profile now.
-- Service role only. Undo: docs/infra/rollback/961_support_from_d1.sql.
begin;
set local lock_timeout='5s';

create or replace function public.support_open_once(p_user uuid,p_guest text,p_send_key uuid,p_content text,p_case jsonb,p_reply text) returns jsonb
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
  insert into public.support_tickets(id,user_id,name,email,subject,message,topic,last_reply_at,last_reply_role,created_source_host,created_app_environment,created_supabase_project_ref)
   values(coalesce((p_case->>'id')::uuid,gen_random_uuid()),p_user,p_case->>'name',p_case->>'email',p_case->>'subject',p_case->>'message',p_case->>'topic',clock_timestamp(),'user',p_case->>'created_source_host',p_case->>'created_app_environment',p_case->>'created_supabase_project_ref') returning * into t;
  insert into public.support_ticket_messages(ticket_id,sender_role,sender_id,sender_name,body) values(t.id,'user',p_user,p_case->>'name',p_case->>'message') returning id into mid;
  insert into public.support_ticket_messages(ticket_id,sender_role,sender_name,body,created_at) values(t.id,'admin','Soporte ContrataCR',p_reply,now()+interval '1 millisecond');
  insert into public.support_sends(side,sender,place,send_key,account_id,ticket_id,message_id,content) values(v_side,who,'new',p_send_key,p_user,t.id,mid,p_content);
  perform public.support_sends_clean();
 end if;
 return jsonb_build_object('replayed',again,'case',jsonb_build_object('id',t.id,'created_at',t.created_at,'case_number',t.case_number));
end $$;

create function public.support_first_apply(p_call text,p_actor uuid,p_input jsonb,p_until timestamptz) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare r jsonb;said text;hint text;code text;own record;the_case jsonb;ticket uuid;
begin
 if p_until is null or clock_timestamp()>p_until then raise exception 'Too late' using errcode='57014';end if;
 begin
  if jsonb_typeof(p_input) is distinct from 'object' or(p_actor is null and(p_call is distinct from 'support_open_once' or coalesce(p_input->>'guest','')='')) then raise exception 'Invalid call' using errcode='22023';end if;
  if p_actor is not null then
   -- It waits for a deletion that is going on, and a deletion waits for this.
   select nullif(p.full_name,'') full_name,nullif(p.email,'') email into own from public.profiles p where p.id=p_actor for share;
   if not found then raise exception 'Account unavailable' using errcode='42501',hint='support_account_gone';end if;
  end if;
  if p_call='support_open_once' then
   the_case:=(p_input->'case')||jsonb_build_object('id',p_input->>'key');
   if p_actor is not null then the_case:=the_case||jsonb_strip_nulls(jsonb_build_object('name',own.full_name,'email',own.email));end if;
   r:=public.support_open_once(p_actor,case when p_actor is null then p_input->>'guest' end,(p_input->>'key')::uuid,p_input->>'content',the_case,p_input->>'reply');
  elsif p_call='support_reply_once' then
   ticket:=(p_input->>'ticketId')::uuid;
   r:=public.support_reply_once('account',p_actor,null,ticket,(p_input->>'key')::uuid,p_input->>'content',
    coalesce(own.full_name,nullif(p_input->>'name',''),(select t.name from public.support_tickets t where t.id=ticket and t.user_id=p_actor)),p_input->>'body',coalesce(p_input->'attachments','[]'::jsonb),false,null);
   update public.support_tickets t set email=own.email where t.id=ticket and t.user_id=p_actor and own.email is not null and t.email is distinct from own.email;
  else raise exception 'Unknown call' using errcode='22023';end if;
 exception when others then
  get stacked diagnostics said=message_text,hint=pg_exception_hint,code=returned_sqlstate;
  if not(code in('P0002','22023','22P02','23502','23505','23514') or (code='42501' and hint='support_account_gone')) then raise;end if;
  return jsonb_build_object('ok',false,'code',code,'hint',nullif(hint,''),'message',said);
 end;
 return jsonb_build_object('ok',true,'result',r);
end $$;
revoke all on function public.support_first_apply(text,uuid,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.support_first_apply(text,uuid,jsonb,timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
