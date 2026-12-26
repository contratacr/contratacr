-- Undo 850 (docs/infra/alcance-d1.md), before that of 848. First REACH_D1_READ and REACH_D1_SYNC in 0 and deployed. No professional or installation is touched.
begin;
set local lock_timeout='5s';
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   drop function if exists public.area_sync_note_reach() cascade;
   exit;
  exception when lock_not_available then
   if i=40 then raise;end if;
  end;
  perform pg_sleep(0.1+random()*0.2);
 end loop;
 perform set_config('lock_timeout','5s',true);
end $$;
delete from public.area_sync_log where area='alcance';
delete from public.area_sync_tables where area='alcance';
delete from public.area_sync_state where area='alcance';
drop view if exists public.app_reach;
notify pgrst,'reload schema';
commit;
