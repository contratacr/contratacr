-- 851 (2026-12-26): what a request to /api/pro asks about the account, in one question (docs/infra/pro-permiso-una-pregunta.md). Needs 001, 068,
-- 292 and 310.
-- pro_request_permission answers, for ONE account, exactly what the routes read today in three or four questions: its role, whether it is closed,
-- whether it offers services, whether its business is suspended, its Pro membership and, when asked, whether its edition has a module (the same
-- pro_has_module as today). It decides nothing and writes nothing: the server decides with the same rules as before, over this answer.
--  * The account is the one of the verified session, given by the server. Nothing here comes from the browser.
--  * pro_permission_state says whether it answers: `off` (as created) or `all`. Off, it says only that, and the server asks as always.
--    update public.pro_permission_state set v='all' where k='scope';   -- on
--    update public.pro_permission_state set v='off' where k='scope';   -- back, from the next request, without a deploy
--  * Nothing is kept between requests: a role, a membership or a suspension that changes counts in the next one.
-- No existing table, row, trigger or function changes. Nobody calls it while PRO_PERMISSION_ONE_QUESTION is off. Service role only.
-- The role of a person in the business of another (pro_team_route_authorize, in the middleware) is asked as always.
-- Undo: docs/infra/rollback/851_pro_permission_one_question.sql (at any time: without it the routes ask as before).
begin;
set local lock_timeout='5s';

-- Only new objects, but people may be working meanwhile: nobody waits for this more than a moment. If something is busy it lets go and tries again.
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   create table public.pro_permission_state(k text primary key check(k='scope'),v text not null check(v in('off','all')),updated_at timestamptz not null default now());
   insert into public.pro_permission_state(k,v) values('scope','off');
   alter table public.pro_permission_state enable row level security;
   revoke all on public.pro_permission_state from public,anon,authenticated,service_role;
   grant select,update on public.pro_permission_state to service_role;
   exit;
  exception when lock_not_available then
   if i=40 then raise;end if;
  end;
  perform pg_sleep(0.1+random()*0.2);
 end loop;
 perform set_config('lock_timeout','5s',true);
end $$;

create function public.pro_request_permission(p_account uuid,p_module text default null) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare prof jsonb;
begin
 if p_account is null then raise exception 'Invalid account' using errcode='22023';end if;
 if not exists(select 1 from public.pro_permission_state s where s.k='scope' and s.v='all') then return jsonb_build_object('on',false);end if;
 -- profiles: what proApiAccess, proActor and the administration check read (role, is_disabled, is_provider).
 select jsonb_build_object('role',p.role,'is_disabled',p.is_disabled,'is_provider',p.is_provider) into prof from public.profiles p where p.id=p_account;
 return jsonb_build_object('on',true,'account',p_account,'profile',prof,
  -- professionals.is_banned, as proBannedFlag: without a business it is not suspended.
  'banned',exists(select 1 from public.professionals f where f.profile_id=p_account and f.is_banned),
  -- pro_memberships, as it is: whether it is active and not expired is decided by the server (hasProAccess).
  'grant',(select jsonb_build_object('status',m.status,'expires_at',m.expires_at) from public.pro_memberships m where m.user_id=p_account),
  'module',case when p_module is null then null else public.pro_has_module(p_account,p_module) end);
end $$;
revoke all on function public.pro_request_permission(uuid,text) from public,anon,authenticated;
grant execute on function public.pro_request_permission(uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
