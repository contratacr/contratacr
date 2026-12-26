-- 902 (2026-12-26): the switch of each group of notices (docs/infra/avisos-del-sitio.md, section 4), with the service key. Needs 857.
--  notice_site_set: who gives the notices of a group from now on: true the site, false the database. It says how it was left. A group that does not exist, or
--  no value, is an error, so nobody believes it changed. The table still cannot be written from outside: only `live`, and only here.
-- Nothing changes when it is applied. Undo: docs/infra/rollback/902_notice_site_switch.sql.
begin;
set local lock_timeout='5s';

create function public.notice_site_set(p_group text,p_live boolean) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare res jsonb;
begin
 if p_live is null then raise exception 'Invalid switch' using errcode='22023';end if;
 update public.notice_sites set live=p_live where grp=p_group returning jsonb_build_object('group',grp,'live',live) into res;
 if res is null then raise exception 'Unknown group' using errcode='22023';end if;
 return res;
end $$;
revoke all on function public.notice_site_set(text,boolean) from public,anon,authenticated;
grant execute on function public.notice_site_set(text,boolean) to service_role;

notify pgrst,'reload schema';
commit;
