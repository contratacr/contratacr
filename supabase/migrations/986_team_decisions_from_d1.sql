-- Three decisions of the team, saved first in D1 (docs/infra/equipo-primero-d1.md): a claim, a review or its answer, and a report of a business.
--  * dir_first_apply_team runs the same function as always, which keeps its receipt and writes the immutable dir_moderation_log with its reason: received twice, it is done and logged once.
--  * Before, it looks again at who decides: an open account, administrator now, with a verified second step. The session with its second step was checked by the route before saving anything.
--  * What is not allowed comes back as an answer ({ok:false, code, hint}). Any other error (a lock, the database) is raised: it is tried again.
--  * `p_until`: a request that arrives after that does nothing.
-- After 842. No table changes. Service role only. Undo: docs/infra/rollback/986_team_decisions_from_d1.sql.
begin;
set local lock_timeout='5s';
-- The schema of the accounts is only for its owner: this says one thing, and only to the service.
create function public.dir_team_second_step(p_actor uuid) returns boolean
language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 select exists(select 1 from auth.mfa_factors f where f.user_id=p_actor and f.factor_type='totp' and f.status='verified')
$$;
revoke all on function public.dir_team_second_step(uuid) from public,anon,authenticated;
grant execute on function public.dir_team_second_step(uuid) to service_role;

create function public.dir_first_apply_team(p_call text,p_actor uuid,p_input jsonb,p_until timestamptz) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare r jsonb;said text;hint text;code text;
begin
 if p_until is null or clock_timestamp()>p_until then raise exception 'Too late' using errcode='57014';end if;
 begin
  if p_actor is null or jsonb_typeof(p_input) is distinct from 'object' or coalesce(p_call,'') not in('dir_admin_claim_decide','dir_admin_review_moderate','dir_admin_report_resolve') then raise exception 'Invalid call' using errcode='22023';end if;
  -- It waits for a change of role that is going on, and that change waits for this.
  perform 1 from public.profiles where id=p_actor and role='admin' and not coalesce(is_disabled,false) for share;
  if not found or not public.dir_team_second_step(p_actor) then raise exception 'Not an administrator' using errcode='42501',hint='dir_team_access';end if;
  r:=case p_call when 'dir_admin_claim_decide' then public.dir_admin_claim_decide(p_actor,p_input) when 'dir_admin_review_moderate' then public.dir_admin_review_moderate(p_actor,p_input) else public.dir_admin_report_resolve(p_actor,p_input) end;
 exception when others then
  get stacked diagnostics said=message_text,hint=pg_exception_hint,code=returned_sqlstate;
  if not(code in('P0002','22023','22P02','23505','23514','54000','PT409') or (code='42501' and coalesce(hint like 'dir\_%',false))) then raise;end if;
  return jsonb_build_object('ok',false,'code',code,'hint',nullif(hint,''),'message',said);
 end;
 return jsonb_build_object('ok',true,'result',r);
end $$;
revoke all on function public.dir_first_apply_team(text,uuid,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.dir_first_apply_team(text,uuid,jsonb,timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
