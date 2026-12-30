-- Undo 961: with SUPPORT_D1_WRITE=0 and no row of `support` in sealed_writes. support_open_once goes back to that of 844; the cases and their messages stay.
begin;
set local lock_timeout='5s';
drop function if exists public.support_first_apply(text,uuid,jsonb,timestamptz);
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
  insert into public.support_tickets(user_id,name,email,subject,message,topic,last_reply_at,last_reply_role,created_source_host,created_app_environment,created_supabase_project_ref)
   values(p_user,p_case->>'name',p_case->>'email',p_case->>'subject',p_case->>'message',p_case->>'topic',clock_timestamp(),'user',p_case->>'created_source_host',p_case->>'created_app_environment',p_case->>'created_supabase_project_ref') returning * into t;
  insert into public.support_ticket_messages(ticket_id,sender_role,sender_id,sender_name,body) values(t.id,'user',p_user,p_case->>'name',p_case->>'message') returning id into mid;
  insert into public.support_ticket_messages(ticket_id,sender_role,sender_name,body,created_at) values(t.id,'admin','Soporte ContrataCR',p_reply,now()+interval '1 millisecond');
  insert into public.support_sends(side,sender,place,send_key,account_id,ticket_id,message_id,content) values(v_side,who,'new',p_send_key,p_user,t.id,mid,p_content);
  perform public.support_sends_clean();
 end if;
 return jsonb_build_object('replayed',again,'case',jsonb_build_object('id',t.id,'created_at',t.created_at,'case_number',t.case_number));
end $$;
notify pgrst,'reload schema';
commit;
