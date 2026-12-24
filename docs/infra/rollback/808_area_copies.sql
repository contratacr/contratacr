-- Undo 808 (docs/infra/areas-d1.md). First set every *_D1_READ and *_D1_SYNC of that document to 0 and deploy.
begin;
set local lock_timeout='5s';
do $$ declare t text;f text;begin
 for t in select tbl from public.area_sync_tables loop
  foreach f in array array['insert','update','delete'] loop execute format('drop trigger if exists area_sync_note_%s on public.%I',f,t);end loop;
 end loop;
 foreach f in array array['area_sync_changes(text,bigint[],integer)','area_sync_list(text,text,integer)','area_sync_rows(text,text[])','area_sync_sql(text)','area_sync_note()','area_sync_active(text)'] loop
  execute 'drop function if exists public.'||f;
 end loop;
end $$;
drop table if exists public.area_sync_log,public.area_sync_state,public.area_sync_tables;
notify pgrst,'reload schema';
commit;
