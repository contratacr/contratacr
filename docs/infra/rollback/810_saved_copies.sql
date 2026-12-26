-- Undo 810 (docs/infra/guardados-d1.md). First set SAVED_D1_READ and SAVED_D1_SYNC to 0 and deploy. It goes before the undo of 809.
-- The places and sections keep the columns that 810 added to what is copied: the deployed code expects them, and without them the
-- copy of the reviews would stop. The undo of 809 removes them with everything else.
begin;
set local lock_timeout='5s';
do $$ declare t text;f text;begin
 for t in select tbl from public.area_sync_tables where area='guardados' loop
  foreach f in array array['insert','update','delete'] loop execute format('drop trigger if exists area_sync_note_%s on public.%I',f,t);end loop;
 end loop;
end $$;
delete from public.area_sync_log where area='guardados';
delete from public.area_sync_state where area='guardados';
delete from public.area_sync_tables where area='guardados';
commit;
