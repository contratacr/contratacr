-- 955 (2026-12-30): what D1 saved first of a business that is created or corrected, or claimed (docs/infra/negocio-primero-d1.md). Needs 272, 277, 283, 680, 770 and 842. Independent of the rest.
-- dir_first_apply makes one of those four calls through the same function as always, which asks who and what again and keeps its receipt: received twice, it is done once.
--  * What the function does not allow comes back as an answer ({ok:false, code, hint}). Any other error (a lock, the database) is raised: it is tried again.
--  * `p_until`: a request that arrives after that does nothing, so that one that was left behind does not save what is no longer waiting.
--  * An account that is gone or closed saves nothing, whatever the site knew.
-- No table changes, and nobody calls it until its variable is on. Service role only. Undo: docs/infra/rollback/955_first_apply.sql.
begin;
set local lock_timeout='5s';

create function public.dir_first_apply(p_call text,p_actor uuid,p_input jsonb,p_until timestamptz) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare r jsonb;said text;hint text;code text;
begin
 if p_until is null or clock_timestamp()>p_until then raise exception 'Too late' using errcode='57014';end if;
 begin
  if p_actor is null or jsonb_typeof(p_input) is distinct from 'object' then raise exception 'Invalid call' using errcode='22023';end if;
  -- It waits for a deletion that is going on, and a deletion waits for this.
  perform 1 from public.profiles where id=p_actor and not coalesce(is_disabled,false) for share;
  if not found then raise exception 'Account unavailable' using errcode='42501',hint='dir_account_disabled';end if;
  if p_call='dir_place_owner_create' then
   r:=public.dir_place_owner_create(p_actor,p_input);
  elsif p_call='dir_owner_place_update' and p_input->>'action'='contact' then
   r:=public.dir_owner_place_update(p_actor,null,p_input);
  elsif p_call='dir_place_mutate' and p_input->>'action'='create' and p_input#>>'{source,id}'='owner' then
   -- The limit of the route, which asked it before. The receipt of this same one does not count.
   if not exists(select 1 from public.dir_place_actions a where a.actor_id=p_actor and a.action_id=public.dir_try_uuid(p_input->>'actionId'))
    and (select count(*) from public.dir_place_actions a join public.dir_places p on p.id=public.dir_try_uuid(a.input->>'placeId') and p.status='draft'
     where a.actor_id=p_actor and a.input->>'action'='create' and a.input#>>'{source,id}'='owner')>=5 then
    raise exception 'Too many open requests' using errcode='54000',hint='dir_signup_open_cap';end if;
   r:=public.dir_place_mutate(p_actor,p_input);
  elsif p_call='dir_claim_open_reviewed' then
   r:=public.dir_claim_open_reviewed(p_actor,p_input);
  else raise exception 'Unknown call' using errcode='22023';end if;
 exception when others then
  get stacked diagnostics said=message_text,hint=pg_exception_hint,code=returned_sqlstate;
  if not(code in('P0002','22023','22P02','23505','23514','54000','PT409') or (code='42501' and coalesce(hint like 'dir\_%',false))) then raise;end if;
  return jsonb_build_object('ok',false,'code',code,'hint',nullif(hint,''),'message',said);
 end;
 return jsonb_build_object('ok',true,'result',r);
end $$;
revoke all on function public.dir_first_apply(text,uuid,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.dir_first_apply(text,uuid,jsonb,timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
