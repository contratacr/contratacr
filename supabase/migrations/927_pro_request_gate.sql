-- 927 (2026-12-27): everything that a request to /api/pro asks about who makes it, in one question (docs/infra/pro-permiso-una-pregunta.md, section 9). Needs 404 and 851.
-- pro_request_gate answers together what the middleware and the route read one by one: the account (pro_request_permission, 851), whether its second step is missing
-- (session_mfa_satisfied), its role in the business of another person (pro_team_route_authorize) and, if that is allowed, the account of that business. The rules are those functions,
-- not touched; the server decides with the same code as before, over this answer.
--  * It asks for the role in a business only when the request would have got that far today: whoever is refused before leaves no note in the activity of the team.
--  * The person is the one of the token whose signature the server has just checked. Nothing here is believed from the browser.
--  * `gate` is a third value of the switch of 851, and includes `all`:
--    update public.pro_permission_state set v='gate' where k='scope';   -- on
--    update public.pro_permission_state set v='all' where k='scope';    -- back, from the next request, without a deploy ('off' also turns 851 off)
--  * Nothing is kept between requests.
-- Service role only. Undo: docs/infra/rollback/927_pro_request_gate.sql (at any time).
begin;
set local lock_timeout='5s';
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   alter table public.pro_permission_state drop constraint if exists pro_permission_state_v_check;
   alter table public.pro_permission_state add constraint pro_permission_state_v_check check(v in('off','all','gate'));
   exit;
  exception when lock_not_available then
   if i=40 then raise;end if;
  end;
  perform pg_sleep(0.1+random()*0.2);
 end loop;
 perform set_config('lock_timeout','5s',true);
end $$;

-- As in 851, with the third value.
create or replace function public.pro_request_permission(p_account uuid,p_module text default null) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare prof jsonb;
begin
 if p_account is null then raise exception 'Invalid account' using errcode='22023';end if;
 if not exists(select 1 from public.pro_permission_state s where s.k='scope' and s.v in('all','gate')) then return jsonb_build_object('on',false);end if;
 select jsonb_build_object('role',p.role,'is_disabled',p.is_disabled,'is_provider',p.is_provider) into prof from public.profiles p where p.id=p_account;
 return jsonb_build_object('on',true,'account',p_account,'profile',prof,
  'banned',exists(select 1 from public.professionals f where f.profile_id=p_account and f.is_banned),
  'grant',(select jsonb_build_object('status',m.status,'expires_at',m.expires_at) from public.pro_memberships m where m.user_id=p_account),
  'module',case when p_module is null then null else public.pro_has_module(p_account,p_module) end);
end $$;

-- What session_mfa_satisfied says of a session that did not pass the second step, for a person that the server names: nobody asks this as themselves here.
create function public.pro_first_step_is_enough(p_person uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select not exists(select 1 from auth.mfa_factors f where f.user_id=p_person and f.factor_type='totp' and f.status='verified')
  and not exists(select 1 from public.profiles p where p.id=p_person and p.role='admin' and not coalesce(p.is_disabled,false));
$$;

-- p_second: the token says that this session passed the second step. p_admin_step: and that it is the one the team needs. p_admins: only the team of the site may enter (PRO_ACCESS=admins).
create function public.pro_request_gate(p_person uuid,p_owner uuid,p_method text,p_path text,p_second boolean,p_admin_step boolean,p_admins boolean) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare person jsonb;enough boolean;team jsonb;business jsonb;
begin
 if p_person is null or p_second is null or p_admin_step is null or p_admins is null then raise exception 'Invalid request' using errcode='22023';end if;
 if not exists(select 1 from public.pro_permission_state s where s.k='scope' and s.v='gate') then return jsonb_build_object('on',false);end if;
 person:=public.pro_request_permission(p_person);
 enough:=p_second or public.pro_first_step_is_enough(p_person);
 if p_owner is not null and p_owner<>p_person and enough
  and(not p_admins or(p_admin_step and coalesce(person->'profile'->>'role'='admin' and person->'profile'->>'is_disabled' is distinct from 'true',false))) then
  team:=public.pro_team_route_authorize(p_person,p_owner,p_method,p_path);
  if team->>'allowed'='true' then business:=public.pro_request_permission(p_owner);end if;
 end if;
 return jsonb_build_object('on',true,'person',person,'enough',enough,'team',team,'business',business);
end $$;
revoke all on function public.pro_request_permission(uuid,text),public.pro_first_step_is_enough(uuid),public.pro_request_gate(uuid,uuid,text,text,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function public.pro_request_permission(uuid,text),public.pro_first_step_is_enough(uuid),public.pro_request_gate(uuid,uuid,text,text,boolean,boolean,boolean) to service_role;
notify pgrst,'reload schema';
commit;
