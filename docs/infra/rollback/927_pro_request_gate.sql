-- Undo 927 (docs/infra/pro-permiso-una-pregunta.md, section 9). At any time and in any order with the code: without the function each request asks as before. Before the one of 851.
-- Whoever had `gate` stays in `all`, which is what it included.
begin;
set local lock_timeout='5s';
drop function if exists public.pro_request_gate(uuid,uuid,text,text,boolean,boolean,boolean);
drop function if exists public.pro_first_step_is_enough(uuid);
update public.pro_permission_state set v='all' where v='gate';
alter table public.pro_permission_state drop constraint if exists pro_permission_state_v_check;
alter table public.pro_permission_state add constraint pro_permission_state_v_check check(v in('off','all'));
create or replace function public.pro_request_permission(p_account uuid,p_module text default null) returns jsonb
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
