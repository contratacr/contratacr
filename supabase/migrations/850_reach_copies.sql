-- 850 (2026-12-25): one more area of the private copy, `alcance` (docs/infra/alcance-d1.md): which professionals have the app, for the button that
-- writes to them. Needs 808, 813 and 848 (it is area number 32).
--  app_reach: of each professional with an active installation, its number and the last day (UTC) that the app was opened. Never a token, a device,
--  an hour, the account or how many installations there are.
-- No table changes, and nobody reads the view while REACH_D1_SYNC is off. Service role only. Undo: docs/infra/rollback/850_reach_copies.sql.
begin;
set local lock_timeout='5s';
do $$ begin
 if (select prosrc from pg_proc where oid='public.area_sync_pending(text[])'::regprocedure) !~ '>60' then raise exception 'Apply 848 first';end if;
end $$;

create view public.app_reach with(security_invoker=true) as
 select r.id,(select max((t.last_seen_at at time zone 'UTC')::date) from public.user_push_tokens t where t.user_id=r.profile_id and t.is_active) seen_on
 from public.professionals r where exists(select 1 from public.user_push_tokens t where t.user_id=r.profile_id and t.is_active);
revoke all on public.app_reach from public,anon,authenticated,service_role;
grant select on public.app_reach to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('app_reach','alcance','{id}');
insert into public.area_sync_state(area) values('alcance');

-- Opening the app, turning notices off or registering never fails because of a note: at worst the button is an earlier one until the daily comparison.
-- A professional that is deleted does not leave without its note: the copy would keep it.
create function public.area_sync_note_reach() returns trigger language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
begin
 if public.area_sync_active('alcance') then
  if tg_table_name='professionals' then
   insert into public.area_sync_log(area,tbl,k) values('alcance','app_reach',jsonb_build_array(case when tg_op='DELETE' then old.id else new.id end)::text);
  else
   insert into public.area_sync_log(area,tbl,k) select 'alcance','app_reach',jsonb_build_array(r.id)::text from public.professionals r
    where r.profile_id in(case when tg_op<>'DELETE' then new.user_id end,case when tg_op<>'INSERT' then old.user_id end);
  end if;
 end if;
 return null;
exception when others then
 if tg_table_name='professionals' and tg_op='DELETE' then raise;end if;
 raise warning 'area_sync_note_reach: %',sqlerrm;
 return null;
end $$;
revoke all on function public.area_sync_note_reach() from public,anon,authenticated;

-- As in 846: nobody waits for this more than a moment. If a table is busy it lets go of both and tries again.
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   create trigger area_sync_reach_insert after insert on public.user_push_tokens for each row when(new.is_active) execute function public.area_sync_note_reach();
   create trigger area_sync_reach_update after update on public.user_push_tokens for each row when((old.user_id,old.is_active,(old.last_seen_at at time zone 'UTC')::date) is distinct from (new.user_id,new.is_active,(new.last_seen_at at time zone 'UTC')::date)) execute function public.area_sync_note_reach();
   create trigger area_sync_reach_delete after delete on public.user_push_tokens for each row when(old.is_active) execute function public.area_sync_note_reach();
   create trigger area_sync_reach_insert after insert on public.professionals for each row execute function public.area_sync_note_reach();
   create trigger area_sync_reach_update after update on public.professionals for each row when(old.profile_id is distinct from new.profile_id) execute function public.area_sync_note_reach();
   create trigger area_sync_reach_delete after delete on public.professionals for each row execute function public.area_sync_note_reach();
   exit;
  exception when lock_not_available then
   if i=40 then raise;end if;
  end;
  perform pg_sleep(0.1+random()*0.2);
 end loop;
 perform set_config('lock_timeout','5s',true);
end $$;
notify pgrst,'reload schema';
commit;
