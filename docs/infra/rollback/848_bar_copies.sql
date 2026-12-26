-- Undo 848 (docs/infra/barra-d1.md), before those of 847 and 813. First BAR_D1_READ and BAR_D1_SYNC in 0 and deployed: with 31 areas on, the question of
-- 813 would be refused and every copy would stop. No account or profile is touched.
begin;
set local lock_timeout='5s';
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   drop function if exists public.area_sync_note_bar() cascade;
   exit;
  exception when lock_not_available then
   if i=40 then raise;end if;
  end;
  perform pg_sleep(0.1+random()*0.2);
 end loop;
 perform set_config('lock_timeout','5s',true);
end $$;
delete from public.area_sync_log where area='barra';
delete from public.area_sync_tables where area='barra';
delete from public.area_sync_state where area='barra';
drop view if exists public.bar_accounts;
create or replace function public.area_sync_pending(p_areas text[]) returns jsonb language plpgsql set search_path=public,pg_temp as $$
begin
 if p_areas is null or cardinality(p_areas)>30 then raise exception 'Invalid sync request' using errcode='22023';end if;
 update public.area_sync_state set read_at=clock_timestamp() where area=any(p_areas) and read_at<clock_timestamp()-interval '10 minutes' and read_at>clock_timestamp()-interval '2 days';
 return(select coalesce(jsonb_agg(a),'[]') from unnest(p_areas) a where not public.area_sync_active(a) or exists(select 1 from public.area_sync_log l where l.area=a));
end $$;
notify pgrst,'reload schema';
commit;
