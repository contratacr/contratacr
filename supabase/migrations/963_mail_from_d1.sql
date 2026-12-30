-- 963 (2026-12-30): an e-mail that Supabase could not register when it was asked for, and that waited encrypted (docs/infra/correo-do.md, section 8). Needs 245. Independent of 962 and of the rest.
-- mail_first_apply registers it with enqueue_email_delivery, as always: the same key is the same e-mail, once. Nothing is sent here.
--  * Its time counts from when it was asked for: half an hour for what is of security, two days for a notice. One that is late is not registered.
--  * Not a campaign nor a verification reminder: whoever sends those asks again by itself.
--  * `p_until`: a request that arrives after that does nothing. What the function does not allow comes back as an answer; any other error is raised, and it is tried again.
-- No table changes, and nobody calls it until its variable is on. Service role only. Undo: docs/infra/rollback/963_mail_from_d1.sql.
begin;
set local lock_timeout='5s';
create function public.mail_first_apply(p_call text,p_actor uuid,p_input jsonb,p_until timestamptz) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare asked timestamptz;ends timestamptz;what text:=p_input->>'purpose';mail uuid;
begin
 if p_until is null or clock_timestamp()>p_until then raise exception 'Too late' using errcode='57014';end if;
 if p_call is distinct from 'enqueue_email_delivery' or p_actor is not null or what is null or what not in('security','support','activity') or nullif(p_input->>'key','') is null or nullif(p_input->>'recipient','') is null
  or length(p_input->>'key')>300 or length(p_input->>'subject')>300 or jsonb_typeof(p_input->'payload') is distinct from 'object' or p_input->>'at' is null then return jsonb_build_object('ok',false,'code','22023','message','Invalid call');end if;
 asked:=least((p_input->>'at')::timestamptz,now());ends:=asked+case what when 'security' then interval '30 minutes' when 'activity' then interval '2 days' else interval '45 days' end;
 if ends<=now() then return jsonb_build_object('ok',false,'code','22023','hint','mail_expired','message','Expired');end if;
 mail:=public.enqueue_email_delivery(p_input->>'key',p_input->>'recipient',p_input->>'subject',what,p_input->>'level',p_input->'payload');
 update public.email_deliveries set expires_at=ends where id=mail and status in('queued','retry') and expires_at>ends;
 return jsonb_build_object('ok',true,'result',mail);
end $$;
revoke all on function public.mail_first_apply(text,uuid,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.mail_first_apply(text,uuid,jsonb,timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
