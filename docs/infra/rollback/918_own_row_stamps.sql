-- Undo 918 (docs/infra/ficha-propia-d1.md), before those of 848 and 813. First OWN_ROWS_D1_READ and OWN_ROWS_D1_SYNC in 0 and deployed. No account or profile
-- is touched.
begin;
set local lock_timeout='5s';
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   drop function if exists public.area_sync_note_own() cascade;
   exit;
  exception when lock_not_available then
   if i=40 then raise;end if;
  end;
  perform pg_sleep(0.1+random()*0.2);
 end loop;
 perform set_config('lock_timeout','5s',true);
end $$;
delete from public.area_sync_log where area='propia';
delete from public.area_sync_tables where area='propia';
delete from public.area_sync_state where area='propia';
drop view if exists public.own_row_stamps;
notify pgrst,'reload schema';
commit;
